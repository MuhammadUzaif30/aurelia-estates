# Aurelia Estates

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

Checks: `npx tsc --noEmit`, `npm run lint`, `npm test` (unit), `npm run test:e2e` (Playwright, needs the database and LocalStack).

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
- **Smoke test.** `scripts/docker-smoke.sh` runs the image against a fresh, empty database. CI runs it on every PR, along with hadolint and a Trivy scan: the scan fails the build on fixable critical or high CVEs in either image.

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

- It runs with the production `DATABASE_URL` (on AWS, as a one-off ECS task with the values injected from Secrets Manager).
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
