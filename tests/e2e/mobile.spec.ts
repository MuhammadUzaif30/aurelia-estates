import { expect, test, type Page } from "@playwright/test";
import { db, MOBILE, signInAsAdmin } from "./helpers";

// Phone-only behaviour, run by the `mobile` project (Pixel 7). Tagged @mobile, so the
// desktop projects skip it.

test.use({ reducedMotion: "reduce" });

let listingSlug: string;

test.beforeAll(async () => {
  const { rows } = await db.query(`SELECT slug FROM "Property" WHERE published AND status = 'AVAILABLE' ORDER BY "createdAt" LIMIT 1`);
  listingSlug = rows[0].slug;
});

/** True when the page scrolls sideways: something is wider than the phone. */
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test("no page is wider than the phone", MOBILE, async ({ page }) => {
  for (const path of ["/", "/properties", "/properties?view=map", `/properties/${listingSlug}`, "/agents", "/about", "/contact", "/admin/login"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    expect(await overflowsSideways(page), `${path} scrolls sideways`).toBe(false);
  }
  await signInAsAdmin(page);
  for (const path of ["/admin", "/admin/listings", "/admin/enquiries", "/admin/listings/new"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    expect(await overflowsSideways(page), `${path} scrolls sideways`).toBe(false);
  }
});

test("the menu opens, navigates and closes", MOBILE, async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden(); // desktop links hidden
  const toggle = page.getByRole("button", { name: "Open menu" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();

  const menu = page.getByRole("navigation", { name: "Mobile" });
  await expect(menu).toBeVisible();
  await expect(page.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
  await menu.getByRole("link", { name: "Agents" }).click();

  await expect(page).toHaveURL(/\/agents$/);
  await expect(menu).toBeHidden(); // navigating closes it
  await expect(page.getByRole("button", { name: "Open menu" })).toHaveAttribute("aria-expanded", "false");
});

test("filters work on a phone", MOBILE, async ({ page }) => {
  await page.goto("/properties");
  const main = page.locator("main");
  await main.getByRole("tab", { name: "Rent" }).click();
  await expect(page).toHaveURL(/purpose=RENT/);
  await main.getByLabel("Bedrooms").selectOption("2");
  await expect(page).toHaveURL(/beds=2/);

  const { rows } = await db.query(`SELECT count(*)::int AS n FROM "Property" WHERE published AND purpose = 'RENT' AND bedrooms >= 2`);
  const n = rows[0].n as number;
  await expect(page.getByText(/^\d+ homes? found$/).filter({ visible: true })).toHaveText(`${n} ${n === 1 ? "home" : "homes"} found`);
});

test("a listing's enquiry form is reachable and usable by touch", MOBILE, async ({ page }) => {
  await page.goto(`/properties/${listingSlug}`);
  const form = page.locator("form[data-hydrated]").filter({ has: page.getByLabel("Full name") });
  await form.getByLabel("Full name").scrollIntoViewIfNeeded();
  await form.getByLabel("Full name").tap();
  await expect(form.getByLabel("Full name")).toBeFocused();

  // The send button is fully on screen and big enough to tap (WCAG 2.5.8: at least 24px)
  const send = form.getByRole("button", { name: "Send enquiry" });
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeInViewport({ ratio: 1 });
  const box = (await send.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(24);
  expect(box.width).toBeGreaterThanOrEqual(24);
});
