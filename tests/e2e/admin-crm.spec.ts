import { expect, test } from "@playwright/test";
import { db, signInAsAdmin, uid } from "./helpers";

// Enquiry CRM: assignment, follow-ups and repeat contacts. No email involved, so it runs in core.

const pktToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

test("an enquiry is assigned and given a follow-up; repeats are linked, never merged", async ({ page }) => {
  const tag = uid();
  // Numbers no other test uses, so only this test's rows count as the same person
  const n = String(Date.now()).slice(-7);
  const [a, b, c] = ["a", "b", "c"].map((x) => `ce2ecrm${x}${tag}`.slice(0, 25));
  const insert = (id: string, name: string, email: string, phone: string, ageMinutes: number) =>
    db.query(
      `INSERT INTO "Enquiry" (id, name, email, phone, message, "emailStatus", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'CRM check', 'SENT', now() - make_interval(mins => $5), now())`,
      [id, name, email, phone, ageMinutes],
    );
  // The same person twice (email case and phone format differ), and a stranger with the same name
  await insert(a, `Crm Buyer ${tag}`, `crm.${tag}@example.com`, `0312 ${n}`, 1);
  await insert(b, `Crm Buyer ${tag}`, `CRM.${tag}@Example.com`, `+92 312-${n}`, 60 * 24 * 3);
  await insert(c, `Crm Buyer ${tag}`, `other.${tag}@example.com`, `0345 ${n}`, 5);
  const agent = (await db.query(`SELECT id, name FROM "Agent" ORDER BY position LIMIT 1`)).rows[0];

  try {
    await signInAsAdmin(page);
    await page.goto(`/admin/enquiries?id=${a}`);
    const panel = page.getByRole("article");
    await expect(panel.getByRole("link", { name: "Call" })).toHaveAttribute("href", `tel:0312${n}`);
    await expect(panel.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", `https://wa.me/92312${n}`);
    await expect(panel.getByRole("link", { name: "Email" })).toHaveAttribute("href", /^mailto:/);

    const related = panel.getByRole("region", { name: /Other enquiries from this person \(1\)/ });
    await expect(related.getByRole("link")).toHaveCount(1);

    await panel.getByLabel("Assigned to").selectOption(agent.id);
    await panel.getByLabel("Follow up on").fill(pktToday());
    await panel.getByRole("button", { name: "Save" }).click();
    await expect(panel.getByText("Saved.")).toBeVisible();

    await page.reload();
    await expect(panel.getByLabel("Assigned to")).toHaveValue(agent.id);
    await expect(panel.getByLabel("Follow up on")).toHaveValue(pktToday());
    await expect(panel.getByText("Due today")).toBeVisible();
    const row = (await db.query(`SELECT "assignedAgentId", to_char(("followUpAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS day FROM "Enquiry" WHERE id = $1`, [a])).rows[0];
    expect(row).toEqual({ assignedAgentId: agent.id, day: pktToday() });

    // The due filter (what the dashboard links to) shows it, and not the others
    await page.goto(`/admin/enquiries?follow=due&q=${encodeURIComponent(`Crm Buyer ${tag}`)}`);
    const list = page.getByRole("region", { name: "Enquiries" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toContainText("Follow up today");
    await expect(list).toContainText(agent.name);

    // The repeat opens as its own enquiry; all three still exist, unchanged
    await page.goto(`/admin/enquiries?id=${a}`);
    await related.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`id=${b}`));
    await expect(panel.getByRole("region", { name: /Other enquiries from this person \(1\)/ })).toBeVisible();
    const { rows } = await db.query(`SELECT id, email, phone FROM "Enquiry" WHERE id = ANY($1) ORDER BY id`, [[a, b, c]]);
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.id === b)).toMatchObject({ email: `CRM.${tag}@Example.com`, phone: `+92 312-${n}` });

    // Clearing the follow-up removes it
    await page.goto(`/admin/enquiries?id=${a}`);
    await panel.getByLabel("Follow up on").fill("");
    await panel.getByRole("button", { name: "Save" }).click();
    await expect(panel.getByText("Saved.")).toBeVisible();
    expect((await db.query(`SELECT "followUpAt" FROM "Enquiry" WHERE id = $1`, [a])).rows[0].followUpAt).toBeNull();
  } finally {
    await db.query(`DELETE FROM "Enquiry" WHERE id = ANY($1)`, [[a, b, c]]);
  }
});

test("the dashboard lists due follow-ups and day-old new leads, and badges every recent enquiry", async ({ page }) => {
  const tag = uid();
  const [due, overdue, later, closed, stale] = ["d", "o", "l", "c", "s"].map((x) => `ce2edash${x}${tag}`.slice(0, 25));
  const day = (offsetDays: number) => {
    const d = new Date(Date.now() + offsetDays * 86_400_000);
    const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(d);
    return `${ymd}T09:00:00+05:00`;
  };
  const insert = (id: string, name: string, status: string, followUp: string | null, ageHours = 1) =>
    db.query(
      `INSERT INTO "Enquiry" (id, name, email, phone, message, status, "emailStatus", "followUpAt", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, '0399 0000001', 'Dashboard check', $4, 'SENT', $5, now() - make_interval(hours => $6), now())`,
      [id, name, `${id}@example.com`, status, followUp, ageHours],
    );
  await insert(due, `Due Today ${tag}`, "CONTACTED", day(0));
  await insert(overdue, `Overdue ${tag}`, "VIEWING_SCHEDULED", day(-3));
  await insert(later, `Later ${tag}`, "CONTACTED", day(5));
  await insert(closed, `Closed ${tag}`, "CLOSED_LOST", day(-1)); // closed: never due
  await insert(stale, `Stale New ${tag}`, "NEW", null, 30);
  try {
    await signInAsAdmin(page);
    await page.goto("/admin");
    const followUps = page.getByRole("region", { name: /follow-ups? (is|are) due/ });
    await expect(followUps).toContainText(`Due Today ${tag}`);
    await expect(followUps).toContainText(`Overdue ${tag}`);
    await expect(followUps).not.toContainText(`Later ${tag}`);
    await expect(followUps).not.toContainText(`Closed ${tag}`);
    await expect(followUps.getByRole("listitem").filter({ hasText: `Overdue ${tag}` })).toContainText("Overdue");
    await expect(page.getByText(/new leads? (has|have) waited more than a day/)).toBeVisible();

    // Every recent enquiry shows its status
    const recent = page.getByRole("heading", { name: "Latest enquiries" }).locator("..").getByRole("listitem");
    await expect(recent.filter({ hasText: `Closed ${tag}` })).toContainText("Closed lost");
    await expect(recent.filter({ hasText: `Later ${tag}` })).toContainText("Contacted");

    // A due item opens the enquiry, inside the due list
    await followUps.getByRole("link", { name: `Overdue ${tag}` }).click();
    await expect(page).toHaveURL(new RegExp(`follow=due&id=${overdue}`));
    await expect(page.getByRole("article").getByRole("heading", { name: `Overdue ${tag}` })).toBeVisible();

    await page.goto("/admin");
    await page.getByRole("link", { name: "Drafts" }).click();
    await expect(page).toHaveURL(/\/admin\/listings\?visibility=draft$/);
  } finally {
    await db.query(`DELETE FROM "Enquiry" WHERE id = ANY($1)`, [[due, overdue, later, closed, stale]]);
  }
});
