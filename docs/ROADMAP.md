# Aurelia Estates: roadmap and progress

A single-agency luxury real-estate site, built as a portfolio piece to show both front-end craft and production-grade DevOps on AWS.

**Scope:** property listings only; listings are managed by admins. There are no buyer accounts and no payments. Leads come in through enquiry forms.

**Rule for every commit and PR:** no Claude/AI attribution of any kind (see [CLAUDE.md](../CLAUDE.md)).

_Last updated: 2026-12-15 (phase 5a built: admin auth, listings CRUD, drafts, tests, CI)_

## Status at a glance

| # | Phase | Status |
|---|-------|--------|
| 1 | Scaffold, design system | ✅ Done |
| 2 | Prisma schema, local Postgres, seed | ✅ Done (in the phase 1 commit) |
| 3 | Pages and components | ✅ Done |
| 4 | Animation pass | ✅ Done (4a + 4b) |
| — | Design pass (hero, night hero, themes, fonts, mobile, Islamabad content) | ✅ Done and merged (PRs #1–#4) |
| 5 | Admin panel, enquiries, S3 uploads, SES | 🚧 **In progress**: 5a built (PR pending); 5b–5d to do |
| 6 | Tests, Dockerfile, health endpoint | ⬜ To do |
| 7 | Terraform bootstrap | ⬜ To do |
| 8 | Terraform modules (AWS infrastructure) | ⬜ To do |
| 9 | GitHub Actions CI/CD | ⬜ To do |
| 10 | Stretch: EKS, Helm, ArgoCD, Prometheus/Grafana | ⬜ Optional |
| 11 | README: architecture, costs, screenshots | ⬜ To do |

## Done

### Phases 1–2: foundation
- Next.js 16 (App Router, `cacheComponents`), Tailwind v4, shadcn/base-ui, Prisma 7 with Postgres. Postgres runs locally via `docker compose`, and the database is seeded with properties, agents, testimonials and settings.

### Phase 3: pages
- Home, properties (search, filters, grid/map views), property detail with an enquiry form, agents, agent profile, about, contact, saved homes (stored in the browser) and a 404 page.

### Phase 4: motion
- Lenis smooth scrolling on GSAP's ticker, text reveals, page view transitions.
- MapLibre 3D map with price pins, 360° tour, SVG floor plan, animated filter grid, enquiry morph.

### Design pass (merged)
- **Hero, wide landscape screens:** the villa-lift hero. It uses two aligned renders; scrolling pins the hero for about 3 screens while the upper floor lifts off to show the rooms inside. Built by `scripts/build-hero-assets.mjs` → `public/hero/`; geometry is in `src/components/hero/villa-geometry.ts`.
- **Night hero (Noir theme):** the same three layers built from night renders (`node scripts/build-hero-assets.mjs <bg> <lifted> night` → `villa-*-night-*.webp`). CSS picks the set by `data-theme`; the night set loads on the client (at once in Noir, after the hero is ready in Limestone), and `setTheme` waits up to 400 ms for the new set to decode (`onThemePrepare` in `src/lib/use-theme.ts`) so the cross-fade never shows a blank frame.
- **Hero, phones and portrait tablets:** `PhotoHero`, a single full-screen dusk photo, the same in both themes. Which hero shows is decided by `HERO_WIDE` (in villa-geometry.ts) and mirrored by `.hero-wide` / `.hero-narrow` in `globals.css`.
- The hero search hands over to a header search once it scrolls away (`src/lib/hero-search.ts`).
- **Themes:** Limestone (light, the default) and Noir (the original dark).
  - Header toggle plus a switch in the mobile menu. The visitor's choice is saved in localStorage and applied before first paint.
  - The default is set in `src/lib/theme.ts`; the palettes live in `globals.css` under `[data-theme]`.
  - The map basemap follows the theme.
- **Fonts and type:** Newsreader + Jost. Mono labels, numbered eyebrows and heading dashes removed; consistent `field-label` / `meta-label`.
- **Other changes:**
  - editorial "Featured" index instead of the horizontal scroller;
  - native cursor;
  - calmer card hover;
  - rebuilt mobile menu;
  - phone and tablet spacing fixes.
- **Not chosen:** the earlier plan to render a Blender frame-sequence hero was replaced by the villa-lift approach.

### Islamabad relocation
- All sample content now sits in Islamabad: sectors and societies (E-7, F-6, F-11, Blue Area, DHA Phase 2, Bahria Enclave, Gulberg Greens) with real coordinates. Agents, addresses, buildings and phone numbers are fictional.
- Prices are PKR in crore/lakh (`formatPrice`, plus `formatPriceShort` for map pins and `pkrParts` for big stats, all in `src/lib/format.ts`). The price filter uses PKR steps.
- `Property.landMarla` holds plot size (20 marla = 1 kanal). Houses, villas and plots show it in kanal/marla (`formatLand`); covered area stays in sq ft.

## Phase 5: admin and back end (in progress)

Shipped as four PRs, each merged before the next starts. Owner decisions: LocalStack locally for both S3 and SES; drafts via `published` + `publishedAt`; tests committed with every PR; security hardening designed in up front.

### 5a: foundations, auth, listings (built on `feature/admin-panel`)
- **Route groups:** public pages live in `src/app/(site)/` (its layout adds the preloader, cursor, smooth scroll, header and footer). `src/app/admin/` has its own plain layout. The root `not-found.tsx` wraps `NotFoundContent` in `SiteChrome` for unmatched URLs.
- **Env:** `src/lib/env.ts` validates `process.env` with zod (schema in `env-schema.ts`). Production requires `SESSION_SECRET` (≥32 chars) and `IP_HASH_SALT` (≥16). See `.env.example`. Code reads `env.X`; only `next.config.ts` and the seed read `process.env`.
- **Logging:** `src/lib/logger.ts` writes JSON lines to stdout/stderr (`auth.login_failed`, `listing.saved`, …). It never logs secrets or raw IPs.
- **Client IP:** `src/lib/ip.ts`. X-Forwarded-For is trusted only when `TRUST_PROXY_HOPS` > 0 (set it to 1 behind the ALB).
- **Sessions:**
  - Cookie `aurelia_admin` = signed `adminId.sessionVersion.expiry` (HMAC-SHA256, compared with `timingSafeEqual`): `session-token.ts`, `session.ts`.
  - `getAdmin()` / `requireAdmin()` in `src/lib/auth.ts` (React `cache()` only) also check `AdminUser.sessionVersion`, so logging out signs the admin out everywhere.
  - `src/proxy.ts` is only an optimistic signature check plus `X-Robots-Tag`.
- **Login throttle:** `LoginAttempt` table: 5 failures per IP in 15 min, or 10 per account in 1 h. The error is generic, and a dummy hash is checked for unknown emails.
- **Drafts:**
  - `Property.published` (default false) and `publishedAt`. The migration backfilled existing rows as live.
  - Every public read in `queries.ts` filters on `published`, as do the sitemap, similar listings, agent pages and agent counts.
  - Publishing needs at least one photo, a price, an address, an area, a city and coordinates (`publishProblems` in `listing-schema.ts`).
- **Admin UI:**
  - `/admin/login`.
  - `/admin`: counts and latest enquiries.
  - `/admin/listings`: a table of all listings.
  - `/admin/listings/new` and `/admin/listings/[id]`:
    - fields: PKR price with a live crore/lakh preview, kanal + marla → `landMarla`, sq ft;
    - actions: Save, Publish, Unpublish, Delete.
  - Writes call `updateTag("properties" | "agents" | "property:<slug>")`.
- **SEO and headers:**
  - `robots.ts` disallows `/admin`; `sitemap.ts` lists only published listings.
  - `next.config.ts` sets a static CSP (no nonces, since they would force dynamic rendering), plus `frame-ancestors 'none'`, nosniff, Referrer-Policy, Permissions-Policy and HSTS in production.
  - Checked: map, hero and 360° viewer show no CSP violations.
- **Seed:** refuses an unset, default or short `SEED_ADMIN_PASSWORD` when `NODE_ENV=production`.
- **Tests:** Vitest unit tests in `tests/unit/` (`npm test`). Playwright e2e tests in `tests/e2e/` (`npm run test:e2e`) build and run `next start` on port 3100 with `TRUST_PROXY_HOPS=1`, so each test gets its own IP; `E2E_SKIP_BUILD=1` reuses the last build.
- **CI:** `.github/workflows/ci.yml` runs on PRs and on main: Postgres service, migrate + seed, lint, `next typegen` + tsc, unit tests, build. e2e joins CI in phase 6.
- `src/lib/media.ts` `deleteMedia()` is the hook for removing S3 objects; it is wired to S3 in 5b.

### 5b: `feature/admin-uploads` (next)
- **LocalStack:**
  - Add a `localstack` service to compose (`SERVICES=s3,ses`, `LOCALSTACK_AUTH_TOKEN`) and `npm run aws:up`.
  - `docker/localstack/init-aws.sh` creates the bucket. **Local only:** public-read on `listings/`, `tours/`, `agents/`, CORS for localhost:3000, a `tmp/` lifecycle rule expiring after 1 day, and SES sender verification.
- **Upload flow:**
  1. A presigned POST to `tmp/…`, with `content-length-range`, an exact `Content-Type` and a 5-minute expiry.
  2. `finalizeUpload` runs `HeadObject` plus a ranged GET, then `image-size` to check the real type and dimensions.
  3. Valid files are copied to their final key; invalid objects are deleted.
- **360° photos:** JPEG, 2:1 (±1%), at most 8192×4096; the upload sets `tourUrl`.
- **Photo manager:** drag-and-drop upload, reordering (`reorderImages` in one transaction), alt text, delete.
- **Cleanup:** deleting a listing, a photo or a tour also deletes the S3 objects. `scripts/s3-reconcile.ts` (dry run by default, `--apply` to delete) finds orphans.
- `remotePatterns` and the CSP already pick up the origin of `S3_PUBLIC_URL`.

### 5c: `feature/admin-enquiries`
- Add `Enquiry.emailStatus` (PENDING/SENT/FAILED) and `emailError`.
- `/admin/enquiries`: an inbox with status, notes, and a retry for failed emails.
- `src/lib/mail.ts` sends through SESv2 to the admin plus an auto-reply to the buyer, via `after()`. Buyer input is HTML-escaped and CR/LF is stripped from headers.
- Locally, check sent emails at `localhost:4566/_aws/ses`.

### 5d: `feature/admin-agents-settings`
- Agents CRUD, with the photo uploaded through the same flow.
- Settings: phone, WhatsApp, email, address.
- `/admin/account`: change password, which bumps `sessionVersion`.
- Admin user management stays out of scope (seeded admin only).

## Later phases
- **6. Tests and packaging:** Vitest (unit), Playwright (end-to-end: search, enquiry, admin upload), a multi-stage Dockerfile, a full local stack in compose, and a `/api/health` endpoint.
- **7. Terraform bootstrap:** remote state bucket and lock, a GitHub OIDC deploy role, AWS Budgets alerts at $10, $25 and $50, and cost-anomaly detection.
- **8. Terraform modules:** network → ECR → RDS → ECS Fargate + ALB → S3 + CloudFront + WAF → observability (CloudWatch, X-Ray).
  - **Media bucket:** private, with block-public-access on, read only through CloudFront Origin Access Control. `S3_PUBLIC_URL` = the CloudFront URL. Public-read exists only in the LocalStack init script.
  - **Lifecycle:** a rule expiring `tmp/` after 1 day; CORS limited to the site origin for presigned POSTs.
  - **App config:** `TRUST_PROXY_HOPS=1` behind the ALB; `SESSION_SECRET` and `IP_HASH_SALT` come from Secrets Manager.
- **9. GitHub Actions:**
  - CI: lint, types, tests, checkov, tflint, Trivy;
  - deploy to staging;
  - production blue/green deploys with automatic rollback;
  - `infra-up` / `infra-down` workflows.
- **10. Stretch:** EKS + Helm + ArgoCD + Prometheus/Grafana.
- **11. README:** architecture diagram, cost breakdown and screenshots.

**Cost strategy:** build locally; bring the AWS stack up only to work or demo (`infra-up` / `infra-down`); scale ECS to zero at night. Only cheap resources stay up: ECR, S3, Terraform state and Route 53.

## Definition of done (whole project)
- `docker compose up`: listings, filters, enquiry, admin upload and email all work locally, and Playwright passes.
- Lighthouse 90+; every animation respects `prefers-reduced-motion`.
- Staging works over HTTPS through CloudFront and WAF; enquiry emails arrive via SES; traces show up in X-Ray.
- A bad production deploy triggers an alarm and rolls back automatically. A k6 load test scales ECS tasks from 2 to 4.

## Running and verifying locally
- **Docker:** Docker Desktop must be running (WSL integration). Postgres is published on **5433**, not 5432, through the local, uncommitted `docker-compose.override.yml`; `.env` points `DATABASE_URL` at 5433.
- **Workflow:** one branch per change, a PR into `main`, merged with a merge commit. CI (lint, types, unit tests, build) runs on every PR. Run e2e locally before opening one.
- **Admin:** http://localhost:3000/admin, signing in as `admin@aurelia.local` / `change-me-locally` (seeded). `.env` needs only `DATABASE_URL` locally; copy `.env.example`.
```bash
npm install                      # also generates the Prisma client and copies the MapLibre worker
npm run db:up                    # Postgres in Docker
npm run db:migrate && npm run db:seed
npm run dev                      # http://localhost:3000
npx tsc --noEmit && npm run lint && npm test # before every commit
npm run test:e2e                 # Playwright on :3100 (needs the seeded DB)
```
- **Next 16 + `cacheComponents`:** database reads need `"use cache"` or a Suspense boundary.
- **Prisma:** the CLI is pinned to 7.x; the client is imported from `@/generated/prisma/client`.
- **Hero images:** after changing the source renders, rebuild them with `node scripts/build-hero-assets.mjs`.
- **Screenshots:** use Playwright (`@playwright/test` is installed); test at 390, 820, 1024 and 1440px widths, in both themes.
- **Route types:** after adding routes, run `npx next typegen` before `tsc` (CI does this).
- **e2e gotcha:** cacheComponents keeps earlier pages mounted but hidden (`<Activity>`), so text assertions should filter `{ visible: true }`. Streamed 404s return HTTP 200, so assert the rendered 404 instead of the status code.
- **Shell:** never run `pkill -f` / `pgrep -f` with a pattern that also appears in the same command; find the PID first, then kill it.
