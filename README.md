# Aurelia Estates

[![CI](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/ci.yml)
[![E2E full](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/e2e-full.yml/badge.svg?branch=main)](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/e2e-full.yml)

A real-estate site for Islamabad listings, with an admin panel for listings, photos and 360° tours, enquiries (emailed via SES), agents and site settings. It is built with Next.js 16, Prisma 7 and Postgres, and runs on AWS (S3, SES, later ECS behind CloudFront).

The build plan, decisions and status are in [docs/ROADMAP.md](docs/ROADMAP.md). A fuller README (architecture, costs, screenshots) is planned for phase 11.

## Run it locally

```bash
cp .env.example .env              # add LOCALSTACK_AUTH_TOKEN for uploads and email
npm install
npm run db:up && npm run aws:up   # Postgres and LocalStack (S3 + SES) in Docker
npm run db:migrate && npm run db:seed
npm run dev                       # http://localhost:3000, admin at /admin
```

Checks: `npx tsc --noEmit`, `npm run lint`, `npm test` (unit), and the Playwright suites below.

## Tests and where they run

Playwright runs against a production build on port 3100. It never touches the development database: every run uses its own database, `aurelia_e2e` on the same Postgres server (or `E2E_DATABASE_URL`), which `tests/e2e/prepare-db.ts` creates, migrates and reseeds before the server starts. Its name must contain `e2e`, so a misconfiguration can't wipe real data. Tests that need AWS (S3 uploads or SES email) are tagged `@aws`, one test at a time, so a spec keeps its other tests in core.

| Project | Command | Runs | Needs |
| --- | --- | --- | --- |
| `core` | `npm run test:e2e:core` | every pull request and push to main (`ci.yml`, job `e2e-core`) | Postgres only; no secrets |
| `full` | `npm run test:e2e` | push to main, nightly at 02:17 UTC, and on demand (`e2e-full.yml`) | Postgres and LocalStack (`npm run aws:up`) |
| `mobile` | runs with both commands above | alongside `core` and `full` | a Pixel 7 viewport (Chromium) |

Two more tags pick tests for the projects:
- `@mobile`: phone-only tests (the menu, no sideways scrolling, filters and the enquiry form by touch). Only the `mobile` project runs them.
- `@a11y`: axe-core scans against WCAG 2.2 AA of every public page type, the 404, the login and the main admin screens, in both themes. They run at desktop size and again on the phone, and any violation fails the test.

- **Core** covers public search and filters, the enquiry form (validation, honeypot, per-IP rate limit, the admin inbox), health endpoints, real 404s, sign-in and account security, listing and advisor admin without uploads, settings, and content created after the build.
- **`@aws` only** (in `full`): photo and 360° uploads and their storage clean-up (`admin-media`, the upload paths in `admin-listings` and `admin-agents-settings`), and every email assertion (`admin-enquiries`).
- **The LocalStack secret.** `e2e-full.yml` reads the `LOCALSTACK_AUTH_TOKEN` repository secret (Settings → Secrets and variables → Actions) in the single step that starts LocalStack. The workflow never runs on `pull_request` or `pull_request_target`, so code from a fork can't read it.
- **LocalStack licence: the local trial ends on 14 January 2027.** The token in use is a trial (it covers S3, SES v2 and persistence). After that date, the free Hobby plan is non-commercial only and doesn't include SES v2, which the app sends email with, or persistence; without a valid licence the container may not start. Affected: `npm run aws:up`, `npm run stack:up`, local uploads and email, and the `@aws` e2e tests (`e2e-full.yml` depends on whatever plan its secret belongs to). Not affected: unit tests, the `core` e2e project and the Docker smoke test. Planned: test Moto (open source, S3 and SES v2) as a replacement after admin review group D.
- **When it fails.** A failed full run uploads the Playwright report and traces as an artifact and opens an issue labelled `e2e-full` (or comments on the open one). The badge above shows the latest run on main.
- To run a single tag locally: `npx playwright test --project=full --grep @aws`.
- **Other checks on every PR:** a gitleaks secrets scan of the new commits (reviewed false positives are pinned by fingerprint in `.gitleaksignore`), and CodeQL code scanning of the TypeScript and the workflows (`codeql.yml`, also weekly). Merging into `main` needs a PR with these checks passing.
- **Infrastructure checks.** Changes under `infra/` run `terraform fmt`, `validate`, tflint and checkov (`terraform.yml`). The AWS stacks and how to apply them are described in `infra/bootstrap/README.md`.
- **CI details.** `e2e-core` runs inside the Playwright container image, whose tag must match `@playwright/test` (the job fails with a clear message when Dependabot bumps one without the other). PRs and pushes that only touch `docs/` or Markdown skip the Docker and e2e jobs.

## Run it in Docker

The production image runs the whole stack locally: Postgres, LocalStack, a one-off migration, then the app on http://localhost:3000.

```bash
npm run stack:up          # build the images, migrate, start; waits until the app is healthy
npm run stack:seed        # demo content and the local admin (wipes content), or…
npm run stack:bootstrap   # …only the admin, for an empty site
docker compose stop app   # stop the app; db and LocalStack keep running for `npm run dev`
```

- **Two images from one Dockerfile.** `runner` (the default) is the web app: Next.js standalone output, non-root (uid 1000), with no npm or yarn, and it works with a read-only root filesystem. `tools` is **for one-off tasks only** (`prisma migrate deploy`, `tsx scripts/admin-bootstrap.ts`, `tsx scripts/media-reconcile.ts`, and `prisma db seed` locally). It has the full `node_modules` but no npm and is never run as a service. Migrations are a separate step, never run on start-up.
- **Built once, configured at run time.** The build needs no database and no secrets: content renders on request and is cached, and the CSP and media origins come from the environment the container runs in. The same image is promoted from environment to environment.
- **Secrets.** The `SESSION_SECRET` / `IP_HASH_SALT` defaults in `docker-compose.yml` are for local use only. In production they come from AWS Secrets Manager.
- **Health.** `GET /api/health` is liveness (no database), for the load balancer and the container `HEALTHCHECK`. `GET /api/health/db` checks the database (503 when it's unreachable) and is for deploy gates and compose only; it is not meant to be public.
- **Smoke test.** `scripts/docker-smoke.sh` runs the image against a fresh, empty database. CI runs it on every PR, along with hadolint and a Trivy scan: the scan fails the build on fixable critical or high CVEs in either image. The `tools` image includes `openssl` so the Prisma CLI can detect libssl; the app image doesn't need it.

## Running more than one app task

Each app task keeps its own in-memory cache: the `"use cache"` data, the ISR pages and the listing-slug lookups. An admin edit refreshes only the task that handled it, so other tasks can serve the old content until their copies expire (issue #9).

- **Staging runs one task**, so the question doesn't arise.
- **Prod runs two tasks only for demos,** with a short `cacheLife` on public data so the tasks converge within minutes of an edit.
- **The alternative, not built:** a shared cache. Next.js's `cacheHandlers` option can point the `"use cache"` layer at a shared store such as Redis on ElastiCache, and `refreshTags()` then invalidates tags on every task at once. It gives instant consistency across any number of tasks, for about $15 a month more (the smallest ElastiCache node) plus a cache-handler module. Worth it if the site ever needs more than one task all the time.

## Database connection

- **Locally, in Compose and in CI:** set `DATABASE_URL`.
- **On AWS:** set `DB_HOST`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`, plus `DB_PORT` if it isn't 5432. Don't set `DATABASE_URL` as well.
  - The password is injected from Secrets Manager.
  - The images set `DB_TLS_CA` to the AWS RDS root certificates for ap-southeast-2. They're downloaded at build time and pinned by checksum.
- **How the connection string is built** (`src/lib/database-url.ts`): one per driver, and **both always verify the server's certificate and host name**:
  - for the app and scripts (node-pg): `sslmode=verify-full&sslrootcert=…`;
  - for `prisma migrate`: `sslmode=require&sslcert=…&sslaccept=strict`.
  
  The two drivers read TLS settings differently. Given node-pg's settings, Prisma's engine connects *without* checking the certificate. Given Prisma's settings, node-pg reads `sslcert` as a client certificate.
- **Tested in CI:** `scripts/db-tls-smoke.sh` runs the tools image against a throwaway TLS PostgreSQL. For each driver, the right CA connects, while a wrong CA and an uncovered host name are refused.

## Admin access

There is a single admin role; accounts are created from the command line, never from the site.

### Locally

`npm run db:seed` creates `admin@aurelia.local` with the password `change-me-locally`, or with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` if you set them.

### The first production admin

**Do not run `npm run db:seed` against production.** It deletes all listings, agents and enquiries and inserts demo content. Create the admin with `admin:bootstrap`, which only touches the admin account:

```bash
NODE_ENV=production \
SEED_ADMIN_EMAIL=owner@yourdomain.com \
SEED_ADMIN_PASSWORD='<a strong, unique password>' \
npm run admin:bootstrap
```

- It runs against the production database. On AWS it runs as a one-off ECS task with the `DB_*` settings, and the password is injected from Secrets Manager (see "Database connection" above).
- With `NODE_ENV=production`, the script **refuses** an unset password, the local default `change-me-locally`, and anything that fails the password rules below. The seed has the same guard.
- It creates the admin only if that email doesn't exist yet; otherwise it changes nothing, so running it twice is safe.
- Afterwards, sign in at `/admin`, change the password under **Account**, and remove `SEED_ADMIN_PASSWORD` from wherever it was set.

Password rules: 12 to 128 characters; at least three of lowercase, uppercase, numbers and symbols (or a passphrase of 20+ characters); not a common or default password; not containing the email's name.

### Rotating the password

- **Routine:** go to **Account** in the admin. Changing the password needs the current one. It signs out every other session immediately (the session version is bumped), and the current browser stays signed in. Wrong current passwords count towards the same lockout as sign-ins: 5 per IP per 15 minutes, 10 per account per hour.
- **Lost password, or a suspected compromise:** reset it from the command line. This sets the new password, signs out all of that admin's sessions and clears their failed sign-ins:

  ```bash
  NODE_ENV=production SEED_ADMIN_EMAIL=owner@yourdomain.com SEED_ADMIN_PASSWORD='<new password>' \
  npm run admin:bootstrap -- --reset
  ```

- **Every session at once:** rotating `SESSION_SECRET` invalidates every admin cookie.
