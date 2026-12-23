import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { db, signInAsAdmin, uid } from "./helpers";

// Issue #9: what an admin saves shows on everyone else's very next load, also when a
// visitor was loading the same page during the save. `request` is that other visitor: no
// cookies and no client cache.

/** The page's own HTML, without the data scripts that repeat the content. */
async function visit(request: APIRequestContext, path: string) {
  const res = await request.get(path);
  expect(res.status(), path).toBe(200);
  return (await res.text()).replace(/<script\b[\s\S]*?<\/script>/g, "");
}

async function save(page: Page, form: string, field: string, value: string) {
  await page.goto(form);
  await page.locator(`input[name="${field}"]`).fill(value);
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith(form));
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await (await saved).finished();
}

test("other visitors see an admin's edit on their first load", async ({ page, request }) => {
  const { rows } = await db.query(
    `SELECT p.id, p.slug, p.title, a.id AS "agentId", a.slug AS "agentSlug", a.name AS "agentName"
     FROM "Property" p JOIN "Agent" a ON a.id = p."agentId"
     WHERE p.published AND p.featured AND p.status = 'AVAILABLE' ORDER BY p.slug LIMIT 1`,
  );
  const p = rows[0] as Record<"id" | "slug" | "title" | "agentId" | "agentSlug" | "agentName", string>;
  const listing = `/properties/${p.slug}`;
  const agent = `/agents/${p.agentSlug}`;
  const edits = [
    { form: `/admin/listings/${p.id}`, field: "title", base: p.title, own: listing, shownOn: [listing, "/properties", "/"] },
    { form: `/admin/agents/${p.agentId}`, field: "name", base: p.agentName, own: agent, shownOn: [agent, "/agents", listing] },
  ];
  await signInAsAdmin(page);

  const stale: string[] = [];
  try {
    for (let round = 1; round <= 3; round++) {
      for (const { form, field, base, own, shownOn } of edits) {
        // An edit nobody has looked at yet, so the page has to be rendered again…
        await save(page, form, field, `${base} ${uid()}`);
        // …and visitors who are loading it while the next edit is saved
        let saving = true;
        const visitors = [1, 2, 3].map(async () => {
          while (saving) await request.get(own);
        });
        const value = `${base} ${uid()}`;
        await save(page, form, field, value);
        saving = false;
        await Promise.all(visitors);
        for (const path of shownOn) if (!(await visit(request, path)).includes(value)) stale.push(`round ${round}: ${path} after changing the ${field}`);
      }
    }
  } finally {
    await db.query(`UPDATE "Property" SET title = $2 WHERE id = $1`, [p.id, p.title]);
    await db.query(`UPDATE "Agent" SET name = $2 WHERE id = $1`, [p.agentId, p.agentName]);
  }
  expect(stale).toEqual([]);
});
