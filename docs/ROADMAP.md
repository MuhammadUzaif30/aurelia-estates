# Aurelia Estates: roadmap and progress

A single-agency luxury real-estate site, built as a portfolio piece to show both front-end craft and production-grade DevOps on AWS.

**Scope:** property listings only; listings are managed by admins. There are no buyer accounts and no payments. Leads come in through enquiry forms.

**Rule for every commit and PR:** no Claude/AI attribution of any kind (see [CLAUDE.md](../CLAUDE.md)).

_Last updated: 2026-12-15 (full check before phase 5: build, routes, interactions all pass)_

## Status at a glance

| # | Phase | Status |
|---|-------|--------|
| 1 | Scaffold, design system | ✅ Done |
| 2 | Prisma schema, local Postgres, seed | ✅ Done (in the phase 1 commit) |
| 3 | Pages and components | ✅ Done |
| 4 | Animation pass | ✅ Done (4a + 4b) |
| — | Design pass (hero, night hero, themes, fonts, mobile, Islamabad content) | ✅ Done and merged (PRs #1–#4) |
| 5 | Admin panel, enquiries, S3 uploads, SES | ⏭️ **Next**: owner has confirmed; start in a new chat |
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

## Next up: phase 5 (admin and back end)

**Already in place (build on these, don't redo them):**
- `submitEnquiry` (`src/app/actions/enquiry.ts`): zod validation, honeypot, 5-per-hour rate limit on a salted IP hash (`IP_HASH_SALT`), saves to `Enquiry`. A comment marks where the SES notification goes.
- `AdminUser` model, seeded from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (local default `admin@aurelia.local` / `change-me-locally`), hashed with scrypt by `hashPassword` / `verifyPassword` in `src/lib/password.ts`. No login or session code exists yet.
- `Enquiry.status` enum (NEW → CLOSED_WON/LOST) and `notes`, ready for the inbox.
- `Setting` key/value table (phone, WhatsApp, email, office address), read by `getSettings`.
- `Property.tourUrl` (360° viewer ready), `landMarla`, `currency` (PKR default), and `PropertyImage.position` for photo ordering.
- Read queries live in `src/lib/queries.ts` with `"use cache"` + `cacheTag("properties")`. Admin writes must call `revalidateTag` / `updateTag` so the public pages refresh (check the Next 16 docs for the right API).

**To build:**
- **Admin panel:** auth for admins only. Create, edit and publish listings and agents, with photo ordering.
- **Enquiries:** stored in the database, with an inbox and status in the admin panel and an email notification.
- **Uploads:** photos to S3 via presigned URLs (MinIO or LocalStack locally), served through CloudFront later.
- **360° tours:** a "360° photo" field on the listing form. It accepts an equirectangular JPEG (2:1, from an Insta360 / Ricoh Theta or a phone panorama app), uploads through the same presigned flow and sets `Property.tourUrl`. Check for a 2:1 ratio and cap the size at about 8K × 4K. The viewer (`virtual-tour.tsx`, `tour-scene.tsx`) already works; the two seeded tours are CC0 samples.
- **Listing form, Pakistan fields:** price in PKR, plot size in kanal/marla (`landMarla`) and covered area in sq ft.
- **Email:** SES (LocalStack locally).
- Settings editing: phone, email, office address.

## Later phases
- **6. Tests and packaging:** Vitest (unit), Playwright (end-to-end: search, enquiry, admin upload), a multi-stage Dockerfile, a full local stack in compose, and a `/api/health` endpoint.
- **7. Terraform bootstrap:** remote state bucket and lock, a GitHub OIDC deploy role, AWS Budgets alerts at $10, $25 and $50, and cost-anomaly detection.
- **8. Terraform modules:** network → ECR → RDS → ECS Fargate + ALB → S3 + CloudFront + WAF → observability (CloudWatch, X-Ray).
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
- **Workflow:** one branch per change, a PR into `main`, merged with a merge commit. There is no CI yet (phase 9), so run the checks below before every PR.
```bash
npm install                      # also generates the Prisma client and copies the MapLibre worker
npm run db:up                    # Postgres in Docker
npm run db:migrate && npm run db:seed
npm run dev                      # http://localhost:3000
npx tsc --noEmit && npm run lint # before every commit
```
- **Next 16 + `cacheComponents`:** database reads need `"use cache"` or a Suspense boundary.
- **Prisma:** the CLI is pinned to 7.x; the client is imported from `@/generated/prisma/client`.
- **Hero images:** after changing the source renders, rebuild them with `node scripts/build-hero-assets.mjs`.
- **Screenshots:** use Playwright (`@playwright/test` is installed); test at 390, 820, 1024 and 1440px widths, in both themes.
- **Shell:** never run `pkill -f` / `pgrep -f` with a pattern that also appears in the same command; find the PID first, then kill it.
