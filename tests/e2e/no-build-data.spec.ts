import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createDraft, db, insertPhoto, signInAsAdmin, uid } from "./helpers";

// `next build` never reads the database (src/lib/build-guard.ts): content renders on the
// first request and is cached at runtime. These tests check both halves of that.

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? htmlFiles(full) : name.endsWith(".html") ? [full] : [];
  });
}

/**
 * A signed-out visitor in a fresh browser session. Reduced motion skips the first-visit
 * intro, which otherwise holds the hero heading back for about 4.5 s in every new session.
 */
async function anonymousVisitor(page: Page) {
  const context = await page.context().browser()!.newContext({ reducedMotion: "reduce" });
  return context.newPage();
}

test("the prerendered build output contains no database content", async () => {
  const { rows: listings } = await db.query<{ title: string }>(`SELECT title FROM "Property" WHERE published`);
  const { rows: agents } = await db.query<{ name: string }>(`SELECT name FROM "Agent"`);
  const { rows: settings } = await db.query<{ value: string }>(`SELECT value FROM "Setting" WHERE key IN ('phone', 'officeAddress')`);
  const needles = [...listings.map((r) => r.title), ...agents.map((r) => r.name), ...settings.map((r) => r.value)].filter(
    (s) => s && s.length > 5,
  );
  expect(needles.length, "the seed has content to look for").toBeGreaterThan(5);

  // Build-time prerenders live under .next/server/app (runtime renders go to route-cache)
  const files = htmlFiles(path.join(process.cwd(), ".next/server/app"));
  expect(files.length, "the build produced prerendered pages").toBeGreaterThan(5);
  for (const file of files) {
    const html = readFileSync(file, "utf8");
    for (const needle of needles) expect(html.includes(needle), `${path.relative(process.cwd(), file)} contains "${needle}"`).toBe(false);
  }
});

test("a listing published after the build renders on its first visit", async ({ page }) => {
  const title = `E2E After Build ${uid()}`;
  await signInAsAdmin(page);
  const { id, slug } = await createDraft(page, title);
  try {
    await insertPhoto(id);
    await page.reload();
    await page.getByRole("button", { name: "Save and publish" }).click();
    await expect(page.getByText("Published. The listing is now live.")).toBeVisible();

    const visitor = await anonymousVisitor(page);
    const res = await visitor.goto(`/properties/${slug}`);
    expect(res?.status()).toBe(200);
    await expect(visitor.getByRole("heading", { level: 1 })).toContainText(title);
    await visitor.goto("/properties");
    await expect(visitor.getByRole("heading", { level: 3, name: title }).filter({ visible: true })).toBeVisible();
    await visitor.context().close();
  } finally {
    await db.query(`DELETE FROM "Property" WHERE id = $1`, [id]);
  }
});

test("an advisor added after the build appears at once, and 404s once deleted", async ({ page }) => {
  const run = uid();
  const name = `Core Advisor ${run}`;
  await signInAsAdmin(page);
  await page.goto("/admin/agents/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Job title").fill("Associate Advisor");
  await page.getByLabel("Email").fill(`core-${run}@aurelia.example`);
  await page.getByLabel("Phone").fill("0333-7654321");
  await page.getByLabel("Bio").fill("Covers apartments across F-11 and Gulberg Greens.");
  await page.getByRole("button", { name: "Create agent" }).click();
  await expect(page).toHaveURL(/\/admin\/agents\/[a-z0-9]+\?created=1$/);
  await expect(page.getByLabel("Phone")).toHaveValue("+92 333 7654321"); // normalised
  const slug = await page.getByLabel("URL").inputValue();
  const id = page.url().match(/agents\/([a-z0-9]+)/)![1];

  try {
    const visitor = await anonymousVisitor(page);
    await visitor.goto("/agents");
    await expect(visitor.getByRole("heading", { level: 2, name })).toBeVisible();
    const res = await visitor.goto(`/agents/${slug}`);
    expect(res?.status()).toBe(200);
    await expect(visitor.getByRole("heading", { level: 1, name })).toBeVisible();

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete agent" }).click();
    // deleted=<listings unassigned>; this advisor had none
    await expect(page).toHaveURL(/\/admin\/agents\?deleted=0$/);
    expect((await visitor.goto(`/agents/${slug}`))?.status()).toBe(404);
    await visitor.context().close();
  } finally {
    await db.query(`DELETE FROM "Agent" WHERE id = $1`, [id]);
  }
});
