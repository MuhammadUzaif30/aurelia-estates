import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { THEME_STORAGE_KEY, THEMES } from "../../src/lib/theme";
import { A11Y, db, signInAsAdmin } from "./helpers";

// axe-core scans against WCAG 2.2 A and AA, in both themes. Tagged @a11y, so they run at
// desktop size (core, full) and again on a phone (mobile). Any violation fails the test,
// listing each rule, its impact and the offending elements.

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test.use({ reducedMotion: "reduce" }); // no intro or reveal animations mid-scan

let listingSlug: string;
let agentSlug: string;
let listingId: string;

test.beforeAll(async () => {
  const listing = await db.query(`SELECT id, slug FROM "Property" WHERE published ORDER BY "createdAt" LIMIT 1`);
  const agent = await db.query(`SELECT slug FROM "Agent" ORDER BY slug LIMIT 1`);
  [{ id: listingId, slug: listingSlug }] = listing.rows;
  [{ slug: agentSlug }] = agent.rows;
});

async function expectNoViolations(page: Page, what: string) {
  await expect(page.locator("main")).toBeVisible();
  // Price pins sit where the homes are, so neighbours can crowd each other: WCAG 2.5.8's
  // "essential" exception, and every pin's home is also a full-size link in the grid view.
  // So target size is checked everywhere except map markers; every other rule checks them.
  const all = await new AxeBuilder({ page }).withTags(WCAG).disableRules(["target-size"]).analyze();
  const targets = await new AxeBuilder({ page }).withRules(["target-size"]).exclude(".maplibregl-marker").analyze();
  const violations = [...all.violations, ...targets.violations];
  const report = violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map((n) => `    ${n.target.join(" ")}: ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`).join("\n")}`,
  );
  expect(report, `${what}: accessibility violations`).toEqual([]);
}

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_STORAGE_KEY, theme] as const);
    });

    test("public pages have no WCAG 2.2 AA violations", A11Y, async ({ page }) => {
      const pages = ["/", "/properties", `/properties/${listingSlug}`, "/agents", `/agents/${agentSlug}`, "/about", "/contact"];
      for (const path of pages) {
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expectNoViolations(page, `${theme} ${path}`);
      }
    });

    test("the map view, the 404 page and the login page have no violations", A11Y, async ({ page }) => {
      await page.goto("/properties?view=map");
      await expect(page.locator(".maplibregl-marker").first()).toBeAttached({ timeout: 15_000 });
      await expectNoViolations(page, `${theme} map view`);

      await page.goto("/properties/no-such-home");
      await expectNoViolations(page, `${theme} 404`);

      await page.goto("/admin/login");
      await expectNoViolations(page, `${theme} admin login`);
    });

    test("the main admin screens have no violations", A11Y, async ({ page }) => {
      await signInAsAdmin(page);
      for (const path of ["/admin", "/admin/listings", `/admin/listings/${listingId}`, "/admin/enquiries", "/admin/agents", "/admin/settings"]) {
        await page.goto(path);
        await expectNoViolations(page, `${theme} ${path}`);
      }
    });
  });
}
