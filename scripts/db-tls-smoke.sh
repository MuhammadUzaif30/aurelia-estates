#!/usr/bin/env bash
# Proves the tools image verifies the database's TLS certificate with both drivers, using a
# throwaway PostgreSQL with a test CA (nothing shared, nothing kept). Used by CI:
#
#   scripts/db-tls-smoke.sh [tools-image] [app-image]
#
# First, both images' own RDS CA bundle (DB_TLS_CA) must be readable by their non-root user.
# node-pg (the app, scripts) and Prisma's migration engine read TLS settings differently;
# src/lib/database-url.ts builds each its own URL. For each: the right CA connects, a wrong CA
# and a host name the certificate doesn't cover are refused.
set -euo pipefail

TOOLS_IMAGE="${1:-aurelia-tools:local}"
APP_IMAGE="${2:-aurelia-app:local}"
RUN="tls-$$"
NET="$RUN-net"
HOST="db.tls.test"
WORK="$(mktemp -d)"
PASSWORD='p@ss:w/rd?&#%'

cleanup() {
  docker rm -f "$RUN-db" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

echo "== each image's RDS CA bundle is readable by its non-root user"
for image in "$TOOLS_IMAGE" "$APP_IMAGE"; do
  certs=$(docker run --rm --entrypoint sh "$image" -c \
    'test "$(id -u)" != 0 && test -r "$DB_TLS_CA" && grep -c "BEGIN CERTIFICATE" "$DB_TLS_CA"') \
    || fail "$image: DB_TLS_CA isn't readable by its user"
  [[ "$certs" -ge 1 ]] || fail "$image: DB_TLS_CA holds no certificates"
  echo "ok  $image: $certs certificates"
done

echo "== test certificates (CA, an unrelated CA, a server certificate for $HOST)"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=Test CA" -keyout "$WORK/ca.key" -out "$WORK/ca.pem" 2>/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=Other CA" -keyout "$WORK/other.key" -out "$WORK/other-ca.pem" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=$HOST" -keyout "$WORK/server.key" -out "$WORK/server.csr" 2>/dev/null
printf 'subjectAltName=DNS:%s\n' "$HOST" > "$WORK/san.ext"
openssl x509 -req -in "$WORK/server.csr" -CA "$WORK/ca.pem" -CAkey "$WORK/ca.key" -CAcreateserial \
  -days 1 -extfile "$WORK/san.ext" -out "$WORK/server.crt" 2>/dev/null
# The containers run as other users (tools: uid 1000), so they must be able to read these
# throwaway test files; mktemp creates the folder as owner-only
chmod 755 "$WORK"
chmod 644 "$WORK"/*.pem "$WORK"/server.*

echo "== PostgreSQL 16 with TLS"
docker network create "$NET" >/dev/null
docker run -d --name "$RUN-db" --network "$NET" --network-alias "$HOST" \
  -e POSTGRES_USER=tls_user -e POSTGRES_PASSWORD="$PASSWORD" -e POSTGRES_DB=aurelia \
  -v "$WORK:/src:ro" --entrypoint sh postgres:16-alpine -c \
  'mkdir -p /certs && cp /src/server.crt /src/server.key /certs/ && chown postgres /certs/* && chmod 600 /certs/server.key && exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/certs/server.crt -c ssl_key_file=/certs/server.key' \
  >/dev/null
for _ in $(seq 1 60); do
  docker exec "$RUN-db" psql -U tls_user -d aurelia -h 127.0.0.1 -c 'select 1' >/dev/null 2>&1 && break
  sleep 1
done
IP="$(docker inspect -f "{{(index .NetworkSettings.Networks \"$NET\").IPAddress}}" "$RUN-db")"

tools() { # tools HOST CA_FILE COMMAND...
  local host="$1" ca="$2"; shift 2
  docker run --rm --network "$NET" -v "$WORK:/test:ro" \
    -e DB_HOST="$host" -e DB_NAME=aurelia -e DB_USER=tls_user -e DB_PASSWORD="$PASSWORD" \
    -e DB_TLS_CA="/test/$ca" "$TOOLS_IMAGE" "$@"
}
expect_ok() { local out; out=$(tools "$@" 2>&1) || fail "expected success: $out"; echo "ok  $(tail -1 <<< "$out")"; }
expect_refused() { local out; if out=$(tools "$@" 2>&1); then fail "expected refusal: $out"; fi; echo "ok  refused: $(grep -m1 -oE 'refused:.{0,70}|P1011.{0,70}' <<< "$out" || tail -1 <<< "$out")"; }

echo "== node-pg (app, scripts)"
expect_ok "$HOST" ca.pem tsx scripts/db-tls-check.ts
expect_refused "$HOST" other-ca.pem tsx scripts/db-tls-check.ts
expect_refused "$IP" ca.pem tsx scripts/db-tls-check.ts

echo "== Prisma migration engine"
expect_ok "$HOST" ca.pem prisma migrate deploy
expect_refused "$HOST" other-ca.pem prisma migrate status
expect_refused "$IP" ca.pem prisma migrate status

echo "PASS"
