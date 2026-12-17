#!/usr/bin/env bash
# Checks the db-setup task against a throwaway PostgreSQL 16 set up like RDS (the master
# user owns the database but isn't a superuser), then that migrations, admin:bootstrap and
# the app run as the users it creates, with only the rights each one needs. The server logs
# every statement, so the check also proves no password reaches it in plain text.
#
# The images run read-only, without internet access, and with no mounts of their own: they get Docker's volumes for
# their VOLUME paths, owned as in the image, the way ECS Fargate mounts task volumes.
#
#   scripts/db-setup-smoke.sh [tools-image] [app-image]
set -euo pipefail

TOOLS_IMAGE="${1:-aurelia-tools:local}"
APP_IMAGE="${2:-aurelia-app:local}"
RUN_ID="dbsetup-$$"
NET="$RUN_ID-net"
DB="$RUN_ID-db"
APP="$RUN_ID-app"

# Throwaway test values, used only by this script's containers
MASTER_PW="master-$RANDOM-$RANDOM-throwaway"
APP_PW="appuser$RANDOM$RANDOM$RANDOM$RANDOM"
MIGRATOR_PW="migrator$RANDOM$RANDOM$RANDOM$RANDOM"
ADMIN_PW="Smoke-Admin-$RANDOM-Passw0rd!"

cleanup() {
  docker rm -f -v "$APP" "$DB" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok  $*"; }

as_user() { # as_user <user> <password> <sql>: run SQL as that user, print the output
  # Through the container's network name: the image trusts 127.0.0.1 without a password,
  # while network connections must pass scram-sha-256
  docker exec -e PGPASSWORD="$2" "$DB" psql -h "$DB" -U "$1" -d aurelia -tAq -v ON_ERROR_STOP=1 -c "$3"
}
refused() { # refused <user> <password> <sql>
  if as_user "$@" >/dev/null 2>&1; then fail "$1 was allowed: $3"; fi
  ok "$1 refused: $3"
}

# Read-only root, no capabilities, no extra mounts
status() { # status <path>: HTTP status of the app, asked from inside its container (an
  # --internal network publishes no ports)
  docker exec "$APP" node -e \
    "fetch('http://127.0.0.1:3000$1').then(r=>console.log(r.status),()=>console.log(0))"
}
tools() {
  docker run --rm --network "$NET" --read-only --cap-drop ALL --security-opt no-new-privileges:true \
    -e CHECKPOINT_DISABLE=1 "$@"
}

echo "== PostgreSQL 16, set up like RDS, logging every statement"
# --internal: no internet, so nothing (a Prisma engine, say) can be fetched at runtime
docker network create --internal "$NET" >/dev/null
docker run -d --name "$DB" --network "$NET" -e POSTGRES_PASSWORD=superuser-only-for-setup \
  postgres:16-alpine -c log_statement=all -c password_encryption=scram-sha-256 >/dev/null
for _ in $(seq 1 60); do
  docker exec "$DB" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$DB" psql -h 127.0.0.1 -U postgres -qc \
  "CREATE ROLE aurelia_admin LOGIN CREATEROLE CREATEDB PASSWORD '$MASTER_PW'" >/dev/null
docker exec "$DB" psql -h 127.0.0.1 -U postgres -qc "CREATE DATABASE aurelia OWNER aurelia_admin" >/dev/null
MASTER_URL="postgresql://aurelia_admin:$MASTER_PW@$DB:5432/aurelia?schema=public"

setup_env=(-e "DATABASE_URL=$MASTER_URL" -e APP_DB_USER=aurelia_app -e "APP_DB_PASSWORD=$APP_PW"
  -e MIGRATOR_DB_USER=aurelia_migrator -e "MIGRATOR_DB_PASSWORD=$MIGRATOR_PW")

echo "== db-setup as the master user (twice: it must be safe to re-run)"
for run in 1 2; do
  out=$(tools "${setup_env[@]}" "$TOOLS_IMAGE" tsx scripts/db-setup.ts 2>&1) || { echo "$out"; fail "db-setup run $run"; }
  grep -q "is ready" <<<"$(tail -1 <<<"$out")" || { echo "$out"; fail "db-setup run $run printed no summary"; }
  ok "db-setup run $run"
done

echo "== migrations as the migrator"
out=$(tools -e "DATABASE_URL=postgresql://aurelia_migrator:$MIGRATOR_PW@$DB:5432/aurelia?schema=public" \
  "$TOOLS_IMAGE" prisma migrate deploy 2>&1) || { echo "$out"; fail "migrate deploy"; }
ok "prisma migrate deploy"
owners=$(as_user aurelia_admin "$MASTER_PW" \
  "SELECT string_agg(DISTINCT tableowner, ',') FROM pg_tables WHERE schemaname = 'public'")
[[ "$owners" == aurelia_migrator ]] || fail "tables owned by: $owners"
ok "every table is owned by aurelia_migrator"

# Like docker-smoke.sh: the production image in local-stack mode, so the startup delivery
# checks (an https SITE_URL, a real SES sender) don't apply to this throwaway run. The
# endpoint is never called.
local_mode=(-e APP_ENV=local -e AWS_ENDPOINT_URL=http://127.0.0.1:1)

echo "== admin:bootstrap as the app user"
APP_URL="postgresql://aurelia_app:$APP_PW@$DB:5432/aurelia?schema=public"
out=$(tools -e "DATABASE_URL=$APP_URL" "${local_mode[@]}" -e SESSION_SECRET=smoke-session-secret-0123456789abcdef0123 \
  -e IP_HASH_SALT=smoke-ip-hash-salt-0123 -e SEED_ADMIN_EMAIL=owner@example.com -e "SEED_ADMIN_PASSWORD=$ADMIN_PW" \
  "$TOOLS_IMAGE" tsx scripts/admin-bootstrap.ts 2>&1) || { echo "$out"; fail "admin:bootstrap"; }
ok "$(echo "$out" | tail -1)"

echo "== what each user may do"
[[ "$(as_user aurelia_app "$APP_PW" 'SELECT count(*) FROM "AdminUser"')" == 1 ]] || fail "app can't read rows"
ok "aurelia_app reads rows"
refused aurelia_app "$APP_PW" "CREATE TABLE intruder (id int)"
refused aurelia_app "$APP_PW" 'DROP TABLE "AdminUser"'
refused aurelia_app "$APP_PW" 'ALTER TABLE "AdminUser" ADD COLUMN x int'
refused aurelia_app "$APP_PW" 'TRUNCATE "AdminUser"'
refused aurelia_app "wrong-password-0000" "SELECT 1"
refused aurelia_migrator "$MIGRATOR_PW" "CREATE ROLE sneaky LOGIN"
as_user aurelia_migrator "$MIGRATOR_PW" "CREATE TABLE later_table (id int); INSERT INTO later_table VALUES (1)"
[[ "$(as_user aurelia_app "$APP_PW" 'SELECT count(*) FROM later_table')" == 1 ]] || fail "default privileges"
ok "aurelia_app can use a table the migrator creates later"
as_user aurelia_migrator "$MIGRATOR_PW" "DROP TABLE later_table"

echo "== the app as aurelia_app"
docker run -d --name "$APP" --network "$NET" --read-only --cap-drop ALL \
  --security-opt no-new-privileges:true -e "DATABASE_URL=$APP_URL" "${local_mode[@]}" \
  -e SESSION_SECRET=smoke-session-secret-0123456789abcdef0123 -e IP_HASH_SALT=smoke-ip-hash-salt-0123 \
  -e SITE_URL=http://127.0.0.1:3000 "$APP_IMAGE" >/dev/null
for _ in $(seq 1 60); do
  [[ "$(status /api/health 2>/dev/null)" == 200 ]] && break
  sleep 1
done
for path in /api/health/db / /properties /agents /admin/login; do
  code=$(status "$path")
  [[ "$code" == 200 ]] || fail "$code $path"
  ok "200 $path"
done
cached=$(docker exec "$APP" sh -c 'find /app/.next/cache /app/.next/server/route-cache -type f | wc -l')
[[ "$cached" -gt 0 ]] || fail "the app wrote nothing to its cache volumes"
ok "the app writes its cache volumes ($cached files) with a read-only root"
if grep -qE "EACCES|EROFS" <<<"$(docker logs "$APP" 2>&1)"; then fail "permission errors in the app's log"; fi
ok "no EACCES/EROFS in the app's log"

echo "== no password reached the server in plain text"
logs=$(docker logs "$DB" 2>&1)
grep -q "SCRAM-SHA-256" <<<"$logs" || fail "the statement log doesn't show db-setup's statements"
for secret in "$APP_PW" "$MIGRATOR_PW"; do
  if grep -qF "$secret" <<<"$logs"; then fail "a password appears in the server log"; fi
done
ok "statement log has the SCRAM verifiers, never the passwords"

echo "PASS"
