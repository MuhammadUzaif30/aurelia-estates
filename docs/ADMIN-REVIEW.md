# Admin review: what was done

An outside review of the admin panel, made from screenshots, was checked against the code, the data and the running app (phase 1), then fixed in four groups (phase 2). Each group was checked by the owner before the next started.

- **Branch:** `phase-7/admin-review-integrated`: today's `main` (phases 7 and 8 so far, PRs #22 to #31) plus the 30 admin-review commits, one per item. The commit IDs below are on this branch.
- **Original branch:** `phase-7/admin-review`, kept unchanged as a backup.
- **Merging:** through a pull request with **Rebase and merge**, so the 30 commits keep their dates on `main`.
- **For the phase 8 session:** [HANDOFF-PHASE-8.md](HANDOFF-PHASE-8.md).
- **Short version** for the project plan: [ROADMAP.md](ROADMAP.md), "Admin review".

## Owner's rules for this work

- Draft saving stays flexible: no new requirements for drafts.
- Placeholder email addresses never block local development. Strict checks run on real deployments only.
- Retrying an alert never sends it twice.
- Live listings with missing details are reported, never changed.
- A missing agent only warns. It never blocks publishing.
- Amenities: every existing value is kept, and custom ones are allowed.
- Maps are free: OpenFreeMap tiles, no API key.
- A changed web address of a live listing redirects. It redirects only to live listings; a draft's old addresses are 404s.
- Migrations only add optional fields or tables. The database is backed up before each one.
- Repeat enquiries are never merged or deleted.
- Every fix ships with tests.

## Group A: trust and data

| Commit | Change |
|---|---|
| `463f41f` | e2e tests use their own database, `aurelia_e2e`. The dev database had collected 116 test enquiries; they were removed with your approval. |
| `db878b5` | Every date is shown in Pakistan time. The dashboard had printed UTC. |
| `dc78c73` | The inbox lists newest first in every tab, as the dashboard does. |
| `778eb75` | A live listing can't be saved without what publishing needs (price, address, location, photo). Drafts are unaffected. The dashboard lists live listings that are already missing details, read only. |
| `cb5c73d` | Failed and stuck team alerts are flagged and filterable (`?alert=problem`). A retry first claims the row, so two retries send once. Resending a stuck alert asks for confirmation first. |
| `0e70ab3`, `0dcd52e` | `APP_ENV` setting: real deployments refuse placeholder emails and hosts. `APP_ENV=local` requires a local S3 endpoint, so it can't switch the checks off on AWS. |

## Group B: visual

| Commit | Change |
|---|---|
| `b94a83a` | Agent photos no longer show as empty circles. Cause: 2000px source images timed out in the image optimizer (504). Portraits now use 600px face crops, and a failed photo falls back to the initials. |
| `e8614db` | Uploads are normalized before they're stored. Rotation is fixed, EXIF and GPS are removed, photos are at most 2400px, 360° photos at most 4096×2048 (still 2:1), and nothing is enlarged. |
| `af4921e` | Form fields and buttons reach 3:1 contrast; the save bar is solid and never hides a focused field; the form has a sensible width. |
| `4844285` | Browser autofill keeps the theme's colours. |
| `4f7c337` | Clearer wording on Settings and in the photo and 360° hints. |
| `50ef105` | The listings table no longer widens the page on a phone. |

Local S3 and email need no licence since 25 December 2026 (see [DEVELOPMENT.md](DEVELOPMENT.md#local-s3-and-email)).

## Group C: listing form and type rules

| Commit | Change |
|---|---|
| `4789015` | One table (`TYPE_FIELDS`) sets which details each property type has. A plot has no rooms or floor plan; commercial has washrooms, not bedrooms. Used by the form, cards, the detail page and search. |
| `ad2d372` | Status follows purpose: a sale can be Sold, a rental Rented. |
| `5304681` | Size sort is "Largest plot" or "Largest covered area". Rent has its own monthly price steps. |
| `04db8a1` | Fields are marked "Required" or "Needed to publish" in words. Room counts start blank. |
| `51e3ba1` | The first save goes straight to the photos. Unsaved edits ask before leaving. Any photo can be made the cover. Uploads show progress. Removing the 360° photo asks first. |
| `176fd1a` | A "Before publishing" checklist on drafts, updated as you type; a missing agent is only advice. Admin-only, noindex draft preview. A featured draft says it shows once live. |
| `f48b003` | One "Map location" field takes coordinates or a Google Maps link, with a draggable pin on free OpenFreeMap tiles. City is a dropdown. |
| `f89a84b` | Amenities are checkboxes: common ones, the listing's own, everything else already in use, and custom ones. |
| `7a6b670` | **Migration 1.** A live listing's old web address redirects (308) to its current one. It redirects only while the listing is live; otherwise the old address is a 404. A listing that takes an old address gets it. |
| `8026f6e`, `661bfd6` | "Make cover" button name fixed for screen readers. The price stays on one line. |

## Group D: features

| Commit | Change |
|---|---|
| `a364524` | **Migration 2.** Enquiry CRM: "Assigned to", "Follow up on" (a Pakistan date), and Call / WhatsApp / Email buttons. "Other enquiries from this person" matches the same email or phone number; it only lists and links them, never merges or deletes. The inbox shows due follow-ups, and `?follow=due` filters to them. |
| `7211a97` | Dashboard "Needs attention": follow-ups due or overdue, new leads waiting more than a day, alert problems, live listings missing details. Every recent enquiry shows its status. |
| `1ddd2e6` | Listings search (title, sector, city, web address) with Live/Draft, status, type and sale/rent filters, all kept in the URL. Cover thumbnails. Cards on a phone. |
| `dbbe54f`, `c8821fb` | The accessibility scans cover the new screens. Test fixes for the new contact buttons and for isolated CRM test data. |

## Database migrations

Both migrations are additive. No existing column or row was changed.

**1. `20261217005727_slug_redirects`**
```sql
CREATE TABLE "SlugRedirect" (
    "fromSlug" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SlugRedirect_pkey" PRIMARY KEY ("fromSlug")
);
CREATE INDEX "SlugRedirect_propertyId_idx" ON "SlugRedirect"("propertyId");
ALTER TABLE "SlugRedirect" ADD CONSTRAINT "SlugRedirect_propertyId_fkey"
  FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

**2. `20261217014438_enquiry_crm`**
```sql
ALTER TABLE "Enquiry" ADD COLUMN "assignedAgentId" TEXT,
ADD COLUMN "followUpAt" TIMESTAMP(3);
CREATE INDEX "Enquiry_followUpAt_idx" ON "Enquiry"("followUpAt");
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_assignedAgentId_fkey" FOREIGN KEY ("assignedAgentId")
  REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
```

Row counts were the same before and after each migration: 11 listings, 32 photos, 0 enquiries, 3 agents.

## Dev database changes and backups

Backups are in `/home/masab/aurelia-backups/`, outside the repository:

| File | Taken before |
|---|---|
| `aurelia-dev-20261216T195853Z.dump` | any work (with `.counts.txt`) |
| `aurelia-dev-20261216T211446Z-before-photo-urls.dump` | updating the 3 seeded agent photo URLs |
| `aurelia-dev-20261217T005911Z-before-slug-redirects.dump` | migration 1 |
| `aurelia-dev-20261217T014429Z-before-enquiry-crm.dump` | migration 2 |

To restore one:
```sh
docker exec -i aurelia-db-1 pg_restore -U aurelia -d aurelia --clean < /home/masab/aurelia-backups/<file>
```

Data changes, each approved first:
- The 116 test enquiries and a leftover e2e listing were deleted (group A).
- The 3 seeded agent photo URLs were updated (group B).
- The "test" listing was unpublished.

For the group D screenshots, three temporary enquiries were added, then exactly those three were deleted. The enquiry count is back to 0.

## Verification

- **Each item:** `npx tsc --noEmit`, `npm run lint`, `npm test`, plus the item's own e2e tests. There are 204 unit tests at the end.
- **Each group:** the full e2e suite with `--workers=2`, with every failure rerun to separate real problems from load.
  - **Group C:** 81 passed and 4 failed. Two failures were real (the "Make cover" button name) and were fixed; two were load.
  - **Group D:** 75 passed and 8 failed. Two failures were real, both in the tests (the old email-link name, and a phone number shared with other tests), and were fixed. Six were load (load average about 10 on 6 cores) and passed on rerun.
- **stack:up:** the production image built and all containers were healthy after groups B, C and D.
- **Screenshots:** 390, 820 and 1440px in Limestone and Noir. They're in the session scratchpad (`shots/groupB`, `groupC`, `groupD`), which may be cleared.

## Not yet verified

- The whole e2e suite hasn't passed in one run since the last fixes. Each failed test passed when rerun.
- Real AWS (SES and S3) is untested; only local stand-ins were used.
- The CRM was tested with made-up enquiries, not real ones.
- Matching repeat contacts by phone scans the whole enquiry table. That's fine at today's size but hasn't been load-tested.
- The listings filter form is meant to work without JavaScript, but that hasn't been tested in a browser.
- Only a sample of the screenshots was inspected.
- Listing thumbnails have no fallback for a missing photo. The local S3 loses stored photos on restart, so test drafts show a broken-image icon.
- The branch isn't pushed yet, and CI hasn't run on it.

## Next steps

1. Push `phase-7/admin-review-integrated`, open its PR, and merge it with "Rebase and merge" once CI passes.
2. Replace the local S3 and email tool before its licence ends (done on 25 December 2026).
3. Phases 7 and 8: Terraform and AWS (see ROADMAP).
