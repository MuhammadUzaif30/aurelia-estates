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

/**
 * True when the page scrolls sideways: something is wider than the phone. Measured once
 * streamed content and web fonts have arrived, since both change the layout.
 */
async function overflowsSideways(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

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
  await expect(toggle).toHaveAttribute("data-hydrated", "true"); // a tap before hydration does nothing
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

test("tabbing through the listing form never hides a field behind the save bar", MOBILE, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsAdmin(page);
  await page.goto("/admin/listings/new");
  await page.getByLabel("Title").focus();
  const bar = page.locator("[data-save-bar]");
  const hidden: string[] = [];
  for (let i = 0; i < 40; i++) {
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      const barEl = document.querySelector("[data-save-bar]");
      if (!el || !barEl || barEl.contains(el) || !el.closest("form")) return null;
      const r = el.getBoundingClientRect();
      return { name: el.getAttribute("name") ?? el.id, bottom: r.bottom, barTop: barEl.getBoundingClientRect().top };
    });
    if (!info) break; // reached the save bar's own buttons
    if (info.bottom > info.barTop) hidden.push(`${info.name} (${Math.round(info.bottom)} > ${Math.round(info.barTop)})`);
    await page.keyboard.press("Tab");
  }
  expect(hidden).toEqual([]);
  await expect(bar).toBeVisible();
});
