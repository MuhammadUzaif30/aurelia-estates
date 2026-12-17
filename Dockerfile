# syntax=docker/dockerfile:1.12
#
# Aurelia Estates: multi-stage build.
#
#   runner (default)  the web app: Next.js standalone output, non-root, no npm, no dev deps
#   tools             ONE-OFF TASKS ONLY (prisma migrate deploy, admin:bootstrap,
#                     media:reconcile, db:seed locally). Full node_modules; never run it as
#                     a long-lived service or expose it to traffic.
#
# The build needs no database and no secrets: content renders at request time, and the
# CSP and media origins come from runtime env (see docs/ROADMAP.md, phase 6). The same
# image is promoted unchanged from environment to environment.

ARG NODE_IMAGE=node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# ── deps: install once, generate the Prisma client ────────────────────────────
# ── certs: AWS RDS root certificates for ap-southeast-2 (RSA2048, RSA4096 and ECC384 G1),
# so database connections verify the server (src/lib/database-url.ts). Pinned by checksum:
# a changed file fails the build; update it if AWS republishes the bundle.
FROM scratch AS certs
ADD --checksum=sha256:d73890748b5a95551800df8a6f07c9c800e32ed34da7e6c9505918bf8ac2398b --chmod=444 \
    https://truststore.pki.rds.amazonaws.com/ap-southeast-2/ap-southeast-2-bundle.pem /rds-ca-bundle.pem

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    # prisma.config.ts reads DATABASE_URL; generate never connects
    DATABASE_URL=postgresql://build:build@127.0.0.1:1/none
COPY package.json package-lock.json prisma.config.ts ./
# prisma.config.ts builds the URL with this (no imports of its own)
COPY src/lib/database-url.ts ./src/lib/
COPY prisma ./prisma
COPY scripts/copy-maplibre-worker.mjs ./scripts/
# Prisma picks the schema engine to download from the libssl it finds. The base image has
# none, so without this it fetches the OpenSSL 1.1 build while the tools image (which has
# libssl 3) looks for the 3.0 one, and Prisma would download that at runtime: impossible
# with a read-only root, and not wanted anyway. Build-time only; not in any final image.
# hadolint ignore=DL3008
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*
# postinstall: prisma generate (→ src/generated/prisma) and the MapLibre worker (→ public/vendor)
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ── builder: next build with placeholders only ────────────────────────────────
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
COPY . .
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/src/generated ./src/generated
COPY --from=deps /app/public/vendor ./public/vendor
# Placeholders, not secrets, set for this command only so no layer records them. The
# unreachable database proves the build never reads it (src/lib/build-guard.ts fails the
# build on any query); runtime values come from the environment the container runs in.
RUN DATABASE_URL=postgresql://build:build@127.0.0.1:1/none \
    SESSION_SECRET=build-placeholder-not-a-secret-0000000000 \
    IP_HASH_SALT=build-placeholder-salt \
    npm run build \
 # Standalone copies .env files as runtime defaults; there must be none (see .dockerignore)
 && rm -f .next/standalone/.env .next/standalone/.env.*

# ── tools: one-off tasks (migrations, admin bootstrap, media reconcile) ───────
FROM ${NODE_IMAGE} AS tools
WORKDIR /app
# Project binaries (prisma, tsx) on PATH, so tasks run without npm:
#   prisma migrate deploy · tsx scripts/admin-bootstrap.ts · tsx scripts/media-reconcile.ts
#   prisma db seed (local only)
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production PATH=/app/node_modules/.bin:$PATH
# Same patching as runner: Debian security fixes, and no package manager (the base image's
# bundled npm carries a vulnerable tar that no npm release has updated yet). openssl lets
# the Prisma CLI detect libssl; without it every command warns "failed to detect the
# libssl/openssl version". Unpinned on purpose: it must track Debian security updates.
# hadolint ignore=DL3005,DL3008
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn-v* /usr/local/bin/yarn /usr/local/bin/yarnpkg
# RDS CA bundle; used only when the database is given as DB_* settings
# No --chmod here: it would also apply to the new certs/ folder and make it unsearchable;
# the file keeps its read-only 444 from the certs stage
COPY --from=certs /rds-ca-bundle.pem /app/certs/rds-ca-bundle.pem
ENV DB_TLS_CA=/app/certs/rds-ca-bundle.pem
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json prisma.config.ts tsconfig.json ./
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node src ./src
COPY --from=deps --chown=node:node /app/src/generated ./src/generated
# On ECS the tasks run with a read-only root; tsx and Prisma write only to /tmp (a task
# volume on Fargate; see the runner stage)
VOLUME ["/tmp"]
# The image's "node" user, numeric so runAsNonRoot-style checks can verify it
USER 1000:1000
CMD ["prisma", "migrate", "deploy"]

# ── runner: the web app ───────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
# Debian security fixes land before the base image is rebuilt; apply them so the Trivy
# gate (fixable CRITICAL/HIGH) passes. Dependabot also bumps the pinned base digest.
# hadolint ignore=DL3005
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && rm -rf /var/lib/apt/lists/*
# The app needs no package manager at runtime (less to patch, less to abuse)
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn-v* /usr/local/bin/yarn /usr/local/bin/yarnpkg
# RDS CA bundle; used only when the database is given as DB_* settings
# No --chmod here: it would also apply to the new certs/ folder and make it unsearchable;
# the file keeps its read-only 444 from the certs stage
COPY --from=certs /rds-ca-bundle.pem /app/certs/rds-ca-bundle.pem
ENV DB_TLS_CA=/app/certs/rds-ca-bundle.pem
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
# Writable at runtime (image optimizer and ISR cache); mount tmpfs here with a read-only root
RUN mkdir -p .next/cache .next/server/route-cache && chown -R node:node .next/cache .next/server/route-cache
# Declared as volumes for ECS Fargate, which has no tmpfs: it mounts an empty task volume on
# each path and, because of VOLUME, first copies in the image's folder with its owner, so
# uid 1000 can write there. Without VOLUME, Fargate's volumes would be root-owned (0755).
# Locally, docker-compose and the smoke test still mount tmpfs over these paths.
VOLUME ["/app/.next/cache", "/app/.next/server/route-cache", "/tmp"]
# The image's "node" user, numeric so runAsNonRoot-style checks can verify it
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]
