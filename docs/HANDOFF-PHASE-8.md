# Handoff to the phase 8 session: the admin review

For the Claude session working on phase 8 (AWS). Another session reworked the admin panel while you did phases 7 and 8. This page says what that work changed and what phase 8 must do so the app runs on staging. The full record is in [ADMIN-REVIEW.md](ADMIN-REVIEW.md).

## Where the code is

- **Branch `phase-7/admin-review-integrated`.** It is today's `main` (up to #31, `3f06c24`) plus 30 admin-review commits and the docs. It's pushed only when the owner says so; check `git branch -r`.
- **Merging:** through a PR, with **Rebase and merge** (the owner's choice: the 30 commits keep their dates).
- **`phase-7/admin-review`** is the original backup. Don't use it.
- **After the PR merges:**
  - rebase your phase 8 branch onto `main`;
  - write 8c's task definition against the merged code.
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

### 1. App settings in the 8c task definition (required, or the app won't start)
`src/instrumentation.ts` calls `parseEnv` in `src/lib/env-schema.ts` at startup and **exits** if the settings are wrong. On ECS the task would restart over and over and fail its health checks.

| Setting | Staging value |
|---|---|
| `APP_ENV` | `staging`. Unset means production, with the same checks. **Never `local` on AWS**; it is refused without `AWS_ENDPOINT_URL`. |
| `AWS_ENDPOINT_URL` | **Not set.** It's only for LocalStack. |
| `SITE_URL` | The public **https** origin, for example `https://dxxxx.cloudfront.net` (no domain yet). Localhost, http and placeholder hosts are refused. |
| `SES_FROM` | An address SES can send from. Without a domain that means a **verified email identity** (SES in Sydney is in the sandbox). Placeholder domains (`.example`, `.local`, `.test`, …) are refused. |
| `ENQUIRY_NOTIFY_EMAIL` | Optional. If set, it must be a real, verified address; otherwise the Settings page's site email is used. In the sandbox it must be verified too. |
| `SESSION_SECRET`, `IP_HASH_SALT`, `DB_*` | As you already planned (Secrets Manager); unchanged. |
| `TRUST_PROXY_HOPS` | `1`, as planned. |

`tests/unit/env.test.ts`, under "a staging task on AWS", checks exactly this setup: DB_* settings with no DATABASE_URL, `APP_ENV=staging`, and the CloudFront URL.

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
1. What 8c will set for `APP_ENV`, `SITE_URL`, `SES_FROM` and `ENQUIRY_NOTIFY_EMAIL`.
2. Whether you'll change the media CORS rule and the media distribution as in section 2, and in which PR.
3. Any conflict between this and your current phase 8 branch.
