import { expect, test } from "@playwright/test";
import { db, expectNotFound, uid } from "./helpers";

// Detail pages are generated on demand (the build never reads the database), so the 404
// status for missing slugs comes from Proxy, before anything streams.

async function publishedSlug(table: "Property" | "Agent") {
  const where = table === "Property" ? `WHERE published = true` : "";
  const { rows } = await db.query<{ slug: string }>(`SELECT slug FROM "${table}" ${where} ORDER BY slug LIMIT 1`);
  return rows[0].slug;
}

test("an unknown listing slug is a 404 on the very first request", async ({ page }) => {
  await expectNotFound(page, `/properties/never-listed-${uid()}`);
});

test("an unknown advisor slug is a 404 on the very first request", async ({ page }) => {
  await expectNotFound(page, `/agents/nobody-${uid()}`);
});

test("slugs that can't exist are a 404 without a lookup", async ({ page }) => {
  await expectNotFound(page, "/properties/NOT%20A%20SLUG");
});

test("a draft listing is a 404, identical to an unknown slug", async ({ page, request }) => {
  const slug = `e2e-draft-${uid()}`;
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM "Property" WHERE published = true LIMIT 1`);
  // Copy a live listing as an unpublished draft with a fresh slug
  await db.query(
    `INSERT INTO "Property"
     SELECT (jsonb_populate_record(null::"Property",
       to_jsonb(p) || jsonb_build_object('id', $1::text, 'slug', $2::text, 'published', false, 'publishedAt', null))).*
     FROM "Property" p WHERE id = $3`,
    [`e2e${uid()}`, slug, rows[0].id],
  );
  try {
    await expectNotFound(page, `/properties/${slug}`);
    const unknown = await request.get(`/properties/never-listed-${uid()}`);
    const draft = await request.get(`/properties/${slug}`);
    expect(draft.status()).toBe(404);
    expect(unknown.status()).toBe(404);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE slug = $1`, [slug]);
  }
});

test("published listings and advisors return 200", async ({ request }) => {
  for (const path of [`/properties/${await publishedSlug("Property")}`, `/agents/${await publishedSlug("Agent")}`]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
  }
});

test("client-side navigation and prefetch to a missing slug still show the 404 page", async ({ page }) => {
  await page.goto(`/properties/${await publishedSlug("Property")}`);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toBeVisible();

  // A prefetch of a missing slug must not break the page
  await page.evaluate(() => (window as unknown as { next: { router: { prefetch(h: string): void } } }).next.router.prefetch("/properties/missing-prefetch"));

  // Navigate in-app (soft navigation) to a missing slug
  await page.evaluate(() => (window as unknown as { next: { router: { push(h: string): void } } }).next.router.push("/properties/missing-client-nav"));
  await expect(page).toHaveURL(/\/properties\/missing-client-nav$/);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toContainText("doesn't exist");
});
