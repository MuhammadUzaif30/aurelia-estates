import { expect, test, type Page } from "@playwright/test";
import { saltedHash } from "../../src/lib/ip";
import { db, signInAsAdmin, uid, withFreshIp } from "./helpers";

// The enquiry path from a listing page, without email: SES is covered by the @aws tests in
// admin-enquiries.spec.ts. Runs in `core` (no LocalStack); the alert email then simply
// fails in the background, which never affects the buyer's submission.

let listing: { id: string; slug: string; title: string };

test.beforeAll(async () => {
  const { rows } = await db.query(
    `SELECT id, slug, title FROM "Property" WHERE published AND status = 'AVAILABLE' ORDER BY "createdAt" LIMIT 1`,
  );
  listing = rows[0];
  expect(listing, "the seed has an available listing").toBeTruthy();
});

const enquiryForm = (page: Page) => page.locator("form[data-hydrated]").filter({ has: page.getByLabel("Full name") });

async function openForm(page: Page) {
  await page.goto(`/properties/${listing.slug}`);
  const form = enquiryForm(page);
  await expect(form).toBeVisible();
  return form;
}

async function fill(page: Page, f: { name: string; email: string; phone?: string; message: string }) {
  const form = enquiryForm(page);
  await form.getByLabel("Full name").fill(f.name);
  await form.getByLabel("Email").fill(f.email);
  await form.getByLabel("Phone").fill(f.phone ?? "0300 1234567");
  await form.getByLabel("Message").fill(f.message);
  await form.getByRole("button", { name: "Send enquiry" }).click();
}

const enquiriesFor = async (email: string) =>
  (await db.query(`SELECT status, "propertyId", name FROM "Enquiry" WHERE email = $1`, [email])).rows;

test("server-side validation reports each field and stores nothing", async ({ page }) => {
  await withFreshIp(page);
  const email = `e2e-${uid()}@example.com`;
  const form = await openForm(page);
  // Values the browser accepts but the server's rules reject
  await fill(page, { name: "A", email, phone: "call-me-maybe", message: "Hi" });

  await expect(form.getByText("Please tell us your name")).toBeVisible();
  await expect(form.getByText("Digits, spaces and + only")).toBeVisible();
  await expect(form.getByText("Add a short message")).toBeVisible();
  await expect(form.getByLabel("Full name")).toHaveAttribute("aria-invalid", "true");
  expect(await enquiriesFor(email)).toHaveLength(0);
});

test("a valid enquiry is thanked, stored as NEW, and handled in the admin inbox", async ({ page }) => {
  await withFreshIp(page);
  const email = `e2e-${uid()}@example.com`;
  await openForm(page);
  await fill(page, { name: "Sana Core", email, message: "Is the garden south facing?" });
  await expect(page.getByText("Thank you, Sana.")).toBeVisible();

  const rows = await enquiriesFor(email);
  expect(rows).toEqual([{ status: "NEW", propertyId: listing.id, name: "Sana Core" }]);

  await signInAsAdmin(page);
  await page.goto(`/admin/enquiries?q=${encodeURIComponent(email)}`);
  const row = page.getByRole("region", { name: "Enquiries" }).getByRole("listitem");
  await expect(row).toHaveCount(1);
  await expect(row.first()).toContainText("Sana Core");
  await expect(row.first()).toContainText(listing.title);
  await row.first().getByRole("link").click();

  const detail = page.getByRole("article", { name: "Sana Core" });
  await expect(detail.getByTestId("enquiry-message")).toContainText("Is the garden south facing?");
  await detail.getByLabel("Status").selectOption("CONTACTED");
  await detail.getByLabel("Notes").fill("Called back, sending the plot survey.");
  await detail.getByRole("button", { name: "Save" }).click();
  await expect(detail.getByText("Saved.")).toBeVisible();
  expect((await enquiriesFor(email))[0].status).toBe("CONTACTED");
});

test("the honeypot thanks the bot and stores nothing", async ({ page }) => {
  await withFreshIp(page);
  const email = `e2e-${uid()}@example.com`;
  const form = await openForm(page);
  await form.locator('input[name="company"]').fill("Acme Ltd", { force: true });
  await fill(page, { name: "Spam Bot", email, message: "Cheap followers here" });
  await expect(page.getByText(/^Thank you, /)).toBeVisible();
  expect(await enquiriesFor(email)).toHaveLength(0);
});

test("one IP can send at most 5 enquiries an hour", async ({ page }) => {
  const ip = await withFreshIp(page);
  const ipHash = saltedHash(ip, process.env.IP_HASH_SALT || "local-dev-salt");
  // Five recent enquiries from this IP already
  for (let i = 0; i < 5; i++) {
    await db.query(
      `INSERT INTO "Enquiry" (id, name, email, phone, message, "ipHash", "updatedAt") VALUES ($1, 'Earlier', $2, '0300 1234567', 'Earlier enquiry', $3, now())`,
      [`e2eenq${uid()}`, `e2e-earlier-${uid()}@example.com`, ipHash],
    );
  }
  const email = `e2e-${uid()}@example.com`;
  try {
    const form = await openForm(page);
    await fill(page, { name: "Sixth Try", email, message: "One more question please" });
    await expect(form.getByRole("alert")).toContainText("You've sent several enquiries already");
    expect(await enquiriesFor(email)).toHaveLength(0);
  } finally {
    await db.query(`DELETE FROM "Enquiry" WHERE "ipHash" = $1`, [ipHash]);
  }
});

test("the inbox lists newest first and the dashboard shows Pakistan time", async ({ page }) => {
  const tag = uid();
  const id = (n: string) => `e2eorder${tag}${n}`.replace(/[^a-z0-9]/g, "").padEnd(24, "0").slice(0, 32);
  // An older NEW lead and a newer one already contacted: the newer one must come first.
  // The newer one is far in the future so it is also the dashboard's latest enquiry.
  await db.query(
    `INSERT INTO "Enquiry" (id, name, email, phone, message, status, "emailStatus", "createdAt", "updatedAt") VALUES
       ($1, $3, $4, '0300 1234567', 'Older', 'NEW', 'SENT', '2026-12-16T10:00:00Z', now()),
       ($2, $5, $4, '0300 1234567', 'Newer', 'CONTACTED', 'SENT', '2099-12-16T18:37:00Z', now())`,
    [id("a"), id("b"), `Older ${tag}`, `e2e-${tag}@example.com`, `Newer ${tag}`],
  );
  try {
    await signInAsAdmin(page);
    // 18:37 UTC is 23:37 in Islamabad, on the dashboard as in the inbox
    const latest = page.getByRole("link", { name: new RegExp(`Newer ${tag}`) });
    await expect(latest).toContainText("16 Dec, 23:37");

    await page.goto(`/admin/enquiries?q=${encodeURIComponent(`e2e-${tag}@example.com`)}`);
    const rows = page.getByRole("region", { name: "Enquiries" }).getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText(`Newer ${tag}`);
    await expect(rows.nth(0)).toContainText("16 Dec, 23:37");
    await expect(rows.nth(1)).toContainText(`Older ${tag}`);
  } finally {
    await db.query(`DELETE FROM "Enquiry" WHERE id = ANY($1)`, [[id("a"), id("b")]]);
  }
});
