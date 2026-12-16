#!/usr/bin/env bash
# Smoke test for the production image against a FRESH, EMPTY database (migrations only,
# no seed). Used by CI (docker job) and runnable locally:
#
#   scripts/docker-smoke.sh [app-image] [tools-image]
#
# Checks: liveness and readiness, public pages render with no demo content, a real 404
# for an unknown listing, the runtime CSP, the read-only root filesystem, and readiness
# turning 503 (while liveness stays 200) once the database is gone.
set -euo pipefail

APP_IMAGE="${1:-aurelia-app:local}"
TOOLS_IMAGE="${2:-aurelia-tools:local}"
PORT="${SMOKE_PORT:-3300}"
RUN="smoke-$$"
NET="$RUN-net"
DB_URL="postgresql://aurelia:aurelia@$RUN-db:5432/aurelia?schema=public"
BASE="http://127.0.0.1:$PORT"

cleanup() {
  docker rm -f "$RUN-app" "$RUN-db" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; docker logs "$RUN-app" 2>&1 | tail -40 >&2 || true; exit 1; }
status() { curl -s -o /dev/null -w "%{http_code}" "$BASE$1"; }
expect_status() { local got; got=$(status "$1"); [[ "$got" == "$2" ]] || fail "$1 returned $got, expected $2"; echo "ok  $2 $1"; }

docker network create "$NET" >/dev/null
docker run -d --name "$RUN-db" --network "$NET" \
  -e POSTGRES_USER=aurelia -e POSTGRES_PASSWORD=aurelia -e POSTGRES_DB=aurelia \
  --health-cmd "pg_isready -U aurelia -d aurelia" --health-interval 2s --health-retries 30 \
  postgres:16-alpine >/dev/null
for _ in $(seq 1 60); do
  [[ "$(docker inspect -f '{{.State.Health.Status}}' "$RUN-db")" == "healthy" ]] && break
  sleep 1
done

echo "== migrate (tools image, fresh database, no seed)"
docker run --rm --network "$NET" -e DATABASE_URL="$DB_URL" "$TOOLS_IMAGE" prisma migrate deploy

echo "== start app (read-only root, tmpfs caches, no capabilities)"
docker run -d --name "$RUN-app" --network "$NET" -p "127.0.0.1:$PORT:3000" \
  --read-only --tmpfs /tmp \
  --tmpfs /app/.next/cache:uid=1000,gid=1000 --tmpfs /app/.next/server/route-cache:uid=1000,gid=1000 \
  --cap-drop ALL --security-opt no-new-privileges:true \
  -e DATABASE_URL="$DB_URL" \
  -e SESSION_SECRET=smoke-test-session-secret-0123456789abcdef \
  -e IP_HASH_SALT=smoke-test-ip-salt-0123 \
  -e SITE_URL="$BASE" \
  -e APP_ENV=local -e AWS_ENDPOINT_URL=http://127.0.0.1:1 \
  -e S3_PUBLIC_URL=https://d111111abcdef8.cloudfront.net \
  "$APP_IMAGE" >/dev/null

for _ in $(seq 1 60); do
  [[ "$(status /api/health)" == "200" ]] && break
  sleep 1
done

expect_status /api/health 200
expect_status /api/health/db 200
for path in / /properties /agents /about /contact /sitemap.xml; do expect_status "$path" 200; done

echo "== no demo content on an empty database"
for path in / /properties /agents /sitemap.xml; do
  if curl -s "$BASE$path" | grep -q -e "Margalla Edge Villa" -e "Meridian Penthouse" -e "Ayesha Malik"; then
    fail "$path shows seed content"
  fi
done
echo "ok  no seed content"

echo "== real 404s"
expect_status /properties/margalla-edge-villa-e7 404
expect_status /agents/nobody-here 404

echo "== runtime CSP"
csp=$(curl -s -D - -o /dev/null "$BASE/" | tr -d '\r' | grep -i '^content-security-policy:' || true)
[[ "$csp" == *"https://d111111abcdef8.cloudfront.net"* ]] || fail "CSP lacks the runtime media origin: $csp"
[[ "$csp" == *"frame-ancestors 'none'"* ]] || fail "CSP lacks frame-ancestors"
echo "ok  CSP built from runtime env"

echo "== runs as non-root"
uid=$(docker exec "$RUN-app" node -e "process.stdout.write(String(process.getuid()))")
[[ "$uid" != "0" ]] || fail "app runs as root"
echo "ok  uid $uid"

echo "== database outage: readiness 503, liveness 200"
docker stop "$RUN-db" >/dev/null
expect_status /api/health/db 503
expect_status /api/health 200
body=$(curl -s "$BASE/api/health/db")
[[ "$body" == '{"status":"error","db":"unavailable"}' ]] || fail "readiness leaked details: $body"
echo "ok  no error details"

echo "PASS"
