import { expect, test } from "@playwright/test";
import { db, signInAsAdmin, uid } from "./helpers";

// Enquiry CRM: assignment, follow-ups and repeat contacts. No email involved, so it runs in core.

const pktToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

test("an enquiry is assigned and given a follow-up; repeats are linked, never merged", async ({ page }) => {
  const tag = uid();
  const [a, b, c] = ["a", "b", "c"].map((x) => `ce2ecrm${x}${tag}`.slice(0, 25));
  const insert = (id: string, name: string, email: string, phone: string, ageMinutes: number) =>
    db.query(
      `INSERT INTO "Enquiry" (id, name, email, phone, message, "emailStatus", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'CRM check', 'SENT', now() - make_interval(mins => $5), now())`,
      [id, name, email, phone, ageMinutes],
    );
  // The same person twice (email case and phone format differ), and a stranger with the same name
  await insert(a, `Crm Buyer ${tag}`, `crm.${tag}@example.com`, "0300 1234567", 1);
  await insert(b, `Crm Buyer ${tag}`, `CRM.${tag}@Example.com`, "+92 300-1234567", 60 * 24 * 3);
  await insert(c, `Crm Buyer ${tag}`, `other.${tag}@example.com`, "0333 7654321", 5);
  const agent = (await db.query(`SELECT id, name FROM "Agent" ORDER BY position LIMIT 1`)).rows[0];

  try {
    await signInAsAdmin(page);
    await page.goto(`/admin/enquiries?id=${a}`);
    const panel = page.getByRole("article");
    await expect(panel.getByRole("link", { name: "Call" })).toHaveAttribute("href", "tel:03001234567");
    await expect(panel.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/923001234567");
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
    expect(rows.find((r) => r.id === b)).toMatchObject({ email: `CRM.${tag}@Example.com`, phone: "+92 300-1234567" });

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
