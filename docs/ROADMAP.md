# Aurelia Estates: roadmap and progress

A single-agency luxury real-estate site, built as a portfolio piece to show both front-end craft and production-grade DevOps on AWS.

**Scope:** property listings only; listings are managed by admins. There are no buyer accounts and no payments. Leads come in through enquiry forms.

**Rule for every commit:** no AI co-author trailers; the README credits the tools used (see [CLAUDE.md](../CLAUDE.md)).

_Last updated: 2026-12-25 (phases 1 to 9, 11 and the admin review done; phase 10 is optional; staging is down between sessions)_

## Status at a glance

| # | Phase | Status |
|---|-------|--------|
| 1 | Scaffold, design system | ✅ Done |
| 2 | Prisma schema, local Postgres, seed | ✅ Done (in the phase 1 commit) |
| 3 | Pages and components | ✅ Done |
| 4 | Animation pass | ✅ Done (4a + 4b) |
| — | Design pass (hero, night hero, themes, fonts, mobile, Islamabad content) | ✅ Done and merged (PRs #1–#4) |
| 5 | Admin panel, enquiries, S3 uploads, SES | ✅ Done: 5a–5e merged (PRs #6, #7, #8, #10, #11) |
| 6 | Tests, Dockerfile, health endpoint | ✅ Done: 6a and 6b merged (PRs #12, #17) plus a wrap-up PR |
| — | Admin review (from a screenshot review of the admin) | ✅ Groups A–D done; PR from `phase-7/admin-review-integrated` (see [ADMIN-REVIEW.md](ADMIN-REVIEW.md)) |
| 7 | Terraform bootstrap | ✅ Done, region ap-southeast-2 |
| 8 | Terraform modules (AWS infrastructure) | ✅ Done: 8a–8e built and tested on staging (last session 2026-12-22) |
| 9 | GitHub Actions CI/CD | ✅ Done: up, down, guard and blue/green deploys with automatic rollback, all proven live ([PLAN-9.md](PLAN-9.md)). Prod is described, not built ([PROD.md](PROD.md)) |
| 10 | Stretch: EKS, Helm, ArgoCD, Prometheus/Grafana | ⬜ Optional |
| 11 | README: architecture, costs, screenshots | ✅ Done |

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

## Phase 5: admin and back end (done)

Shipped as five PRs, each merged before the next starts. Owner decisions: LocalStack locally for both S3 and SES; drafts via `published` + `publishedAt`; tests committed with every PR; security hardening designed in up front.

### 5a: foundations, auth, listings (merged, PR #6)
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
- **CI:** `.github/workflows/ci.yml` runs on PRs and on main: lint, `next typegen` + tsc, unit tests, build. (Since 6a the build runs with no database; e2e joins CI in 6b.)
- `src/lib/media.ts` `deleteMedia()` is the hook for removing S3 objects; it is wired to S3 in 5b.

### 5b: S3 photo and 360° uploads (merged, PR #7)
- **LocalStack** (`localstack/localstack:2026.11.3`, S3 + SES; SES v2 is its own LocalStack service, `sesv2`, added in 5c):
  - Started with `npm run aws:up`.
  - Needs `LOCALSTACK_AUTH_TOKEN` in `.env` (a free account token, read by compose); the current image exits without it.
  - `docker/localstack/init-aws.sh` creates `aurelia-media` with:
    - CORS for :3000 and :3100 (e2e);
    - **local-only** public-read on `listings/`, `tours/` and `agents/`;
    - the lifecycle rule;
    - the verified SES identities.
- **Upload flow** (`src/app/admin/actions/media.ts`, rules in `src/lib/upload-policy.ts`):
  1. `createUpload`: `requireAdmin` first, then the MIME allow-list. It returns a 5-minute presigned POST pinned to one key (`listings/{id}/{hex}.{ext}` or `tours/{id}/{hex}.jpg`), with `content-length-range` (photos 15 MB, tours 25 MB), an exact `Content-Type`, and the `upload=pending` tag (all conditions verified: wrong type or missing tag → 403, too big → 400).
  2. The browser POSTs straight to S3 with progress (`upload-client.ts`).
  3. `finalizeUpload` re-checks the key's format and owner, then runs `HeadObject` (stored size) and a ranged GET (128 KB, retried at 1 MB). The **magic bytes** must match the key's type, and the **dimensions come from image-size** on the stored bytes. The client's claims are never used. Photos must be ≥ 800 px wide. Tours must be JPEG, 2:1 ±1% and ≤ 8192×4096. An invalid object is deleted and the upload rejected; a valid one has its pending tag removed and gets its DB row (or `tourUrl`).
- **PhotoManager:** multi-file choose or drop, per-file progress, drag reordering (dnd-kit, pointer and keyboard) plus up/down buttons. A reorder is saved in one transaction by `reorderImages`. Alt text is edited inline. Delete removes the row and then the object. The first photo is the cover. A live listing can't lose its last photo.
- **TourManager:** a client-side 2:1 pre-check gives instant feedback, and the server stays the authority. It shows a preview link, "View tour on site" when the listing is live, and Remove (which also deletes the object). Replacing a tour deletes the old object.
- **Cleanup:**
  - Deleting a listing deletes all its photos and its tour (`deleteMedia`, after the DB commit; failures are logged).
  - `npm run media:reconcile [-- --apply] [--min-age-hours=24]` lists and deletes orphans under `listings/`, `tours/` and `agents/` that no row references.
- **Config:**
  - `next.config.ts` builds `remotePatterns`, `img-src` and `connect-src` from `S3_PUBLIC_URL`, plus the S3 upload origin (the LocalStack endpoint locally, the regional bucket endpoint on AWS).
  - `images.dangerouslyAllowLocalIP` is on only when the media host is localhost.
- **Hydration:** file inputs stay disabled until hydration, so a file picked early is never silently dropped. The login form exposes `data-hydrated` for tests.
- **Tests:**
  - Unit: keys, allow-lists, magic bytes, the verifier (sharp-generated images, nothing binary committed), orphan detection.
  - e2e:
    - the listing test now uploads its photo through the UI, and deleting the listing empties its S3 prefix;
    - upload 3 photos (JPEG/PNG/WebP), reorder with the buttons and by drag, and the public card's cover follows;
    - deleting a photo removes its object;
    - a fake JPEG is rejected and its object deleted;
    - a non-2:1 tour is rejected;
    - a 2:1 tour is accepted and loads in the viewer.
- **CI:** the upload e2e tests stay local. LocalStack would need the auth token as a repo secret and a 1.6 GB image pull on every run; revisit in phase 6 or 9.

### 5c: enquiry inbox and SES (merged, PR #8)
- **Migration `enquiry_email_status`:** `Enquiry.emailStatus` (PENDING/SENT/FAILED, for the team alert), `emailError` (short SES error, never content) and `autoReplySentAt`. Buyer emails are stored lower-cased (existing rows too) so the per-address limit compares like with like.
- **`/admin/enquiries`:**
    - status filters with counts (NEW first, then newest), search by name, email or phone, 20 per page;
    - each row shows name, contact, listing, date, status and an **"Email failed"** badge; the page intro counts leads that got no alert;
    - the detail panel has mailto (with subject), tel and WhatsApp (`wa.me`, local numbers get +92) links, the message as plain text, status and notes (`updateEnquiry`: `requireAdmin` first, zod, then `refresh()`), and **Retry email** for failed alerts;
    - **Mark as sold / rented** (and back to available) on the linked listing: `setPropertyStatus` with `updateTag("properties" | "agents" | "property:{slug}")`.
- **Email (`src/lib/mail.ts`, templates in `src/lib/mail-templates.ts`):**
    - `sendEnquiryEmails` runs in `after()`, so it never slows or fails the form, and only after the honeypot, validation and per-IP rate limit pass.
    - **Team alert** to `ENQUIRY_NOTIFY_EMAIL`, falling back to the `email` setting; Reply-To is the buyer. Text and HTML parts; every buyer value is HTML-escaped and header values lose control characters. A sent alert is never re-sent; a failed one can be retried.
    - **Auto-reply** to the buyer: at most one per address per hour (claimed under a Postgres advisory lock so parallel submissions can't both send; released if SES fails). It repeats nothing the buyer typed except a first name that passes a strict check, so the form can't be used to send arbitrary text to third parties.
    - Logs carry enquiry ids and SES error codes only, never the message, name or address.
- **Tests:** unit tests for escaping, header safety, the fallback address, status transitions and contact links; e2e (local, LocalStack) for the alert and auto-reply at `localhost:4566/_aws/ses` with a script-injection string escaped, the one-auto-reply limit, the honeypot sending nothing, the inbox (search, status, notes, contact links, Sold ribbon on the public page) and a failed alert being flagged and retried.
- **Known gap ([issue #9](https://github.com/MuhammadUzaif30/aurelia-estates/issues/9), partly fixed in 5d):** after `updateTag`, other visitors get the previous cached data for one more load. 5d reads a listing's availability fresh, so Sold/Rented shows at once; other edits are still stale for one load.
- **On AWS (phase 8):** verify the sending domain (DKIM, SPF, DMARC) and request SES production access, since the sandbox only delivers to verified addresses, so buyers wouldn't get auto-replies. The app role needs `ses:SendEmail` on that identity.

### 5d: agents, settings, stale-load fixes (merged, PR #10)
- **`/admin/agents`:** a list in display order with photo, title and listing count. Create and edit cover name, URL (generated from the name, with "-2", "-3" when taken; a typed URL that's taken is a field error), title, bio, email, phone (Pakistani format, normalised) and order.
    - **Photo:** the same presigned flow under `agents/{id}/` and **the same server-side check** of the stored object (magic bytes, `image-size` dimensions, size; at least 400 px wide, up to 5 MB). Replacing or removing a photo deletes the old object. `Agent.photoUrl` is now optional (migration `agent_photo_optional`); without a photo, public pages show the agent's initials.
    - **Delete:** the confirm says how many listings become unassigned. Listings stay live with `agentId` null (`onDelete: SetNull`), and the photo object is deleted.
    - Every write calls `updateTag("agents")` and `updateTag("properties")`, since listing pages show the agent.
- **`/admin/settings`:** phone, WhatsApp, email and office address, validated with zod. Phone and WhatsApp must be Pakistani numbers (mobile `3XX XXXXXXX`, landline or UAN) and are stored as `+92 …`. The email field explains it is the fallback for enquiry alerts, and says whether `ENQUIRY_NOTIFY_EMAIL` currently overrides it. Saving upserts the `Setting` rows in one transaction, then `updateTag("settings")`.
- **Shared code:** `src/lib/phone.ts`, `settings-schema.ts`, `agent-schema.ts` (with `uniqueSlug`); `src/lib/media-verify.ts` holds the stored-object check used by listing photos, tours and agent photos. Admin forms submit in a transition, so a failed save keeps what was typed.
- **Fixes found while testing:**
    - **Pages regenerated on demand returned 500** (`CLIENT_HOOK_DYNAMIC`): the site header and smooth scrolling read `usePathname()` outside Suspense. Any listing created after the build failed on its first load after an edit. The header now renders its URL-aware version inside Suspense, with the same header as the fallback, and scroll reset is its own Suspense child.
    - **Issue #9:** a listing's availability (status badge and enquiry panel) is read uncached inside Suspense after `connection()`, so Sold/Rented shows on the first load. The rest of the page stays prerendered.
- **Tests:** unit tests for phone parsing, the settings and agent schemas, `uniqueSlug` and agent keys. E2e covers creating an agent (with a validation error), uploading a photo (a fake JPEG is rejected and deleted), replacing it (the old object is deleted), assigning the agent to a new listing and seeing them on `/agents`, `/agents/{slug}` and the listing, editing settings and checking the footer's phone and WhatsApp link, and deleting an agent who has listings.
- **Not in 5d:** `/admin/account` (password change) moved to 5e.

### 5e: admin account and admin bootstrap (merged, PR #11)
- **`/admin/account`:** change the password (current, new, confirm).
    - **Validation:** `requireAdmin` first, then zod (`changePasswordSchema` in `src/lib/password-policy.ts`). The new password must pass the rules (12–128 characters; three character types or a 20+ character passphrase; not common; not containing the email name) and differ from the current one.
    - **Checking the current password:** verified with the scrypt helpers. Wrong attempts are recorded in `LoginAttempt` and limited exactly like sign-ins (5 per IP per 15 minutes, 10 per account per hour), so a stolen session can't be used to guess faster.
    - **On success:** the password is rehashed and `sessionVersion` bumped, which signs out every other session. The current browser gets a reissued cookie at the new version and stays signed in.
- **Nav:** "Account" added to the admin side nav.
- **`npm run admin:bootstrap` (`scripts/admin-bootstrap.ts`):** creates the first admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` without touching content (unlike `db:seed`, which wipes listings, agents and enquiries). `--reset` sets a new password for a lost account, signs out its sessions and clears its failed sign-ins. In production it refuses the default or a weak password, using the same rules as the account page; the seed's guard now uses those rules too.
- **Docs:** [DEVELOPMENT.md](DEVELOPMENT.md) (then the README) covers local setup, creating the first production admin, routine rotation, lost-password reset and `SESSION_SECRET` rotation.
- **Tests:** unit tests for the password rules, the change-password schema and the production seed guard. E2e uses a throwaway admin: a wrong current password, a weak password and a mismatched confirmation are rejected (and the old password still works); a successful change keeps this session, signs out a second signed-in session, and the old password stops working while the new one works; the sixth wrong attempt is locked out.
- **Instant admin navigation:** every admin page renders its data inside Suspense behind a shared `PanelSkeleton`, so side-nav links, filters and opening a row switch at once instead of blocking on the database. This clears Next's "uncached data during a navigation" dev insight on all admin routes.
- Admin user management (several admins, roles) stays out of scope.

### Carried forward from phase 5
- **Issue #9:** after an admin edit, another visitor can get the old `"use cache"` data once (availability is already read uncached). Revisit in phase 8 with the production cache handler.
- **e2e in CI:** done in 6b: core on PRs, full suite with LocalStack on main and nightly.

## Phase 6: tests and packaging

Two PRs. Owner decisions: the build never reads the database, one image is promoted unchanged through every environment, and there is no public revalidation endpoint. PRs run a `core` Playwright project that needs no secret; the full suite, with LocalStack, runs on main and nightly.

### 6a: build without a database, Docker, health (merged, PR #12)
- **No database at build time.** Before 6a, `next build` prerendered listings, advisors, settings and stats from the database, so CI had to seed Postgres before building and an image would have shipped demo content.
    - Listing and advisor pages: `generateStaticParams` returns one placeholder (`__build-placeholder__`, always a 404), because cacheComponents needs at least one param. Real slugs render on their first request and are then cached by the tagged `"use cache"` reads (ISR upgrade).
    - Home (featured, stats, testimonials), `/properties` filter options, the `/agents` grid, about stats, contact channels, and the header and footer settings render inside Suspense after `connection()`. They stream into the same response from the runtime cache; the rest of each page stays in the static shell.
    - `sitemap.xml` is generated per request.
    - **Guard:** a Prisma query extension (`src/lib/build-guard.ts`) throws during `phase-production-build`, so a future build-time read fails the build loudly. CI builds with an unreachable `DATABASE_URL`.
- **Trade-offs accepted:**
    - the sections above render on each request (from cached data, no database hit while cached), and those pages' HTML is `private, no-store`, so CloudFront won't cache it in phase 8 (static assets still cache);
    - prefetched shells show skeletons sized like the content;
    - the first visit to each listing after a deploy pays one render per task.
    - SEO is unchanged: content is in the server HTML, and metadata is blocked into `<head>` for bots.
- **Real 404s.** With Cache Components a page's own `notFound()` runs after the shell has streamed with a 200, so the first request for an unknown slug got a soft 404 (and every random slug wrote a 404 page into the ISR cache).
    - `src/proxy.ts` checks `/properties/:slug` and `/agents/:slug` before rendering, with an indexed lookup in `src/lib/slug-presence.ts`. Unknown and draft slugs are rewritten to the prerendered placeholder with status 404, identical for both cases, and nothing new is cached.
    - **Cache:** a bounded in-process LRU (1000 entries; hits 60 s, misses 10 s), cleared by listing and agent admin writes in the same process. Slugs that can't be valid skip the lookup.
    - **Fail open:** lookups time out after 1.5 s, and any error lets the request through, so the page's `notFound()` is the backstop.
    - **Staleness window:** on another task (phase 8, several ECS tasks), a newly published listing can 404 for up to 10 s, and an unpublished one can still pass Proxy for up to 60 s, where the page's own `notFound()` then gives a soft 404.
- **Runtime CSP, fixed image patterns.**
    - The Content-Security-Policy is built per request in Proxy from runtime env (`src/lib/csp.ts`); the other security headers stay in `next.config.ts`.
    - `images.remotePatterns` is fixed (Unsplash, `**.cloudfront.net`) and `dangerouslyAllowLocalIP` is gone. Plain-http LocalStack media is rendered unoptimized through `MediaImage`.
    - Nothing environment-specific is in the build. **Phase 9 note:** a custom media domain (not `*.cloudfront.net`) needs adding to `remotePatterns`.
- **Health:** `GET /api/health` is liveness only (no database). `GET /api/health/db` runs `SELECT 1` with a 2 s timeout and returns 503 `{"status":"error","db":"unavailable"}` with no details. Both are `no-store`.
- **Dockerfile:** `deps` → `builder` → `tools` / `runner`, on `node:22-bookworm-slim` pinned by digest.
    - **runner:** standalone output, Debian security updates applied at build (the base image lagged fixable HIGH CVEs in zlib, util-linux and shadow), uid 1000, no npm/yarn/corepack, writable only `.next/cache` and `.next/server/route-cache` (works with a read-only root plus tmpfs), and a `HEALTHCHECK` on `/api/health`. About 425 MB.
    - **tools:** one-off tasks only, run as plain binaries with no npm in the image: `prisma migrate deploy` (the default command), `tsx scripts/admin-bootstrap.ts`, `tsx scripts/media-reconcile.ts`, and `prisma db seed` locally. Debian security updates are applied, and `effect` is overridden to 3.22.1 (a `@prisma/config` pin with a HIGH CVE).
    - **Build:** placeholder env is set only inside the build `RUN`; `.dockerignore` keeps `.env*` out, and standalone `.env` copies are deleted.
- **Compose:** `migrate` (tools) runs after `db` is healthy, and `app` (runner) starts after it.
    - **Hardening:** a read-only root, tmpfs caches, `cap_drop: ALL` and `no-new-privileges`.
    - **LocalStack:** reached through the network alias `localhost.localstack.cloud`, which the host resolves to 127.0.0.1, so one URL works for the browser and the container. Optional without a token.
    - **npm scripts:** `stack:up`, `stack:seed`, `stack:bootstrap`, `stack:down`.
- **CI:**
    - The `check` job has no Postgres.
    - The new `docker` job runs hadolint, builds both targets with the GHA cache, then runs Trivy: gating (fixable CRITICAL/HIGH) on both images. Then `scripts/docker-smoke.sh` runs against a fresh empty database. It checks health, that no demo content shows, real 404s, the runtime CSP, the non-root user, and that `/api/health/db` returns 503 after the database stops.
    - `.github/dependabot.yml` updates npm (minor/patch grouped), GitHub Actions and the Docker base digest weekly. Third-party actions are pinned by SHA.
- **Tests:**
    - **Unit:** build guard, slug presence cache (TTLs, LRU eviction, fail open on error and on timeout), CSP, media URL.
    - **e2e:** `not-found.spec.ts` checks first-request 404s for unknown, invalid and draft slugs, 200s for live ones, and client-side navigation and prefetch to a missing slug. `expectNotFound` now asserts the status code.

### 6b: e2e coverage and CI (merged, PR #17)
- **Two Playwright projects over the same specs.** `core` excludes tests tagged `@aws` and runs on every PR with no secret; `full` runs everything with LocalStack. Tags are per test (`{ tag: "@aws" }`, the `AWS` helper), so a spec keeps whatever doesn't touch AWS in core. 13 of 47 tests are `@aws`: all of `admin-media` and `admin-enquiries` (they assert uploads and emails), the upload paths in `admin-listings` and `admin-agents-settings`.
- **Core stand-ins for AWS.** `insertPhoto` gives a listing a stored photo row (a seed Unsplash URL, so deleting it touches no bucket). A new core test runs the full listing lifecycle with it (draft 404, refused without a photo, publish → 200 on the first request, unpublish → 404, delete).
- **New core specs:**
    - `public-search`: purpose, type, bedrooms, price and sort update the URL and results (expected results are queried from the database, so other tests' listings can't make it flaky); deep links; search and the empty state; grid/map; card → listing; drafts never listed.
    - `enquiry`: server-side validation per field with nothing stored; success stored as `NEW` and handled in the admin inbox; the honeypot stores nothing; the sixth enquiry in an hour from one IP is refused.
    - `health`: status, body, `no-store`, GET only. (The 503 path stays in the Docker smoke test, which can stop the database.)
    - `no-build-data`: the prerendered build output contains no listing, advisor or settings text from the database; a listing published and an advisor created after the build render on the first visit and appear in their lists; a deleted advisor 404s at once.
- **`ci.yml` `e2e-core` job:** a Postgres service, migrate + seed, then `--project=core`. Email goes to a closed port, so it fails fast in the background and never reaches real AWS. Shared setup lives in `.github/actions/e2e-setup` (npm ci, the Chromium download cached on the Playwright version, migrate + seed).
- **`e2e-full.yml`:** push to main, nightly (02:17 UTC) and manual dispatch; never `pull_request` or `pull_request_target`. `permissions: contents: read`; `LOCALSTACK_AUTH_TOKEN` is set only on the step that starts LocalStack. Postgres and LocalStack come from `docker-compose.yml`, so CI uses the same LocalStack init script as local runs. On failure: LocalStack logs, the report and traces as an artifact, and a `report-failure` job (the only one with `issues: write`) opens or comments on an `e2e-full` issue. README badges show both workflows.
- **LocalStack image caching:** not needed. On the first run on main, pulling Postgres and LocalStack took 11 s, which a cache restore plus `docker load` of 1.6 GB can't beat.
- **Prisma OpenSSL warning:** only the Prisma CLI in `tools` printed it (the app uses the pg driver adapter and never checks). `tools` now installs `openssl`.
- **First runs on main:** `e2e-full` 5m06s (60 s setup, 3m16s for 47 tests); CI's longest job is `docker` at about 6–7 min.

### Phase 6 wrap-up
- **Flaky test:** the "marks the listing sold" check matched two copies of the sold panel: React briefly holds the streamed panel in a hidden container outside `<main>` before swapping it in. Assertions on streamed text are now scoped to `<main>`.
- **`e2e-core` runs in the Playwright container** (`mcr.microsoft.com/playwright`, tag matching `@playwright/test`, checked by the setup action). Its first run on main spent 9 minutes on `playwright install --with-deps` while an Ubuntu mirror crawled; the image ships Chromium and its packages, so no apt step remains. `e2e-full` stays on the runner because it needs Docker for LocalStack; it runs on main and nightly, so nobody waits on it.
- **Docs-only changes skip the heavy jobs.** A `changes` job diffs the push or PR; if only `docs/` or Markdown changed, `docker` and `e2e-core` are skipped (lint, types, unit tests and build still run). `e2e-full` ignores docs-only pushes; the nightly run still happens.
- **Quality gates (PR #21):**
    - **Accessibility:** `accessibility.spec.ts` runs axe-core (WCAG 2.2 A/AA) on every public page type, the map view, the 404, the login and the main admin screens, in Limestone and Noir, at desktop size and on a phone. Fixes it found:
        - the logo link's name didn't contain its visible text (a missing space);
        - the gallery button's name left out "N photos" (and the badge said "1 photos");
        - the listing map's pin was an unnamed button (now a labelled image), and price pins' names now start with their visible price;
        - MapLibre's credit line is themed for contrast;
        - admin pages had no `<main>` landmark;
        - the dashboard's `<dl>` held links instead of `<dt>`/`<dd>` groups;
        - Limestone's bronze (`--brand` L 0.53 → 0.49) and red (`--danger`, now per theme) were under 4.5:1 for small text.
    - Map markers are exempt from the target-size rule only: pins must sit where the homes are (WCAG 2.5.8's "essential" exception), and the grid view lists the same homes.
    - **Phone:** a `mobile` project (Pixel 7) runs `@mobile` tests (menu, no sideways scrolling, filters, enquiry form by touch) and the `@a11y` scans again.
    - **Secrets scan in CI** (gitleaks, pinned by digest) on every PR and push. 7 reviewed false positives (a common-password deny-list and made-up test passwords) are pinned by fingerprint in `.gitleaksignore`.
    - **CodeQL** (`security-extended`) for TypeScript and the workflows, on PRs, main and weekly.
    - **Branch protection on `main`:** merging needs a PR with the CI checks passing, and history stays linear (squash merges).
- **Kept as is:** the Docker job (it proves the image builds without a database and passes Trivy, and runs alongside the other jobs) and the nightly full run (it catches drift in LocalStack and dependencies).

### Carried into phase 8
- **Cache consistency across several ECS tasks (issue #9).** Each task has its own in-memory `"use cache"` data, ISR cache and slug-presence LRU, and `updateTag` from an admin action reaches only the task that handled it. Choose one of:
    - a short `cacheLife` for public data;
    - a shared `cacheHandlers` backend (for example Redis/ElastiCache) with `refreshTags()` for tag invalidation across tasks;
    - a single app task.
  The slug-presence TTLs (60 s and 10 s) bound that cache's staleness either way.
- **Only `/api/health` is public.** Block `/api/health/db` at the ALB listener rule or the WAF; it is for internal deploy gates and compose only.

## Admin review (done, awaiting review)

An outside review of the admin, made from screenshots, was checked against the code and the data. Every finding is in four groups, each checked by the owner before the next starts. Branch `phase-7/admin-review`. The dev database was backed up first (`~/aurelia-backups/`).

### Group A: trust and data (done)
- **Separate e2e database.** The suite used the development database, so 116 test enquiries had piled up there. It now uses `aurelia_e2e` on the same server (or `E2E_DATABASE_URL`). `tests/e2e/prepare-db.ts` runs first in the Playwright web-server command: it creates, migrates and reseeds the database, and clears `.next/server/route-cache`, because pages rendered at runtime embed row ids. The URL's database name must contain `e2e` and differ from `DATABASE_URL`'s. CI's setup action no longer seeds.
- **Pakistan time everywhere.** The dashboard printed the server's zone (UTC). `formatDateTime` / `formatDateTimeShort` in `src/lib/format.ts` (Asia/Karachi) are the only date formatters; a unit test fails on any other `Intl.DateTimeFormat` in `src`.
- **Inbox newest first** in every tab, as on the dashboard (`inboxOrderBy`).
- **Live listings keep what publishing needs.** Saving a live listing runs `publishProblems` first (`liveSaveProblems`) and refuses without writing; drafts and unpublishing are never blocked. The dashboard lists live listings already missing details (read only).
- **Alert problems.** A team alert still PENDING after 10 minutes is "stuck" (`alertProblem`). The inbox flags failed and stuck alerts and filters to them (`?alert=problem`); the dashboard warns. A retry first claims the row with a conditional `updateMany`, so concurrent retries send once and a SENT alert is never resent. A stuck alert may already have gone out, so resending it needs confirmation (checked on the server too). Remaining gap: if SES accepts but recording the result fails, the row is PENDING and could be resent after confirmation. SES bounce tracking (SNS) belongs to phase 8.
- **`APP_ENV` and delivery checks.** Unset (= production) or `staging`: an https, non-local `SITE_URL` and a real `SES_FROM` are required, and reserved domains (`.example`, `.local`, `.test`, …, `src/lib/deliverability.ts`) are refused for `SES_FROM` and `ENQUIRY_NOTIFY_EMAIL`. `APP_ENV=local` is the local stack (compose, the e2e server, the Docker smoke test) and is refused without `AWS_ENDPOINT_URL`, so it can't switch the checks off on AWS. `src/instrumentation.ts` validates at startup and exits on a bad config. Settings refuses a placeholder site email on a real deployment; the dashboard says where alerts go. **Phase 8:** don't set `APP_ENV=local` (or `AWS_ENDPOINT_URL`) in the task definition.

### Group B: visual (done)
- **Agent photos showed as empty circles.** Cause: the seed asked Unsplash for 2000px originals (about 850 KB, 4–5 s each) and the About page for 2400px. Next's image optimizer downloads the whole source and gives up after 7 s with a 504; on a cold cache Ayesha Malik's portrait timed out. Portraits now use 600px face crops (~50 KB) and listing photos 1600px (seed, plus a one-off update of the dev database after a backup). `AgentPortrait` falls back to the initials when a photo still fails, including before hydration.
- **Uploads are normalized before they're stored** (`src/lib/image-normalize.ts`, called from `verifyAndNormalize` in finalize). A 12 MB phone photo used to be served as sent. Now: EXIF orientation applied, then all metadata (EXIF, GPS, XMP) dropped; photos and portraits at most 2400px on the long edge; 360° photos at most 4096 × 2048 and still 2:1; never enlarged; format kept. The object is rewritten under the same key with no Cache-Control (a long-cached non-CORS copy broke the 360° viewer). About 1.8 s for a 6000 × 4000 photo. `sharp` is now a runtime dependency.
- **Form polish.** Solid save bar, and `scroll-padding-bottom` on pages with one, so a focused field is never under it (an e2e test tabs through the form at 390px). `--field` is opaque and at least 3:1 against canvas and surface in both themes (a unit test reads globals.css); inputs and secondary buttons use it. Hints at text-sm, a real "Choose photos" button (`fileButton`), and the listing form capped at `max-w-3xl`.
- **Autofill** keeps the field's own background and the theme's text colour (tested with real Chrome autofill through the DevTools Autofill domain, in full Chromium). Scrollbars already follow `color-scheme`.
- **Wording:** the Settings alert-address hint, the 360° photo hint, and upload hints that mention resizing and location removal.
- **LocalStack:** the trial licence ends on 14 January 2027. Hobby (free) is non-commercial and lacks SES v2 (which the app uses) and persistence. Left as is; Moto is to be tested after group D (see [DEVELOPMENT.md](DEVELOPMENT.md)).

### Group C: listing form and type rules (done)
- **One table of fields per type** (`TYPE_FIELDS` in `src/lib/listing-schema.ts`). Plots have only a plot size; apartments and penthouses no plot; commercial no bedrooms ("Washrooms"). The form hides (but keeps) fields a type doesn't use and the schema clears them on save; cards, the detail page, the floor plan (homes only) and the Bedrooms filter all read the same table.
- **Status follows purpose** (`STATUSES_FOR`): a sale can be Sold, a rental Rented; the schema refuses the other, and switching purpose maps one to the other.
- **Size sort:** "Largest plot" (marla; no plot last, by covered area) and "Largest covered area" (sq ft; empty plots last, by plot size); a type filter offers only the one that fits; old `?sort=size` links mean covered area. Rent has its own monthly price steps.
- **Form:** "Required" and "Needed to publish" in words; rooms start blank; a back link; the first save goes to the photos; unsaved edits ask before leaving; "Make cover" and upload progress on photos; removing the 360° photo asks first.
- **Publish checklist** on drafts, live as you type; a missing agent is only advice. Drafts have an admin-only, noindex preview (`/admin/listings/{id}/preview`) rendering the shared `PropertyDetail`. A featured draft says it shows once live.
- **Map location:** one field for coordinates or a Google Maps link (`src/lib/map-location.ts`), with a click-and-drag pin on the free OpenFreeMap tiles; it still submits latitude and longitude. City is a dropdown that keeps any stored value.
- **Amenities** as checkboxes: common ones, the listing's own, all others in use, and custom ones; still a comma-separated field.
- **Old web addresses redirect** (migration `slug_redirects`, additive: a `SlugRedirect` table). Renaming a live listing stores the old slug against the listing; the proxy returns a 308 to its current address, so chains never form. Only while the listing is live: a draft's old addresses are 404s. A listing that takes an old slug wins. The dev database was backed up before the migration.

### Group D: features (done)
- **Enquiry CRM** (migration `enquiry_crm`, additive: optional `Enquiry.assignedAgentId` (FK to Agent, ON DELETE SET NULL) and `Enquiry.followUpAt`, indexed; no backfill). The panel has "Assigned to" (it suggests the listing's agent), "Follow up on" (a Pakistan date stored as 09:00 PKT that day, `src/lib/crm.ts`), and Call / WhatsApp / Email buttons. "Other enquiries from this person" matches the same email (any case) or the same last 10 phone digits; it only lists and links them, nothing is merged or deleted. The inbox shows the agent and due or overdue follow-ups on open leads; `?follow=due` lists them. The dev database was backed up before the migration.
- **Dashboard "Needs attention":** follow-ups due today or overdue (open leads only), new leads waiting more than a day, alert problems, live listings missing details, or a line saying nothing needs attention. Every latest enquiry shows its status. The Live listings and Drafts cards open filtered lists.
- **Listings search:** title, sector, city or web address, plus Live/Draft, status, type and sale/rent filters, all in the URL (`src/lib/admin-listings-query.ts`; empty fields are left out, and it works without JavaScript). Cover thumbnails; cards on a phone instead of a table.

### Next
- The PR from `phase-7/admin-review-integrated` (today's `main` plus the 30 commits), merged with "Rebase and merge".
- What phase 8 must set for the app, and the media CORS change for the 360° viewer: [HANDOFF-PHASE-8.md](HANDOFF-PHASE-8.md).
- Test Moto as a free replacement for LocalStack before the trial ends on 14 January 2027 (see [DEVELOPMENT.md](DEVELOPMENT.md)).

### Staging session of 2026-12-22 (closes phases 8 and 9)
- **Proven live:** "Staging up" from a snapshot, sign-in, photo upload, the 360° viewer, enquiry alert and auto-reply, bounce report, alarm email, and the dashboard.
- **Rollback:** a version that failed its health checks was rolled back by ECS on its own in about 8 minutes. All 264 visitor requests made meanwhile succeeded.
- **Guard:** it took staging down by itself after 4 hours, kept a final snapshot and left nothing running.
- **Not tested live:** the smoke-test gate stopping a version that is healthy but serves broken pages.

### Wrap-up of 2026-12-23
- **Listing titles** are no longer cut off at the top: the text reveal's mask now reaches past the line. `listing-title.spec.ts` guards it.
- **Issue #9 fixed for one app task.** Next stamps a cached page when it's written, not when its render began. A page being loaded during an admin's save could keep the old content, on every load, until the next edit or for up to an hour. Listing and advisor pages now render per request from the cached data (about 20 ms locally). `cache-freshness.spec.ts` saves while visitors load the pages. Several tasks still need one of the options under "Carried into phase 8".

**For later, not blocking:**
- **Email from a Gmail address:** the site sends as a Gmail address through SES, so messages can't pass Gmail's own sender checks and may land in spam. The fix is a custom domain with SPF, DKIM and DMARC.
- **Before any prod:** a form left open during a blue/green switch can fail when it's sent.

### Phase 11, the README (2026-12-25)
- The [README](../README.md) is for visitors to the repository. The reference for tests, Docker, the database and admin accounts moved to [DEVELOPMENT.md](DEVELOPMENT.md).
- **Local setup was tested from a fresh clone.** That showed `db:up` returning before Postgres was ready, so the next command failed. It now waits.

## Next up
Nothing is required. The items above under "For later, not blocking" are open, the LocalStack trial ends on 14 January 2027, and phase 10 stays optional. Bring staging up again only when something needs it ([RUNBOOK.md](RUNBOOK.md)).

## Plan for phases 7 and 8 on AWS (done)

### Account and regions (checked 2026-12-17)
- **Account:** Minimum Delightful Product (its ID is the `account_id` default in each stack's `variables.tf`), a member of AWS Organization `o-cvqkyfbmxi`. Its service control policy `p-fai3d5au` denies S3, EC2/VPC, ECR, ECS, RDS, SES, SNS, Secrets Manager, CloudTrail and GuardDuty in `ap-south-1`, `us-east-1`, `us-west-2`, `eu-west-1` and `me-central-1`.
- **`ap-southeast-2` (Sydney) allows all of them.** Confirmed with:
    - a real `create-vpc --dry-run`;
    - read-only calls to every service;
    - the IAM simulator, including the organization's decision, for the create actions: S3 buckets and policies, ECR, ECS, RDS, SES, SNS, Secrets Manager, CloudTrail, GuardDuty, ALB and target groups, NAT and Elastic IPs, VPC endpoints, KMS, CloudWatch logs, alarms and dashboards, X-Ray, Application Auto Scaling, EventBridge, SSM, CodeDeploy and `iam:PassRole`.
- **Everything regional lives in `ap-southeast-2`.** It's the app's default (`DEFAULT_AWS_REGION`); `me-central-1` isn't enabled for the account.
- **Global pieces in `us-east-1`:** CloudFront, WAF for CloudFront, and ACM certificates for CloudFront, all allowed there. Budgets and Cost Explorer are global.
- **Never edit SCPs from this repo.** If a later probe shows a deny, stop and report the policy.
- **What's already in Sydney:** only the default VPC (`172.31.0.0/16`) and two EC2 instances (not this project's; Terraform never touches them).
- **SES in Sydney is in the sandbox:** sending is enabled, at most 200 a day, and only to verified addresses.

### Phase 7: Terraform bootstrap (`infra/bootstrap/`)
The always-on, nearly free layer the rest builds on: state, keyless CI access, and cost alarms.
- **Tooling:** Terraform `~> 1.17` (1.17.3 locally), AWS provider `~> 6.75` with a `us_east_1` alias. `default_tags`: `Project = aurelia`, `ManagedBy = terraform`, `Stack = bootstrap`. The lock file is committed.
- **State bucket** `aurelia-tfstate-<account ID>-ap-southeast-2`:
    - versioning;
    - SSE-KMS with a customer-managed key (rotation on, about $1 a month) and a bucket key, since state will hold database credentials;
    - block public access, ownership enforced, and a bucket policy that denies non-TLS requests;
    - noncurrent versions expire after 90 days;
    - `prevent_destroy`.
- **Locking:** S3-native (`use_lockfile = true`), so no DynamoDB table.
- **Bootstrapping itself:** applied once with local state, then `terraform init -migrate-state` moves its state into the bucket (`bootstrap/terraform.tfstate`). Phase 8 uses `staging/persistent/…` and `staging/ephemeral/…` keys.
- **GitHub OIDC:** the provider `token.actions.githubusercontent.com` (none exists yet). Two roles, each trusted only for `repo:MuhammadUzaif30/aurelia-estates:…` with audience `sts.amazonaws.com` and 1-hour sessions:
    - `aurelia-gha-plan`, for pull requests: `ReadOnlyAccess`, plus reading state and writing the lock file. A plan can never write anything else.
    - `aurelia-gha-apply`, only for `ref:refs/heads/main` and the GitHub environments `staging` / `prod`. In phase 7 it gets state access only; phase 8 adds permissions module by module.
    - A permissions boundary on the apply role (and on every role it creates) caps what CI can ever grant.
    - No long-lived access keys anywhere.
- **Cost alarms:**
    - **Budget `aurelia-monthly`:** $50 a month, with email alerts at $10, $25 and $50 actual and $50 forecast.
    - **Cost anomaly detection:** a per-service monitor, with a daily email when the impact is over $5.
    - The alert address comes from `TF_VAR_alert_email` and is never committed (public repo).
    - The account's existing `My Monthly Cost Budget` ($20) is left alone.
- **Outputs → GitHub repository variables:** `AWS_REGION=ap-southeast-2`, `AWS_PLAN_ROLE_ARN`, `AWS_APPLY_ROLE_ARN`, `TF_STATE_BUCKET`. None are secrets.
- **CI (`.github/workflows/terraform.yml`):**
    - **On PRs touching `infra/**`:** `fmt -check`, `validate`, tflint (v0.66.0, AWS ruleset) and checkov (3.4.15), all pinned. checkov findings fail the job; accepted skips are written inline with a reason.
    - **Once the plan role exists:** a `plan` job posts the plan on the PR, and a manually triggered "whoami" job proves OIDC (`aws sts get-caller-identity` from CI).
    - Bootstrap itself is applied by the owner, locally, since it creates the roles CI uses.
- **Cost:** about $1–2 a month.
- **Verification:**
    - a re-plan shows no changes;
    - versioning, KMS encryption and public-access blocks are on, and a non-TLS request is refused;
    - a second concurrent plan waits on the lock;
    - the whoami job assumes the plan role, and a PR cannot assume the apply role (AccessDenied expected);
    - a test budget alert email arrives (threshold lowered briefly, then restored).

### Phase 8: the application stack (`infra/modules/*`, `infra/envs/staging/`)
Staging first; prod is the same modules with bigger sizes (phase 9 adds blue/green).
- **Persistent vs ephemeral.** To keep costs down, the environment is split into two state files:
    - `persistent` (stays up, cents a month): ECR, media bucket, secrets, the SES identity and, if there's a domain, the Route 53 zone;
    - `ephemeral` (created for work or demos, destroyed after): VPC, NAT, ALB, ECS, RDS, CloudFront, WAF and alarms.
    
    `infra-up` / `infra-down` (phase 9) apply or destroy only `ephemeral`.
- **Delivery in five PRs,** each with a plan on the PR:
    - **8a: network and persistent resources**
        - **VPC** `10.20.0.0/16` over 2 AZs, with public subnets (ALB, NAT), private app subnets and private database subnets.
        - **One NAT gateway** (cost over availability) and a free S3 gateway endpoint. No interface endpoints: each costs about $10 a month per AZ.
        - **ECR:** `aurelia-app` and `aurelia-tools`, with immutable tags, scan on push, and a lifecycle that keeps the last 20 images.
        - **Media bucket:** private, encrypted with S3's own keys (SSE-S3: the photos are public through the CDN, so KMS would add cost for nothing), CORS limited to the site origin for presigned POSTs. Objects tagged `upload=pending` expire after 1 day.
    - **8b: RDS.** PostgreSQL 16 on `db.t4g.micro`, 20 GB gp3, KMS-encrypted, in private subnets only, reachable only from the app's security group.
        - 7-day backups; Multi-AZ as a toggle (off in staging).
        - A final snapshot on destroy, and `infra-up` can restore from the latest one.
        - Deletion protection in prod.
    - **8c: ECS Fargate and the ALB**
        - **From the admin review:** the app needs `APP_ENV=staging` (staging then starts on http without an SES sender and logs a warning; production requires https and a verified `SES_FROM`), and the 360° viewer needs a media CORS `GET`. See [HANDOFF-PHASE-8.md](HANDOFF-PHASE-8.md).
        - **App service:** runs the `runner` image with 0.5 vCPU and 1 GB, a read-only root filesystem, and Fargate ephemeral volumes mounted at `.next/cache`, `.next/server/route-cache` and `/tmp` (Fargate has no tmpfs).
        - **Secrets:** `SESSION_SECRET`, `IP_HASH_SALT` and `DATABASE_URL` come from Secrets Manager, generated by Terraform and kept in the encrypted state; rotation comes later. `TRUST_PROXY_HOPS=1`.
        - **Task role:** least privilege, with only the media-bucket actions listed below and `ses:SendEmail`.
        - **One-off tasks** from the `tools` image: `prisma migrate deploy` before each deploy, and `tsx scripts/admin-bootstrap.ts` once (credentials from Secrets Manager, never `db:seed`). A daily EventBridge-scheduled `media:reconcile --apply`.
        - **ALB:** accepts traffic only from CloudFront (the AWS-managed origin-facing prefix list, plus a secret header checked by a listener rule). `/api/health/db` gets a fixed 404 at the listener.
        - **Health checks:** the target group checks `/api/health`.
        - **Built (phase 8 PR 3, in three PRs),** with these changes from the plan above:
            - Database credentials come as `DB_*` settings, and TLS is verified for both drivers against the RDS CA bundle built into the images.
            - The app and the migrator have their own database users, created by a `db-setup` task; the RDS master is used only there.
            - The secrets live in the persistent stack, generated write-only.
            - The load balancer is HTTP-only and open to one address (`TF_VAR_allowed_ingress_cidr`) until CloudFront and HTTPS arrive in 8d.
            - Each task family has its own execution role, readable only for its own secrets.
            - Fargate's writable paths are image `VOLUME`s, so they start owned by uid 1000.
            - `ses:SendEmail` and the scheduled `media:reconcile` wait for 8d.
            - Destroys go through `infra/scripts/staging-down.sh`, which names each final snapshot by the time of that destroy.
    - **8d: CloudFront and WAF (`us-east-1`)**
        - **Site distribution:** origin is the ALB. `/_next/static/*` is cached for a year; everything else is uncached, so pages stay dynamic.
        - **Separate media distribution:** origin is the media bucket through Origin Access Control. `S3_PUBLIC_URL` is its `*.cloudfront.net` URL, which already matches `images.remotePatterns` and the runtime CSP. It has to be separate because media keys like `agents/…` would clash with site routes on one distribution.
        - **WAF:** AWS managed rules (common, known bad inputs, IP reputation), a per-IP rate limit, a tighter limit on POSTs (sign-in, enquiries), and a block on `/api/health/db`.
        - **No domain (owner, 2026-12-18):** both distributions use their `*.cloudfront.net` address and CloudFront's own certificate. A custom domain (ACM in `us-east-1`, Route 53 alias) is an optional variable, off by default. Staging's site stays limited to the owner's address, through WAF.
        - **Built so far (PR 4a, persistent stack):** the media distribution (Origin Access Control; finalized objects only; `Origin` in the cache key for the 360° viewer; 7-day edge caching), `S3_PUBLIC_URL` in SSM, and the SES sender identity from sensitive `TF_VAR`s. The bucket's CORS rule moves to the ephemeral stack.
        - **PR 4a applied (2026-12-18):** the media distribution is deployed and the SES sender identity is verified.
        - **PR 4b (ephemeral stack):** the site distribution with a CloudFront VPC origin to an internal load balancer (its security group admits only CloudFront's origin-facing prefix list), the WAF (IP reputation, common and known-bad-inputs rules, the `/api/health/db` block, rate limits, then only the owner's address), the session's media CORS (`GET`, `HEAD`, `POST`), https `SITE_URL`, `S3_PUBLIC_URL`, `TRUST_PROXY_HOPS=2`, and `SES_FROM`/`ENQUIRY_NOTIFY_EMAIL` as task secrets from SSM. `ses:SendEmail` is limited to the sender address (`ses:FromAddress`, PR #39): the first version used a tag condition, which SES doesn't support for sending, so every email was refused.
        - **Verified in session 2 (2026-12-17):** admin sign-in over HTTPS, photo and 360° uploads served through the media distribution, publishing, an enquiry's alert (and its retry) and automatic reply, and the WAF refusing other addresses. Not tested: the per-address rate limits.
        - **Sessions** follow [RUNBOOK.md](RUNBOOK.md); "up" restores the newest final snapshot.
    - **8e: observability and the security baseline.** What was decided, built and skipped is in [PLAN-8E.md](PLAN-8E.md), which replaces the outline below.
        - **Logs:** JSON logs in CloudWatch, kept 14 days.
        - **Dashboard:** requests, p95 latency, 5xx, CPU and memory, database connections.
        - **Alarms:** ALB 5xx, unhealthy targets, latency, ECS CPU and memory, RDS CPU, storage and connections. They notify through SNS by email.
        - **ALB access logs** go to S3.
        - **Security baseline:** a CloudTrail trail and GuardDuty in Sydney.
        - **Tracing:** X-Ray through an ADOT sidecar, once the app has OpenTelemetry instrumentation; that's a code change, tracked here.
- **Media permissions for the task role** (all on the media bucket): `s3:PutObject` and `s3:PutObjectTagging` (needed to sign the POST policy), `s3:GetObject`, `s3:DeleteObject`, `s3:DeleteObjectTagging`, and `s3:ListBucket` for reconcile.
- **Task count:** 1 in staging. 2 in prod for demos only, with a short `cacheLife`, so the tasks' separate in-memory caches converge within minutes (issue #9).
- **Cost:** about $120–150 a month if left running 24/7 (rough Sydney prices; Infracost on each PR gives real numbers): NAT about $45 plus data, ALB about $20, Fargate (one task) about $20, RDS about $20, WAF about $10, plus small items. Run only for work and demos, with `infra-down` afterwards; the persistent layer stays at a few dollars.
- **Verification:**
    - staging loads over HTTPS through CloudFront and WAF;
    - the ALB refuses direct requests;
    - `/api/health/db` is blocked from the internet;
    - uploads go through presigned POSTs and display through the media CDN;
    - an enquiry email arrives;
    - migrations run as a one-off task;
    - alarms fire on a forced 5xx;
    - destroy and re-create works, and a re-plan shows no drift.

### Owner decisions (2026-12-17)
1. **Alert email:** decided. It's kept out of the repo (public) and passed as `TF_VAR_alert_email` from a git-ignored `terraform.tfvars`.
2. **Domain:** none (decided 2026-12-18). Phase 8 PR 4 uses the `*.cloudfront.net` addresses, and SES stays in the sandbox with verified email addresses. A custom domain stays an optional variable, off by default.
3. **App tasks:** 1 in staging. 2 in prod, only for demos, with a short `cacheLife` on public data. The shared-cache alternative (a `cacheHandlers` backend on ElastiCache) is documented in [DEVELOPMENT.md](DEVELOPMENT.md), not built.
4. **CPU architecture:** x86/amd64 Fargate tasks; the existing single-arch image works as is.
5. **The existing `My Monthly Cost Budget` ($20) stays.** Terraform doesn't manage it.
6. **The two existing EC2 instances in Sydney are off limits.** No module may import, modify or destroy them, and the default VPC is left as is.

## Later phases
- **8. Terraform modules:** planned in detail under "Plan for phases 7 and 8 on AWS" above.
- **9. GitHub Actions:**
  - CI: lint, types, tests, checkov, tflint, Trivy (done in phases 6 to 8);
  - `staging-up`, `staging-down` and the hourly `staging-guard`, using the `aurelia-gha-staging` role and a plan check;
  - `deploy-staging`: blue/green with ECS itself rather than CodeDeploy, as AWS recommends;
  - prod: described in [PROD.md](PROD.md), not built (no domain, and about $150 to $250 a month);
  - `aurelia-gha-apply` only pushes images, from `main`; it lost its access to the Terraform state once the staging role had done a full up and down.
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
- **Workflow:** one branch per change, a PR into `main`, squash-merged. CI (lint, types, unit tests, build, Docker, core e2e) runs on every PR; the full e2e suite runs on main and nightly. Run `npm run test:e2e` (full) locally before opening one.
- **Admin:** http://localhost:3000/admin, signing in as `admin@aurelia.local` / `change-me-locally` (seeded). `.env` needs only `DATABASE_URL` locally; copy `.env.example`. For production admins and rotation, see "Admin access" in [DEVELOPMENT.md](DEVELOPMENT.md).
```bash
npm install                      # also generates the Prisma client and copies the MapLibre worker
npm run db:up                    # Postgres in Docker; waits until it's ready
npm run db:migrate && npm run db:seed
npm run dev                      # http://localhost:3000
npx tsc --noEmit && npm run lint && npm test # before every commit
npm run aws:up                   # LocalStack S3 + SES (needs LOCALSTACK_AUTH_TOKEN in .env)
npm run test:e2e                 # Playwright, full suite on :3100 (own aurelia_e2e database, reseeded each run; needs LocalStack)
npm run test:e2e:core            # Playwright without @aws tests (no LocalStack), as on PRs
npm run media:reconcile          # list orphaned media (add -- --apply to delete)
npm run admin:bootstrap          # create the admin from SEED_ADMIN_* without touching content (-- --reset for a lost password)
```
- **Next 16 + `cacheComponents`:** database reads need `"use cache"` or a Suspense boundary.
- **Prisma:** the CLI is pinned to 7.x; the client is imported from `@/generated/prisma/client`.
- **Hero images:** after changing the source renders, rebuild them with `node scripts/build-hero-assets.mjs`.
- **Screenshots:** use Playwright (`@playwright/test` is installed); test at 390, 820, 1024 and 1440px widths, in both themes.
- **Route types:** after adding routes, run `npx next typegen` before `tsc` (CI does this).
- **e2e gotcha:** cacheComponents keeps earlier pages mounted but hidden (`<Activity>`), so text assertions should filter `{ visible: true }`. Detail pages return real 404 statuses (Proxy checks the slug first), and `expectNotFound` asserts the status and the rendered page.
- **Docker:** `npm run stack:up` runs the production image locally; `scripts/docker-smoke.sh` checks an image against a fresh empty database.
- **Shell:** never run `pkill -f` / `pgrep -f` with a pattern that also appears in the same command; find the PID first, then kill it.
