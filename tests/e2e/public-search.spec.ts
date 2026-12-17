import { expect, test, type Page } from "@playwright/test";
import { db, uid } from "./helpers";

// Public search and filters on /properties. Expected results come from the database with
// the same rules as searchProperties (published only), so other tests adding listings
// can't make these flaky.

type Criteria = { purpose?: "SALE" | "RENT"; type?: string; beds?: number; minPrice?: number; q?: string };

async function expected(c: Criteria = {}, order: "newest" | "price-desc" | "plot" | "covered" = "newest") {
  const where = ["published = true"];
  const args: unknown[] = [];
  const arg = (v: unknown) => (args.push(v), `$${args.length}`);
  if (c.purpose) where.push(`purpose = ${arg(c.purpose)}`);
  if (c.type) where.push(`type = ${arg(c.type)}`);
  if (c.beds) where.push(`bedrooms >= ${arg(c.beds)}`);
  if (c.minPrice) where.push(`"priceCents" >= ${arg(BigInt(c.minPrice) * 100n)}`);
  if (c.q) where.push(`(title ILIKE ${arg(`%${c.q}%`)} OR area ILIKE $${args.length} OR city ILIKE $${args.length})`);
  // The same rules as orderByFor in src/lib/filters.ts
  const orderBy = {
    newest: `"createdAt" DESC`,
    "price-desc": `"priceCents" DESC, "createdAt" DESC`,
    plot: `"landMarla" DESC NULLS LAST, "areaSqft" DESC, "createdAt" DESC`,
    covered: `"areaSqft" DESC, "landMarla" DESC NULLS LAST, "createdAt" DESC`,
  }[order];
  const { rows } = await db.query<{ title: string }>(`SELECT title FROM "Property" WHERE ${where.join(" AND ")} ORDER BY ${orderBy}`, args);
  return rows.map((r) => r.title);
}

/**
 * The filter bar and results stream in; until React swaps them into place it briefly holds
 * a hidden second copy outside <main>, so controls are always looked up inside <main>.
 */
const main = (page: Page) => page.locator("main");
const count = (page: Page) => page.getByText(/^\d+ homes? found$/).filter({ visible: true });
const countText = (n: number) => `${n} ${n === 1 ? "home" : "homes"} found`;
const cardTitles = (page: Page) => page.getByRole("heading", { level: 3 }).filter({ visible: true });

test("filters update the URL and the results", async ({ page }) => {
  await page.goto("/properties");
  await expect(count(page)).toHaveText(countText((await expected()).length));

  await main(page).getByRole("tab", { name: "Rent" }).click();
  await expect(page).toHaveURL(/[?&]purpose=RENT/);
  await expect(main(page).getByRole("tab", { name: "Rent" })).toHaveAttribute("aria-selected", "true");
  await expect(count(page)).toHaveText(countText((await expected({ purpose: "RENT" })).length));

  // Each change builds on the current URL, so wait for one to land before the next
  await main(page).getByRole("tab", { name: "Buy" }).click();
  await expect(page).toHaveURL(/purpose=SALE/);
  await main(page).getByLabel("Type").selectOption("VILLA");
  await expect(page).toHaveURL(/type=VILLA/);
  const villas = await expected({ purpose: "SALE", type: "VILLA" });
  await expect(count(page)).toHaveText(countText(villas.length));
  await expect(cardTitles(page)).toHaveText(villas);

  await main(page).getByLabel("Type").selectOption("");
  await expect(page).not.toHaveURL(/type=/);
  await main(page).getByLabel("Bedrooms").selectOption("5");
  await expect(page).toHaveURL(/beds=5/);
  await expect(count(page)).toHaveText(countText((await expected({ purpose: "SALE", beds: 5 })).length));

  await main(page).getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/properties$/);
  await expect(count(page)).toHaveText(countText((await expected()).length));
});

test("a deep link restores the filters and the sort order", async ({ page }) => {
  const minPrice = 500_000_000; // 50 Crore
  await page.goto(`/properties?purpose=SALE&minPrice=${minPrice}&sort=price-desc`);

  await expect(main(page).getByRole("tab", { name: "Buy" })).toHaveAttribute("aria-selected", "true");
  await expect(main(page).getByLabel("Min price")).toHaveValue(String(minPrice));
  await expect(main(page).getByLabel("Sort")).toHaveValue("price-desc");

  const titles = await expected({ purpose: "SALE", minPrice }, "price-desc");
  expect(titles.length, "the seed has sale listings above 50 Crore").toBeGreaterThan(1);
  await expect(count(page)).toHaveText(countText(titles.length));
  await expect(cardTitles(page)).toHaveText(titles); // highest price first
});

test("the search box filters by name or neighbourhood, with an empty state", async ({ page }) => {
  await page.goto("/properties");
  const search = main(page).getByRole("textbox", { name: "Search properties" });

  await search.fill("Blue Area");
  await search.press("Enter");
  await expect(page).toHaveURL(/q=Blue\+Area|q=Blue%20Area/);
  const blueArea = await expected({ q: "Blue Area" });
  expect(blueArea.length).toBeGreaterThan(0);
  await expect(cardTitles(page)).toHaveText(blueArea);

  await search.fill(`nothing-matches-${uid()}`);
  await search.press("Enter");
  await expect(count(page)).toHaveText("0 homes found");
  await expect(page.getByText("Nothing matches yet.").filter({ visible: true })).toBeVisible();
});

test("the grid and map views switch through the URL", async ({ page }) => {
  await page.goto("/properties");
  await main(page).getByRole("button", { name: "Map view" }).click();
  await expect(page).toHaveURL(/view=map/);
  await expect(main(page).getByRole("region", { name: "Map of properties" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Map view" })).toHaveAttribute("aria-pressed", "true");

  await main(page).getByRole("button", { name: "Grid view" }).click();
  await expect(page).not.toHaveURL(/view=map/);
  await expect(main(page).getByRole("region", { name: "Map of properties" })).toHaveCount(0);
  await expect(cardTitles(page).first()).toBeVisible();
});

test("a card opens its listing", async ({ page }) => {
  await page.goto("/properties?sort=price-desc");
  const first = cardTitles(page).first();
  const title = (await first.textContent())!.trim();
  await first.click();
  await expect(page).toHaveURL(/\/properties\/[a-z0-9-]+$/);
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toContainText(title);
});

test("a draft listing never appears in search", async ({ page }) => {
  const title = `E2E Hidden Draft ${uid()}`;
  const { rows } = await db.query(`SELECT id FROM "Property" WHERE published = true LIMIT 1`);
  await db.query(
    `INSERT INTO "Property"
     SELECT (jsonb_populate_record(null::"Property",
       to_jsonb(p) || jsonb_build_object('id', $1::text, 'slug', $2::text, 'title', $3::text, 'published', false, 'publishedAt', null))).*
     FROM "Property" p WHERE id = $4`,
    [`e2e${uid()}`, `e2e-hidden-${uid()}`, title, rows[0].id],
  );
  try {
    await page.goto(`/properties?q=${encodeURIComponent(title)}`);
    await expect(count(page)).toHaveText("0 homes found");
    await expect(page.getByText(title)).toHaveCount(0);
  } finally {
    await db.query(`DELETE FROM "Property" WHERE title = $1`, [title]);
  }
});

test("size sorts: largest plot and largest covered area, never mixing marla and sq ft", async ({ page }) => {
  await page.goto("/properties?purpose=SALE&sort=plot");
  await expect(main(page).getByLabel("Sort")).toHaveValue("plot");
  await expect(cardTitles(page)).toHaveText(await expected({ purpose: "SALE" }, "plot"));

  await page.goto("/properties?purpose=SALE&sort=covered");
  await expect(cardTitles(page)).toHaveText(await expected({ purpose: "SALE" }, "covered"));

  // An old "Largest" link still works and means covered area
  await page.goto("/properties?purpose=SALE&sort=size");
  await expect(main(page).getByLabel("Sort")).toHaveValue("covered");

  // Apartments have no plot: only covered area is offered, and choosing Plot drops it
  await page.goto("/properties?type=APARTMENT&sort=covered");
  const sortOptions = main(page).getByLabel("Sort").locator("option");
  await expect(sortOptions).toHaveText(["Newest", "Price: high to low", "Price: low to high", "Largest covered area"]);
  await main(page).getByLabel("Type").selectOption("PLOT");
  await expect(page).toHaveURL(/type=PLOT/);
  await expect(page).not.toHaveURL(/sort=/);
  await expect(sortOptions).toHaveText(["Newest", "Price: high to low", "Price: low to high", "Largest plot"]);
});

test("rentals get monthly price steps", async ({ page }) => {
  await page.goto("/properties?purpose=RENT");
  await expect(main(page).getByLabel("Min price").locator("option")).toHaveText(["No min", "25,000", "50,000", "1 Lakh", "2 Lakh", "5 Lakh", "10 Lakh"]);
  await page.goto("/properties?purpose=SALE");
  await expect(main(page).getByLabel("Min price").locator("option").nth(1)).toHaveText("50 Lakh");
});
