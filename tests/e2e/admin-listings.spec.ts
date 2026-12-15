import { expect, test } from "@playwright/test";
import { db, expectNotFound, formAlert, signInAsAdmin, uid } from "./helpers";

const PHOTO = "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=2000&q=80";

test.afterAll(async () => {
  await db.end();
});

test("a new listing is a draft until it has a photo and is published", async ({ page }) => {
  const title = `E2E Villa ${uid()}`;
  await signInAsAdmin(page);

  // Create a draft with Pakistan-specific fields
  await page.goto("/admin/listings/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Description").fill("A test villa created by the end-to-end suite.");
  await page.getByLabel("Type").selectOption("VILLA");
  await page.getByLabel("Price (PKR)").fill("8,50,00,000");
  await expect(page.getByText("PKR 8.5 Crore")).toBeVisible();
  await page.getByLabel("Plot size: kanal").fill("1");
  await page.getByLabel("Plot size: marla").fill("10");
  await expect(page.getByText("1 Kanal 10 Marla")).toBeVisible();
  await page.getByLabel("Covered area (sq ft)").fill("6500");
  await page.getByLabel("Street address").fill("House 1, Street 1");
  await page.getByLabel("Sector or society").fill("F-6");
  await page.getByLabel("Latitude").fill("33.7290");
  await page.getByLabel("Longitude").fill("73.0753");
  await page.getByRole("button", { name: "Save draft" }).click();

  await expect(page).toHaveURL(/\/admin\/listings\/[a-z0-9]+\?created=1$/);
  const id = page.url().match(/listings\/([a-z0-9]+)/)![1];
  const slug = (await page.getByLabel("Web address").inputValue()).trim();

  try {
    // Drafts are invisible on the public site
    await expectNotFound(page, `/properties/${slug}`);
    await page.goto(`/properties?q=${encodeURIComponent(title)}`);
    // Hidden copies of earlier pages stay in the DOM (cacheComponents keeps them in <Activity>)
    await expect(page.getByText(title).filter({ visible: true })).toHaveCount(0);

    // Publishing without a photo is refused, but the edits are kept
    await page.goto(`/admin/listings/${id}`);
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(formAlert(page)).toContainText("Add at least one photo");

    // Photo uploads arrive in phase 5b; insert one directly for now
    await db.query(`INSERT INTO "PropertyImage" (id, "propertyId", url, alt, position) VALUES ($1, $2, $3, $4, 0)`, [
      `e2e${uid()}`,
      id,
      PHOTO,
      `${title} photo`,
    ]);

    await page.reload();
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Published. The listing is now live.")).toBeVisible();
    const { rows } = await db.query(`SELECT published, "publishedAt" FROM "Property" WHERE id = $1`, [id]);
    expect(rows[0].published).toBe(true);
    expect(rows[0].publishedAt).toBeInstanceOf(Date);
    const firstPublishedAt = rows[0].publishedAt as Date;

    // Live immediately (updateTag), with PKR and kanal/marla formatting
    await page.goto(`/properties/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
    await expect(page.getByText("PKR 8.5 Crore").first()).toBeVisible();
    await expect(page.getByText("1 Kanal 10 Marla").first()).toBeVisible();

    // Unpublishing takes it down again
    await page.goto(`/admin/listings/${id}`);
    await page.getByRole("button", { name: "Unpublish" }).click();
    await expect(page.getByText("Unpublished. The listing is now a draft.")).toBeVisible();
    await expectNotFound(page, `/properties/${slug}`);
    // Unpublishing keeps the record of when it first went live
    const after = await db.query(`SELECT published, "publishedAt" FROM "Property" WHERE id = $1`, [id]);
    expect(after.rows[0].published).toBe(false);
    expect((after.rows[0].publishedAt as Date).getTime()).toBe(firstPublishedAt.getTime());

    // Delete through the UI
    await page.goto(`/admin/listings/${id}`);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete listing" }).click();
    await expect(page).toHaveURL(/\/admin\/listings\?deleted=1$/);
    // Hidden copies of earlier pages stay in the DOM (cacheComponents keeps them in <Activity>)
    await expect(page.getByText(title).filter({ visible: true })).toHaveCount(0);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("validation errors keep the typed values", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/listings/new");
  await page.getByLabel("Title").fill("No");
  await page.getByLabel("Description").fill("Kept after a failed save");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("At least 3 characters")).toBeVisible();
  await expect(page.getByLabel("Description")).toHaveValue("Kept after a failed save");
});
