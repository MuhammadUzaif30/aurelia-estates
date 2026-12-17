import { expect, test } from "@playwright/test";
import { AWS, createDraft, db, expectNotFound, fixtureFile, formAlert, insertPhoto, listKeys, signInAsAdmin, uid, uploadPhotos } from "./helpers";

// Tests tagged @aws upload through LocalStack (npm run aws:up); the rest need only the
// seeded database and run in the `core` project on pull requests.

test("a new listing is a draft until it has a photo and is published", AWS, async ({ page }) => {
  const title = `E2E Villa ${uid()}`;
  await signInAsAdmin(page);

  // Live previews for the Pakistan-specific fields
  await page.goto("/admin/listings/new");
  await page.getByLabel("Price (PKR)").fill("8,50,00,000");
  await expect(page.getByText("PKR 8.5 Crore")).toBeVisible();
  await page.getByLabel("Plot size: kanal").fill("1");
  await page.getByLabel("Plot size: marla").fill("10");
  await expect(page.getByText("1 Kanal 10 Marla")).toBeVisible();

  const { id, slug } = await createDraft(page, title);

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

    await uploadPhotos(page, [await fixtureFile(`cover-${uid()}.jpg`, { width: 1600, height: 1000 })]);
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

    // Unpublishing takes it down again and keeps the first publish date
    await page.goto(`/admin/listings/${id}`);
    await page.getByRole("button", { name: "Unpublish" }).click();
    await expect(page.getByText("Unpublished. The listing is now a draft.")).toBeVisible();
    await expectNotFound(page, `/properties/${slug}`);
    const after = await db.query(`SELECT published, "publishedAt" FROM "Property" WHERE id = $1`, [id]);
    expect(after.rows[0].published).toBe(false);
    expect((after.rows[0].publishedAt as Date).getTime()).toBe(firstPublishedAt.getTime());

    // Deleting the listing also deletes its stored photos
    expect(await listKeys(`listings/${id}/`)).toHaveLength(1);
    await page.goto(`/admin/listings/${id}`);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete listing" }).click();
    await expect(page).toHaveURL(/\/admin\/listings\?deleted=1$/);
    await expect(page.getByText("Listing deleted.")).toBeVisible();
    // Scoped to the table: Next's route announcer can still read the old page title (the listing's name)
    await expect(page.getByRole("table").getByText(title)).toHaveCount(0);
    expect(await listKeys(`listings/${id}/`)).toEqual([]);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

// Core twin of the test above: the same draft → publish → unpublish → delete lifecycle,
// with the photo stored directly instead of uploaded, so it runs without LocalStack.
test("a draft with a stored photo is published, unpublished and deleted", async ({ page }) => {
  const title = `E2E Core Villa ${uid()}`;
  await signInAsAdmin(page);
  const { id, slug } = await createDraft(page, title);

  try {
    await expectNotFound(page, `/properties/${slug}`);

    await page.goto(`/admin/listings/${id}`);
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(formAlert(page)).toContainText("Add at least one photo");

    await insertPhoto(id);
    await page.reload();
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Published. The listing is now live.")).toBeVisible();

    // Live on the very first request (updateTag plus the Proxy cache cleared by the write)
    const res = await page.goto(`/properties/${slug}`);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
    await expect(page.getByText("PKR 8.5 Crore").first()).toBeVisible();
    await page.goto(`/properties?q=${encodeURIComponent(title)}`);
    await expect(page.getByRole("heading", { level: 3, name: title }).filter({ visible: true })).toBeVisible();

    await page.goto(`/admin/listings/${id}`);
    await page.getByRole("button", { name: "Unpublish" }).click();
    await expect(page.getByText("Unpublished. The listing is now a draft.")).toBeVisible();
    await expectNotFound(page, `/properties/${slug}`);

    await page.goto(`/admin/listings/${id}`);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete listing" }).click();
    await expect(page).toHaveURL(/\/admin\/listings\?deleted=1$/);
    expect((await db.query(`SELECT count(*)::int AS n FROM "Property" WHERE id = $1`, [id])).rows[0].n).toBe(0);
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

test("the seeded sample tour is still labelled as a sample", async ({ page }) => {
  await page.goto("/properties/the-meridian-penthouse");
  await expect(page.getByRole("button", { name: /Step inside in 360/ })).toContainText("sample tour");
});

test("a live listing can't be saved without its price or map location; drafts can", async ({ page }) => {
  const title = `E2E Live Guard ${uid()}`;
  await signInAsAdmin(page);
  const { id } = await createDraft(page, title);

  try {
    // A draft still saves with the location cleared
    await page.goto(`/admin/listings/${id}`);
    await page.getByLabel("Map location").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();

    await page.getByLabel("Map location").fill("33.7215, 73.0433");
    await insertPhoto(id);
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Published. The listing is now live.")).toBeVisible();
    const before = (await db.query(`SELECT "priceCents"::text, latitude, longitude, published FROM "Property" WHERE id = $1`, [id])).rows[0];

    // Live: clearing the price and the location is refused, and nothing is written
    await page.reload();
    await page.getByLabel(/^Price/).fill("");
    await page.getByLabel("Map location").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(formAlert(page)).toContainText("This listing is live, so it still needs");
    await expect(formAlert(page)).toContainText("Set a price");
    await expect(page.getByLabel(/^Price/)).toHaveAttribute("aria-invalid", "true");
    const after = (await db.query(`SELECT "priceCents"::text, latitude, longitude, published FROM "Property" WHERE id = $1`, [id])).rows[0];
    expect(after).toEqual(before);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("the dashboard reports live listings missing details without changing them", async ({ page }) => {
  const title = `E2E Incomplete ${uid()}`;
  const slug = `e2e-incomplete-${uid()}`;
  // Written straight to the database, as an older edit could have left it
  const { rows } = await db.query(
    `INSERT INTO "Property" (id, slug, title, description, type, "priceCents", "areaSqft", address, city, area, latitude, longitude, published, "publishedAt", "updatedAt")
     VALUES ($1, $2, $3, '', 'HOUSE', 0, 0, 'Street 1', 'Islamabad', 'F-6', 0, 0, true, now(), now()) RETURNING id`,
    [`e2einc${uid()}`.slice(0, 30), slug, title],
  );
  const id = rows[0].id;
  try {
    await signInAsAdmin(page);
    const report = page.getByRole("region", { name: /missing details/ });
    await expect(report).toContainText(title);
    await expect(report).toContainText("set a price");
    await expect(report).toContainText("set the map location");
    const row = (await db.query(`SELECT published, "priceCents"::text FROM "Property" WHERE id = $1`, [id])).rows[0];
    expect(row).toEqual({ published: true, priceCents: "0" });
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("a plot has no rooms: in the form, on its page and in search", async ({ page }) => {
  const title = `E2E Plot ${uid()}`;
  await signInAsAdmin(page);
  const { id, slug } = await createDraft(page, title); // created as a villa
  try {
    await page.goto(`/admin/listings/${id}`);
    await page.getByLabel("Bedrooms").fill("4");

    // Plot: rooms, covered area and year built go; plot size stays
    await page.getByLabel("Type").selectOption("PLOT");
    for (const label of ["Bedrooms", "Bathrooms", "Parking spaces", "Year built", "Covered area (sq ft)"]) {
      await expect(page.getByLabel(label)).toBeHidden();
    }
    await expect(page.getByLabel("Plot size: kanal")).toBeVisible();

    // Switching back restores what was typed
    await page.getByLabel("Type").selectOption("VILLA");
    await expect(page.getByLabel("Bedrooms")).toHaveValue("4");

    await page.getByLabel("Type").selectOption("PLOT");
    await insertPhoto(id);
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Published. The listing is now live.")).toBeVisible();
    const { rows } = await db.query(`SELECT bedrooms, bathrooms, "areaSqft", "landMarla" FROM "Property" WHERE id = $1`, [id]);
    expect(rows[0]).toEqual({ bedrooms: 0, bathrooms: 0, areaSqft: 0, landMarla: 30 });

    // The public page: plot size, and nothing that belongs to a building
    await page.goto(`/properties/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
    await expect(page.getByText("About this property")).toBeVisible();
    await expect(page.getByText("30 Marla", { exact: false }).first()).toBeVisible();
    for (const text of ["Bathrooms", "Covered area", "Floor plan", "0 sq ft"]) {
      await expect(page.getByText(text, { exact: true })).toHaveCount(0);
    }

    // Search: no bedroom filter for plots
    await page.goto("/properties?type=PLOT");
    await expect(page.getByLabel("Type")).toHaveValue("PLOT");
    await expect(page.getByLabel("Bedrooms")).toHaveCount(0);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("the status choices follow sale or rent", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/listings/new");
  const status = page.getByLabel("Status");
  await expect(status.locator("option")).toHaveText(["Available", "Under offer", "Sold"]);
  await status.selectOption("SOLD");
  await page.getByLabel("For", { exact: true }).selectOption("RENT");
  await expect(status.locator("option")).toHaveText(["Available", "Under offer", "Rented"]);
  await expect(status).toHaveValue("RENTED");
});

test("the form says what's required and what publishing needs, and rooms start blank", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/listings/new");
  await expect(page.getByLabel("Title Required")).toBeVisible();
  await expect(page.getByLabel("City Required")).toBeVisible();
  for (const label of ["Price (PKR) Needed to publish", "Street address Needed to publish", "Sector or society Needed to publish"]) {
    await expect(page.getByLabel(label)).toBeVisible();
  }
  for (const label of ["Bedrooms", "Bathrooms", "Parking spaces"]) await expect(page.getByLabel(label)).toHaveValue("");
});

test("after the first save the photos come next; unsaved edits ask before leaving", async ({ page }) => {
  const title = `E2E Flow ${uid()}`;
  await signInAsAdmin(page);
  const { id } = await createDraft(page, title); // waits for ?created=1#photos
  try {
    await expect(page.locator("#photos-heading")).toBeFocused();
    await expect(page.getByText("Draft created. Add photos")).toBeVisible();

    // An edit, then a link away: asked, and staying keeps the edit
    await page.getByLabel("Tagline").fill("Unsaved words");
    let asked = "";
    page.once("dialog", (d) => {
      asked = d.message();
      void d.dismiss();
    });
    await page.getByRole("link", { name: "Listings" }).first().click();
    await expect.poll(() => asked).toContain("unsaved changes");
    await expect(page).toHaveURL(new RegExp(`/admin/listings/${id}`));
    await expect(page.getByLabel("Tagline")).toHaveValue("Unsaved words");

    // Once saved, leaving doesn't ask
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    page.once("dialog", (d) => {
      throw new Error(`unexpected dialog: ${d.message()}`);
    });
    await page.getByRole("link", { name: "Listings" }).first().click();
    await expect(page).toHaveURL(/\/admin\/listings$/);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("any photo can be made the cover in one step", async ({ page }) => {
  await signInAsAdmin(page);
  const { id } = await createDraft(page, `E2E Cover ${uid()}`);
  try {
    const { rows } = await db.query<{ url: string }>(`SELECT url FROM "PropertyImage" WHERE url LIKE 'https://images.unsplash.com/%' LIMIT 1`);
    for (const [position, alt] of ["Front", "Garden", "Kitchen"].entries()) {
      await db.query(`INSERT INTO "PropertyImage" (id, "propertyId", url, alt, width, height, position) VALUES ($1, $2, $3, $4, 1600, 1000, $5)`, [
        `ce2e${uid()}`, id, rows[0].url, alt, position, // cuid-shaped: actions validate photo ids
      ]);
    }
    await page.reload();
    await expect(page.getByLabel("Add photos")).toBeEnabled(); // hydrated: the buttons respond
    await expect(page.getByRole("button", { name: "Make photo 1 the cover" })).toHaveCount(0); // already the cover
    await page.getByRole("button", { name: "Make photo 3 the cover" }).click();
    await expect.poll(async () => (await db.query(`SELECT alt FROM "PropertyImage" WHERE "propertyId" = $1 ORDER BY position`, [id])).rows.map((r) => r.alt)).toEqual([
      "Kitchen", "Front", "Garden",
    ]);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("the publish checklist updates as you type; no agent only warns; drafts can be previewed", async ({ page }) => {
  const title = `E2E Checklist ${uid()}`;
  await signInAsAdmin(page);
  const { id, slug } = await createDraft(page, title);
  try {
    // A fresh load: right after the redirect the old and new page can briefly both be in the DOM
    await page.goto(`/admin/listings/${id}`);
    const checklist = page.getByTestId("publish-checklist");
    const item = (label: string) => checklist.getByRole("listitem").filter({ hasText: label });
    await expect(item("A cover photo")).toContainText("Needed");
    await expect(item("Price")).toContainText("Done");
    await page.getByLabel("Price (PKR)").fill("");
    await expect(item("Price")).toContainText("Needed");
    await page.getByLabel("Price (PKR)").fill("85000000");
    await expect(item("Price")).toContainText("Done");
    await expect(item("An agent")).toContainText("Optional");

    // Featured drafts aren't shown anywhere until they go live
    await page.getByLabel("Feature on the home page").check();
    await expect(page.getByText("Shown there once the listing is live.")).toBeVisible();

    // The preview shows the draft as its page will look; the public address is still a 404
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    await page.getByRole("link", { name: "Preview" }).click();
    await expect(page.getByText("Preview of a draft. It isn't public")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).last()).toContainText(title);
    await expect(page.getByText("Visitors see the enquiry form here")).toBeVisible();
    await expectNotFound(page, `/properties/${slug}`);

    // No agent: still publishes
    await insertPhoto(id);
    await page.goto(`/admin/listings/${id}`);
    await expect(page.getByLabel("Agent")).toHaveValue("");
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Published. The listing is now live.")).toBeVisible();
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("the map location takes a Google Maps link and keeps the last good position", async ({ page }) => {
  await signInAsAdmin(page);
  const { id } = await createDraft(page, `E2E Location ${uid()}`);
  try {
    await page.goto(`/admin/listings/${id}`);
    const field = page.getByLabel("Map location");
    await expect(field).toHaveValue("33.72900, 73.07530");
    await expect(page.getByRole("region", { name: /Map preview/ })).toBeVisible();

    await field.fill("https://www.google.com/maps/place/Faisal+Mosque/@33.7294,73.0360,17z/data=!4m6!3m5!8m2!3d33.729944!4d73.038688");
    await expect(page.getByText("Pinned at 33.72994, 73.03869")).toBeVisible();

    // Unreadable text explains itself and keeps the last good position
    await field.fill("F-6 somewhere");
    await expect(page.getByText(/Use two numbers/)).toBeVisible();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    const { rows } = await db.query(`SELECT latitude, longitude, city FROM "Property" WHERE id = $1`, [id]);
    expect(rows[0]).toEqual({ latitude: 33.729944, longitude: 73.038688, city: "Islamabad" });

    await expect(page.getByLabel("City Required").locator("option")).toHaveText(["Islamabad", "Rawalpindi"]);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("amenities are checkboxes; a listing's own values are kept and custom ones can be added", async ({ page }) => {
  await signInAsAdmin(page);
  const { id } = await createDraft(page, `E2E Amenities ${uid()}`);
  try {
    // An unusual stored value must survive an untouched save
    await db.query(`UPDATE "Property" SET amenities = $2 WHERE id = $1`, [id, ["Lawn", "Koi pond e2e"]]);
    await page.goto(`/admin/listings/${id}`);
    const group = page.getByRole("group", { name: "Amenities" });
    await expect(group.getByLabel("Lawn")).toBeChecked();
    await expect(group.getByLabel("Koi pond e2e")).toBeChecked();
    await expect(group.getByLabel("Gym")).not.toBeChecked();

    await group.getByLabel("Gym").check();
    await group.getByLabel("Lawn").uncheck();
    // Enter adds the custom amenity and doesn't submit the form
    await group.getByLabel("Add your own amenity").fill("Tennis court, gym");
    await group.getByLabel("Add your own amenity").press("Enter");
    await expect(group.getByLabel("Tennis court")).toBeChecked();
    await expect(page.getByText("Changes saved.")).toHaveCount(0);

    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    const { rows } = await db.query(`SELECT amenities FROM "Property" WHERE id = $1`, [id]);
    expect(rows[0].amenities).toEqual(["Koi pond e2e", "Gym", "Tennis court"]);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("a live listing's old web address redirects, only while the listing is live", async ({ page }) => {
  await signInAsAdmin(page);
  const { id, slug: first } = await createDraft(page, `E2E Rename ${uid()}`);
  const second = `${first}-b`;
  const third = `${first}-c`;
  let takerId: string | undefined;
  const status = async (slug: string) => {
    const res = await page.request.get(`/properties/${slug}`, { maxRedirects: 0 });
    return { status: res.status(), location: res.headers()["location"] };
  };
  const rename = async (to: string, note?: string) => {
    await page.goto(`/admin/listings/${id}`);
    await page.getByLabel("Web address").fill(to);
    if (note) await expect(page.getByText(note)).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();
  };
  try {
    // Renaming a draft makes no redirect: it was never public
    await insertPhoto(id);
    await page.goto(`/admin/listings/${id}`);
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Published. The listing is now live.")).toBeVisible();

    await rename(second, `Old links to /properties/${first} will redirect here.`);
    expect(await status(first)).toEqual({ status: 308, location: expect.stringMatching(new RegExp(`/properties/${second}$`)) });
    expect((await page.request.get(`/properties/${first}`)).status()).toBe(200);

    // A second rename: both old addresses go straight to the newest one (no chain)
    await rename(third);
    expect((await status(first)).location).toMatch(new RegExp(`/properties/${third}$`));
    expect((await status(second)).location).toMatch(new RegExp(`/properties/${third}$`));

    // Unpublished: the target is a draft, so the old addresses are 404s, like the draft itself
    await page.goto(`/admin/listings/${id}`);
    await page.getByRole("button", { name: "Unpublish" }).click();
    await expect(page.getByText("Unpublished. The listing is now a draft.")).toBeVisible();
    expect((await status(first)).status).toBe(404);
    expect((await status(second)).status).toBe(404);
    expect((await status(third)).status).toBe(404);

    // A new listing (here a draft) taking an old address wins over the redirect
    takerId = `ce2e${uid()}`;
    await db.query(
      `INSERT INTO "Property" (id, slug, title, description, "priceCents", purpose, type, status, address, area, city, latitude, longitude, "areaSqft", amenities, published, "updatedAt")
       SELECT $1, $2, 'E2E Taker', description, "priceCents", purpose, type, status, address, area, city, latitude, longitude, "areaSqft", amenities, false, now() FROM "Property" WHERE id = $3`,
      [takerId, first, id],
    );
    await page.goto(`/admin/listings/${takerId}`);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    const { rows } = await db.query(`SELECT "fromSlug" FROM "SlugRedirect" WHERE "propertyId" = $1 ORDER BY 1`, [id]);
    expect(rows.map((r) => r.fromSlug)).toEqual([second]);
  } finally {
    if (takerId) await db.query(`DELETE FROM "Property" WHERE id = $1`, [takerId]);
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
    // The redirects go with the listing (ON DELETE CASCADE)
    const left = await db.query(`SELECT count(*)::int AS n FROM "SlugRedirect" WHERE "fromSlug" = ANY($1)`, [[first, second]]);
    expect(left.rows[0].n).toBe(0);
  }
});
