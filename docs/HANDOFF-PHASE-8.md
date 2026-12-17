# Handoff to the phase 8 session: the admin review

For the Claude session working on phase 8 (AWS). Another session reworked the admin panel while you did phases 7 and 8. This page says what that work changed and what phase 8 must do so the app runs on staging. The full record is in [ADMIN-REVIEW.md](ADMIN-REVIEW.md).

## Where the code is

- **Branch `phase-7/admin-review-integrated`.** It is today's `main` (up to #31, `3f06c24`) plus 30 admin-review commits, a fix that lets staging start before HTTPS and email exist, and the docs. It's pushed only when the owner says so; check `git branch -r`.
- **Merging:** through a PR, with **Rebase and merge** (the owner's choice: the 30 commits keep their dates).
- **`phase-7/admin-review`** is the original backup. Don't use it.
- **Order with your PR #32:** a trial merge of this branch and #32 has no conflicts, so they can merge in either order.
  - Add `APP_ENV = "staging"` to #32 now (section 1). Today's `main` ignores the setting, so it is safe before this branch merges, and needed after.
  - Whichever PR merges second is rebased onto `main` first.
  - Before the first staging session after this merges, rebuild the images from `main`.
- **Two files were changed by both sessions:** `src/lib/env-schema.ts` and `docs/ROADMAP.md`. Both were merged keeping all of your changes: `DEFAULT_AWS_REGION`, the region check, `resolveDatabaseUrl` and the `DB_*` settings, and your phase 7/8 sections.
- **Don't** rewrite, force-push or change the admin-review branches or admin code without asking the owner.

## What the admin review did, briefly

- **Group A, trust and data:**
  - e2e uses its own database, `aurelia_e2e`.
  - Every date is shown in Pakistan time.
  - The inbox lists newest first.
  - A live listing can't lose what publishing needs.
  - Failed and stuck enquiry alerts are flagged and retried without double sends.
  - **`APP_ENV` and strict delivery checks at startup.** This is the part that affects you most.
- **Group B, visual:**
  - Agent photos are fixed.
  - **Uploads are resized and stripped of EXIF and GPS before they're stored** (`sharp`).
  - Form contrast, autofill colours and wording.
- **Group C, the listing form:**
  - Fields follow the property type.
  - Status follows purpose: a sale is Sold, a rental Rented.
  - New size sorts and rent price steps.
  - A publish checklist and draft preview.
  - One map-location field, and amenity checkboxes.
  - **Old web addresses of live listings redirect (308).**
- **Group D, features:**
  - An enquiry CRM: assignment, follow-ups and repeat contacts.
  - A dashboard "Needs attention" section.
  - Listings search and filters.

## What phase 8 must provide

### 1. App settings in the task definition (PR #32 needs one line)
`src/instrumentation.ts` calls `parseEnv` in `src/lib/env-schema.ts` at startup and **exits** if the settings are wrong. On ECS the task would restart over and over and fail its health checks.

**The one change #32 needs:** add `APP_ENV = "staging"` to the app's environment in `infra/modules/ecs-app/ecs.tf`. Without it the app counts as production: its `SITE_URL = "http://<alb>"` and the missing `SES_FROM` would stop it once this branch is merged.

What each setting does on staging and production:

| Setting | Staging (`APP_ENV=staging`) | Production (`APP_ENV=production` or unset) |
|---|---|---|
| `APP_ENV` | `staging`. **Never `local` on AWS**; it is refused without `AWS_ENDPOINT_URL`. | `production`, or unset (fails closed). |
| `AWS_ENDPOINT_URL` | **Not set** (LocalStack only). | Not set. |
| `SITE_URL` | Required, not localhost or a placeholder host. **http is allowed**; it logs a `startup.delivery_not_ready` warning. #32's `http://<alb dns>` is fine. | Must be the public **https** origin, or the app exits. |
| `SES_FROM` | Optional for now. Missing or a placeholder logs a warning, and enquiry alerts fail; the inbox and dashboard flag them. | Required: a verified SES identity, or the app exits. |
| `ENQUIRY_NOTIFY_EMAIL` | Optional. A placeholder logs a warning. | Optional. If set, it must be real, or the app exits. |
| `SESSION_SECRET`, `IP_HASH_SALT`, `DB_*`, `TRUST_PROXY_HOPS=1` | As #32 already has them. | Same. |

In 8d (CloudFront, HTTPS, the SES identity), set `SITE_URL` to the https URL and `SES_FROM` to the verified sender; the warnings then stop. Production must have both from the start.

`tests/unit/env.test.ts`, under "a staging task on AWS", checks exactly these cases: DB_* settings with no DATABASE_URL, #32's http load-balancer address on staging, and the same values refused on production.

### 2. Media: CORS must allow `GET` for the 360° viewer (required for tours)
The 360° viewer (`src/components/property/tour-scene.tsx`, three.js `useTexture`) loads the panorama from the media address as a cross-origin WebGL texture. It needs a CORS `GET`.
- **Media bucket:** `infra/modules/media-bucket/main.tf` currently allows only `POST`. It should allow `GET`, `HEAD` and `POST` for the site origins, the same as the local setup in `docker/localstack/init-aws.sh`.
- **Media CloudFront distribution (8d):** must send CORS headers per origin. For example, the managed origin request policy `CORS-S3Origin` and a cache policy that varies on `Origin`, or a response-headers policy for the site origin.
- **Cache-Control:** the app writes processed objects back **without** `Cache-Control`. A long-cached copy without CORS headers once broke the viewer, so set caching in CloudFront, not on the object.

### 3. The task role and the image
- **Upload processing:** when an upload finishes, the app reads the object and writes it back under the same key (`readObject`/`replaceObject` in `src/lib/s3.ts`). It needs `s3:GetObject` and `s3:PutObject` on the media bucket; both are already in the 8c list.
- **`sharp` is a runtime dependency now.**
  - It's verified in the x86 production image (`npm run stack:up`), which matches the x86 Fargate decision.
  - It works in memory, so the read-only root filesystem is fine.
  - Processing a 6000×4000 photo takes about 1.8 s locally. Memory use under the 1 GB task limit hasn't been measured on Fargate yet; please watch it.
- **Next.js:** the ECR images must be rebuilt from `main` after this merges.

### 4. Database migrations (two new, both additive)
- **`20261217005727_slug_redirects`:** a new `SlugRedirect` table (`fromSlug` primary key, `propertyId` with a foreign key, ON DELETE CASCADE, `createdAt`).
- **`20261217014438_enquiry_crm`:** optional `Enquiry.assignedAgentId` (foreign key to Agent, ON DELETE SET NULL) and `Enquiry.followUpAt`, with an index.

Both run through the planned one-off `prisma migrate deploy` task. Neither changes existing rows.

### 5. Email (needed for "an enquiry email arrives" in your 8 verification)
- Real SES has **never** been used. Locally all mail goes to LocalStack.
- The staging test needs the `SES_FROM` identity and the receiving address verified in SES (sandbox).
- The app marks an alert "Emailed" when SES accepts it. Bounces aren't tracked: an **SES to SNS bounce/complaint topic belongs in 8e**.
- The dashboard warns when the alert address is missing or a placeholder.

### 6. Things that need no infra change, but are good to know
- **Old listing addresses** redirect in the proxy (`src/proxy.ts`, `src/lib/slug-lookup.ts`) using database lookups and the existing in-memory presence cache. The note about several tasks' caches applies, as before.
- **CI:**
  - e2e uses a separate database. `tests/e2e/prepare-db.ts` creates, migrates and seeds `aurelia_e2e`, and the `e2e-setup` action no longer seeds.
  - The Docker smoke script and compose set `APP_ENV=local`.
  - Keep these if you edit the workflows.
- **LocalStack:** the trial licence ends on **14 January 2027**, and the free plan lacks SES v2. After that, `e2e-full` (it uses `LOCALSTACK_AUTH_TOKEN`) and local email tests stop working unless Moto (planned) or a paid plan replaces it.
- **Admin login:** the local one is `admin@aurelia.local` / `change-me-locally` (local seed only). Staging uses your `admin-bootstrap` script, as planned.

## Please confirm back to the owner
1. That #32 sets `APP_ENV = "staging"` for the app, and what 8d will set for `SITE_URL` and `SES_FROM`.
2. Whether you'll change the media CORS rule and the media distribution as in section 2, and in which PR.
3. Any conflict between this and your current phase 8 branch.
