import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import { cameraJpeg, hasGps } from "../support/images";
import { AWS, chooseTour, createDraft, db, fixtureFile, listKeys, readStored, signInAsAdmin, uid, uploadPhotos } from "./helpers";

// Every test here uploads to S3, so all are tagged @aws (local S3: npm run aws:up).
// With none selected (the `core` project), the hooks below don't run either.

let listing: { id: string; slug: string; title: string };

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signInAsAdmin(page);
  const title = `E2E Media ${uid()}`;
  listing = { ...(await createDraft(page, title)), title };
  await page.close();
});

test.afterAll(async ({ browser }) => {
  // Delete through the UI so the stored objects go too
  const page = await browser.newPage();
  await signInAsAdmin(page);
  await page.goto(`/admin/listings/${listing.id}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete listing" }).click();
  await expect(page).toHaveURL(/deleted=1/);
  await page.close();
  await db.query(`DELETE FROM "Property" WHERE id = $1`, [listing.id]);
});

const tiles = (page: Page) => page.getByTestId("photo-tile");
const altOf = (page: Page, i: number) => tiles(page).nth(i).getByRole("textbox");

/** Reorders and alt-text edits save in the background; wait for them before reloading. */
async function settled(page: Page) {
  await expect(page.getByRole("list", { name: "Photos, in display order" })).toHaveAttribute("aria-busy", "false");
  await expect(page.locator('[data-testid="photo-tile"][aria-busy="true"]')).toHaveCount(0);
}

async function coverAltOnPublicCard(page: Page) {
  await page.goto(`/properties?q=${encodeURIComponent(listing.title)}`);
  const card = page.getByRole("link", { name: new RegExp(listing.title) }).filter({ visible: true }).first();
  return card.locator("img").first().getAttribute("alt");
}

test("upload three photos, reorder them, and the cover follows", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(`/admin/listings/${listing.id}`);

  const files = await Promise.all([
    fixtureFile(`a-${uid()}.jpg`, { width: 1600, height: 1000 }),
    fixtureFile(`b-${uid()}.png`, { width: 1200, height: 900, format: "png" }),
    fixtureFile(`c-${uid()}.webp`, { width: 1400, height: 1000, format: "webp" }),
  ]);
  await uploadPhotos(page, files);
  expect(await listKeys(`listings/${listing.id}/`)).toHaveLength(3);
  await expect(tiles(page).first().getByText("Cover")).toBeVisible();

  // Name them so the order is visible
  for (const [i, name] of ["Living room", "Kitchen", "Garden"].entries()) {
    await altOf(page, i).fill(name);
    await altOf(page, i).blur();
  }
  await settled(page);
  await page.getByRole("button", { name: "Save and publish" }).click();
  await expect(page.getByText("Published. The listing is now live.")).toBeVisible();
  expect(await coverAltOnPublicCard(page)).toBe("Living room");

  // Buttons: move "Garden" to the front
  await page.goto(`/admin/listings/${listing.id}`);
  await page.getByRole("button", { name: "Move photo 3 earlier" }).click();
  await expect(altOf(page, 1)).toHaveValue("Garden");
  await page.getByRole("button", { name: "Move photo 2 earlier" }).click();
  await expect(altOf(page, 0)).toHaveValue("Garden");
  await expect(tiles(page).first().getByText("Cover")).toBeVisible();
  await settled(page);

  // Drag: move "Kitchen" (last) onto the first tile
  await page.reload();
  await expect(altOf(page, 2)).toHaveValue("Kitchen");
  const handle = page.getByRole("button", { name: "Drag photo 3 to reorder" });
  const target = page.getByRole("button", { name: "Drag photo 1 to reorder" });
  await handle.scrollIntoViewIfNeeded();
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 20, from.y + from.height / 2, { steps: 5 }); // past the 5 px activation distance
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
  await page.mouse.up();
  await expect(altOf(page, 0)).toHaveValue("Kitchen");
  await settled(page);

  // Saved in the database (reload shows it) and on the public card
  await page.reload();
  await expect(altOf(page, 0)).toHaveValue("Kitchen");
  await expect(altOf(page, 1)).toHaveValue("Garden");
  await expect(altOf(page, 2)).toHaveValue("Living room");
  expect(await coverAltOnPublicCard(page)).toBe("Kitchen");

  // Deleting a photo removes its stored object
  await page.goto(`/admin/listings/${listing.id}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete photo 3" }).click();
  await expect(tiles(page)).toHaveCount(2);
  await expect.poll(() => listKeys(`listings/${listing.id}/`)).toHaveLength(2);
});

test("a file that only pretends to be an image is rejected and its object deleted", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(`/admin/listings/${listing.id}`);
  const fake = await fixtureFile(`fake-${uid()}.jpg`, Buffer.from("this is plain text, not a JPEG\n".repeat(100)));
  await chooseTour(page, fake);
  await expect(page.getByTestId("tour-manager").getByRole("alert")).toContainText("isn't a JPEG");
  await expect.poll(() => listKeys(`tours/${listing.id}/`)).toEqual([]);
});

test("a 360° photo that isn't 2:1 is rejected", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(`/admin/listings/${listing.id}`);
  await chooseTour(page, await fixtureFile(`wide-${uid()}.jpg`, { width: 1920, height: 1080 }));
  await expect(page.getByTestId("tour-manager").getByRole("alert")).toContainText("2:1");
  await expect(page.getByTestId("tour-manager").getByText("None yet.")).toBeVisible();
  expect(await listKeys(`tours/${listing.id}/`)).toEqual([]);
});

test("a 2:1 panorama is accepted and the tour loads on the listing", AWS, async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await signInAsAdmin(page);
  await page.goto(`/admin/listings/${listing.id}`);
  await chooseTour(page, await fixtureFile(`pano-${uid()}.jpg`, { width: 2048, height: 1024 }));
  await expect(page.getByTestId("tour-manager").getByText("A panorama is attached.")).toBeVisible({ timeout: 30_000 });
  expect(await listKeys(`tours/${listing.id}/`)).toHaveLength(1);

  // Visit like a real browser, without the X-Forwarded-For the sign-in added: that header
  // makes cross-origin requests preflight, which the local S3 and the map's server refuse
  await page.setExtraHTTPHeaders({});
  await page.goto(`/properties/${listing.slug}`);
  const tourButton = page.getByRole("button", { name: /Step inside in 360/ });
  // An uploaded tour is of this home, so it is not labelled as a sample
  await expect(tourButton).not.toContainText("sample");
  await tourButton.click();
  const dialog = page.getByRole("dialog", { name: /360° tour/ });
  await expect(dialog.locator("canvas")).toBeVisible();
  await expect(dialog.getByText("360° tour", { exact: true })).toBeVisible();
  await expect(dialog.locator(".animate-spin")).toHaveCount(0, { timeout: 20_000 });
  // Only media and CSP errors matter here
  expect(errors.filter((e) => /:4566|aurelia-media|Content Security Policy/i.test(e))).toEqual([]);

  // Remove deletes the stored panorama
  await page.goto(`/admin/listings/${listing.id}`);
  page.once("dialog", (d) => d.accept()); // removing asks first
  await page.getByTestId("tour-manager").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("tour-manager").getByText("None yet.")).toBeVisible();
  await expect.poll(() => listKeys(`tours/${listing.id}/`)).toEqual([]);
});

test("uploads are stored upright, at most 2400 px, without EXIF or GPS; small ones aren't enlarged", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(`/admin/listings/${listing.id}`);
  const before = new Set(await listKeys(`listings/${listing.id}/`));
  // A 6000 × 4000 camera photo, a phone photo stored sideways (EXIF orientation 6) and a small one
  const files = await Promise.all([
    fixtureFile(`large-${uid()}.jpg`, await cameraJpeg(6000, 4000)),
    fixtureFile(`phone-${uid()}.jpg`, await cameraJpeg(1600, 1200, 6)),
    fixtureFile(`small-${uid()}.jpg`, await cameraJpeg(900, 600)),
  ]);
  await uploadPhotos(page, files);

  const added = (await listKeys(`listings/${listing.id}/`)).filter((k) => !before.has(k));
  expect(added).toHaveLength(3);
  const stored = await Promise.all(
    added.map(async (key) => {
      const buf = await readStored(key);
      const meta = await sharp(buf).metadata();
      expect(meta.exif, `${key} has no EXIF`).toBeUndefined();
      expect(hasGps(meta.exif)).toBe(false);
      expect(meta.orientation).toBeUndefined();
      return `${meta.width}x${meta.height}`;
    }),
  );
  // Large shrunk to 2400 on the long edge, the phone photo turned upright (portrait), small untouched
  expect(stored.sort()).toEqual(["1200x1600", "2400x1600", "900x600"]);

  // The rows record the stored size, not the original
  const { rows } = await db.query<{ size: string }>(
    `SELECT width || 'x' || height AS size FROM "PropertyImage" WHERE "propertyId" = $1 AND url LIKE ANY($2)`,
    [listing.id, added.map((k) => `%/${k}`)],
  );
  expect(rows.map((r) => r.size).sort()).toEqual(["1200x1600", "2400x1600", "900x600"]);
});

test("an 8K 360° photo is stored at 4096 × 2048, still 2:1, without GPS", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(`/admin/listings/${listing.id}`);
  await chooseTour(page, await fixtureFile(`pano8k-${uid()}.jpg`, await cameraJpeg(8192, 4096)));
  await expect(page.getByTestId("tour-manager").getByText("A panorama is attached.")).toBeVisible({ timeout: 30_000 });
  const [key] = await listKeys(`tours/${listing.id}/`);
  const meta = await sharp(await readStored(key)).metadata();
  expect([meta.width, meta.height, meta.format]).toEqual([4096, 2048, "jpeg"]);
  expect(meta.exif).toBeUndefined();
});
