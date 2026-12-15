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
