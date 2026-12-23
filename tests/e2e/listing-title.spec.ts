import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { db } from "./helpers";

// The title rises into place from behind a mask. Its line height is tighter than the
// letters, so a mask the size of the line cuts off the tops of the capitals: the title
// must look the same with the masks lifted.
for (const width of [390, 820, 1440]) {
  test(`the listing title isn't cut off at ${width}px`, async ({ page }) => {
    const { rows } = await db.query(`SELECT slug FROM "Property" WHERE published ORDER BY length(title) DESC, slug LIMIT 1`);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/properties/${rows[0].slug}`);
    const title = page.locator("main h1");
    const words = title.locator("div div");
    await expect(words.first()).toBeAttached(); // split into masked lines and words
    // The last word lands last
    await expect(words.last()).toHaveCSS("transform", /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);

    const box = (await title.boundingBox())!;
    const clip = { x: Math.max(0, box.x - 10), y: box.y - 20, width: Math.min(width - box.x, box.width + 20), height: box.height + 40 };
    const shot = async () => sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer();
    const masked = await shot();
    await title.evaluate((el) => {
      for (const part of el.querySelectorAll<HTMLElement>("*")) {
        part.style.setProperty("overflow", "visible", "important");
        part.style.setProperty("clip-path", "none", "important");
      }
    });
    const open = await shot();
    let cut = 0;
    for (let i = 0; i < open.length; i++) if (Math.abs(open[i] - masked[i]) > 40) cut++;
    expect(cut, "colour values that change when the masks are lifted").toBe(0);
  });
}
