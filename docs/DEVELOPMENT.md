# Development

How to run, test and configure the app in more detail than the [README](../README.md). The infrastructure has its own page: [infra/README.md](../infra/README.md).

## Daily commands

```bash
npm run db:up && npm run aws:up   # Postgres, and local S3 and email (inbox: http://localhost:8005)
npm run db:migrate && npm run db:seed
npm run dev                       # http://localhost:3000, admin at /admin
npx tsc --noEmit && npm run lint && npm test   # before every commit
```

### Port 5432 already taken

Give Postgres another one in a `docker-compose.override.yml`, and use the same port in `DATABASE_URL`:

```yaml
services:
  db:
    ports: !override
      - "5433:5432"
```

### Browser tests on a new machine

The browser tests run against a production build, and a production build refuses to start without real secrets. After the setup in the README, once:

```bash
npx playwright install chromium
echo "SESSION_SECRET=\"$(openssl rand -base64 48)\"" >> .env
echo "IP_HASH_SALT=\"$(openssl rand -base64 24)\"" >> .env
```

Then `npm run test:e2e:core` runs without the local S3 and email. `npm run build` needs the same two values.

## Local S3 and email

`npm run aws:up` starts two containers. Neither needs an account or a token, and both versions are pinned.

| Service | Tool | Address | Set by |
| --- | --- | --- | --- |
| S3 | [Moto](https://github.com/getmoto/moto) 5.2.7 (`docker/moto/start.py` creates the bucket) | http://localhost:4566 | `AWS_ENDPOINT_URL`, `S3_PUBLIC_URL` |
| Email | [aws-ses-v2-local](https://github.com/domdomegg/aws-ses-v2-local) 2.11.0 (`docker/ses`) | http://localhost:8005, also the inbox | `AWS_ENDPOINT_URL_SESV2` |

- **Both keep everything in memory.** Restarting Moto deletes uploaded photos, and listings that used them show a broken image. Run `npm run db:seed` for a clean start (it wipes content).
- **Moto doesn't enforce the upload form's rules:** maximum size, expiry, file type, exact key and the pending tag. `tests/unit/upload-form.test.ts` checks that the form states them, and `npm run check:upload-rules` checks that real S3 enforces them ([RUNBOOK.md](RUNBOOK.md#7-check-the-upload-rules-against-real-s3)). The server still checks every stored file itself, locally too.
- **Your `.env` is from before December 2026?** Add `AWS_ENDPOINT_URL_SESV2="http://localhost:8005"`. Without it, email goes to Moto and never reaches the inbox.

## Tests and where they run

Playwright runs against a production build on port 3100. It never touches the development database: every run uses its own database, `aurelia_e2e` on the same Postgres server (or `E2E_DATABASE_URL`), which `tests/e2e/prepare-db.ts` creates, migrates and reseeds before the server starts. Its name must contain `e2e`, so a misconfiguration can't wipe real data. Tests that need AWS (S3 uploads or SES email) are tagged `@aws`, one test at a time, so a spec keeps its other tests in core.

| Project | Command | Runs | Needs |
| --- | --- | --- | --- |
| `core` | `npm run test:e2e:core` | every pull request and push to main (`ci.yml`, job `e2e-core`) | Postgres only; no secrets |
| `full` | `npm run test:e2e` | push to main, nightly at 02:17 UTC, and on demand (`e2e-full.yml`) | Postgres, and local S3 and email (`npm run aws:up`) |
| `mobile` | runs with both commands above | alongside `core` and `full` | a Pixel 7 viewport (Chromium) |

Two more tags pick tests for the projects:
- `@mobile`: phone-only tests (the menu, no sideways scrolling, filters and the enquiry form by touch). Only the `mobile` project runs them.
- `@a11y`: axe-core scans against WCAG 2.2 AA of every public page type, the 404, the login and the main admin screens, in both themes. They run at desktop size and again on the phone, and any violation fails the test.

- **Core** covers public search and filters, the enquiry form (validation, honeypot, per-IP rate limit, the admin inbox), health endpoints, real 404s, sign-in and account security, listing and advisor admin without uploads, settings, and content created after the build.
- **`@aws` only** (in `full`): photo and 360° uploads and their storage clean-up (`admin-media`, the upload paths in `admin-listings` and `admin-agents-settings`), and every email assertion (`admin-enquiries`).
- **No secrets.** `e2e-full.yml` starts the same two containers. It's too slow for every pull request, but you can start it on a branch: `gh workflow run e2e-full.yml --ref <branch>`.
- **When it fails.** A failed full run uploads the Playwright report and traces as an artifact and opens an issue labelled `e2e-full` (or comments on the open one). The README's badge shows the latest run on main.
- To run a single tag locally: `npx playwright test --project=full --grep @aws`.
- **Other checks on every PR:** a gitleaks secrets scan of the new commits (reviewed false positives are pinned by fingerprint in `.gitleaksignore`), and CodeQL code scanning of the TypeScript and the workflows (`codeql.yml`, also weekly). Merging into `main` needs a PR with these checks passing.
- **Infrastructure checks.** Changes under `infra/` run `terraform fmt`, `validate`, tflint and checkov (`terraform.yml`). The AWS stacks and how to apply them are described in [infra/README.md](../infra/README.md).
- **CI details.** `e2e-core` runs inside the Playwright container image, whose tag must match `@playwright/test` (the job fails with a clear message when Dependabot bumps one without the other). PRs and pushes that only touch `docs/` or Markdown skip the Docker and e2e jobs.

## Run it in Docker

The production image runs the whole stack locally: Postgres, S3 and email stand-ins, a one-off migration, then the app on http://localhost:3000.

```bash
npm run stack:up          # build the images, migrate, start; waits until the app is healthy
npm run stack:seed        # demo content and the local admin (wipes content), or…
npm run stack:bootstrap   # …only the admin, for an empty site
docker compose stop app   # stop the app; the database, S3 and email keep running for `npm run dev`
```

- **Two images from one Dockerfile.** `runner` (the default) is the web app: Next.js standalone output, non-root (uid 1000), with no npm or yarn, and it works with a read-only root filesystem. `tools` is **for one-off tasks only** (`prisma migrate deploy`, `tsx scripts/admin-bootstrap.ts`, `tsx scripts/media-reconcile.ts`, and `prisma db seed` locally). It has the full `node_modules` but no npm and is never run as a service. Migrations are a separate step, never run on start-up.
- **Built once, configured at run time.** The build needs no database and no secrets: content renders on request and is cached, and the CSP and media origins come from the environment the container runs in. The same image is promoted from environment to environment.
- **Secrets.** The `SESSION_SECRET` / `IP_HASH_SALT` defaults in `docker-compose.yml` are for local use only. In production they come from AWS Secrets Manager.
- **Health.** `GET /api/health` is liveness (no database), for the load balancer and the container `HEALTHCHECK`. `GET /api/health/db` checks the database (503 when it's unreachable) and is for deploy gates and compose only; it is not meant to be public.
- **Smoke test.** `scripts/docker-smoke.sh` runs the image against a fresh, empty database. CI runs it on every PR, along with hadolint and a Trivy scan: the scan fails the build on fixable critical or high CVEs in either image. The `tools` image includes `openssl` so the Prisma CLI can detect libssl; the app image doesn't need it.

## Running more than one app task

Each app task keeps its own in-memory cache: the `"use cache"` data, the ISR pages and the listing-slug lookups. An admin edit refreshes only the task that handled it, so other tasks can serve the old content until their copies expire.

- **Staging runs one task**, so the question doesn't arise.
- **Prod isn't built.** With two tasks, the simple answer is a short `cacheLife` on public data, so they agree within minutes of an edit.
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
