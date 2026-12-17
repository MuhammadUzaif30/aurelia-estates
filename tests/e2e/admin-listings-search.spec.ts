import { expect, test } from "@playwright/test";
import { db, MOBILE, signInAsAdmin, uid } from "./helpers";

// The admin listings search and filters (all in the URL). Two copies of a seeded listing:
// a live house and a draft plot, both carrying a unique word to search for.

const tag = `Zq${uid()}`;
const ids = { live: `ce2esrchl${uid()}`.slice(0, 25), draft: `ce2esrchd${uid()}`.slice(0, 25) };

test.beforeAll(async () => {
  const copy = (id: string, title: string, slug: string, published: boolean, type: string, purpose: string) =>
    db.query(
      `INSERT INTO "Property" (id, slug, title, description, "priceCents", purpose, type, status, address, area, city, latitude, longitude, "areaSqft", amenities, published, "updatedAt")
       SELECT $1, $2, $3, description, "priceCents", $6::"ListingPurpose", $5::"PropertyType", 'AVAILABLE', address, area, city, latitude, longitude, "areaSqft", amenities, $4, now()
       FROM "Property" WHERE published ORDER BY "createdAt" LIMIT 1`,
      [id, slug, title, published, type, purpose],
    );
  await copy(ids.live, `Search House ${tag}`, `search-house-${tag.toLowerCase()}`, true, "HOUSE", "SALE");
  await copy(ids.draft, `Search Plot ${tag}`, `search-plot-${tag.toLowerCase()}`, false, "PLOT", "RENT");
});

test.afterAll(async () => {
  await db.query(`DELETE FROM "Property" WHERE id = ANY($1)`, [[ids.live, ids.draft]]);
});

test("search, filters and a deep link narrow the listings", async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto("/admin/listings");
  const search = page.getByRole("search", { name: "Search listings" });
  await expect(search).toHaveAttribute("data-hydrated", "true");
  await search.getByLabel("Search by title, sector or city").fill(tag);
  await search.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/listings\\?q=${tag}$`));
  const table = page.getByRole("table");
  await expect(table.getByRole("link", { name: new RegExp(tag) })).toHaveCount(2);
  await expect(page.getByRole("status")).toHaveText("2 listings match");

  await search.getByLabel("Visibility").selectOption("draft");
  await search.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(new RegExp(`q=${tag}&visibility=draft$`));
  await expect(table.getByRole("link", { name: `Search Plot ${tag}` })).toBeVisible();
  await expect(table.getByRole("link", { name: `Search House ${tag}` })).toHaveCount(0);

  // A shared link opens with the same filters set
  await page.goto(`/admin/listings?q=${tag}&type=house&purpose=sale`);
  await expect(search.getByLabel("Type")).toHaveValue("HOUSE");
  await expect(search.getByLabel("For")).toHaveValue("SALE");
  await expect(table.getByRole("link", { name: `Search House ${tag}` })).toBeVisible();
  await expect(table.getByRole("link", { name: `Search Plot ${tag}` })).toHaveCount(0);

  await page.goto(`/admin/listings?q=${tag}&status=SOLD`);
  await expect(page.getByText("No listings match. Try fewer filters.")).toBeVisible();
  await page.getByRole("link", { name: "Clear search and filters" }).click();
  await expect(page).toHaveURL(/\/admin\/listings$/);
});

test("on a phone the listings are cards, not a sideways-scrolling table", MOBILE, async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(`/admin/listings?q=${tag}`);
  const cards = page.getByRole("list", { name: "Listings" });
  await expect(cards.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("table")).toBeHidden();
  await cards.getByRole("link", { name: `Search Plot ${tag}` }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/listings/${ids.draft}$`));
});
