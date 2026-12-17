import { expect, test, type Page } from "@playwright/test";
import { AWS, db, signInAsAdmin, uid, withFreshIp } from "./helpers";

// Every test here checks SES email (LocalStack), so all are tagged @aws. The enquiry form,
// honeypot, rate limit and inbox without email run in `core` (enquiry.spec.ts).

const SES = "http://localhost:4566/_aws/ses";
const NOTIFY = process.env.ENQUIRY_NOTIFY_EMAIL || "hello@aurelia.example";
const XSS = `<script>window.__pwned = 1</script><img src=x onerror="window.__pwned=2">`;

type SesMessage = {
  Id: string;
  Destination: { ToAddresses: string[] };
  Subject: string;
  Body: { text_part?: string; html_part?: string };
};

async function sesMessages(): Promise<SesMessage[]> {
  const res = await fetch(SES);
  expect(res.ok, "LocalStack SES is reachable (npm run aws:up)").toBe(true);
  return ((await res.json()) as { messages: SesMessage[] }).messages;
}

const to = (address: string) => (m: SesMessage) => m.Destination.ToAddresses.includes(address);

/** A published listing for sale, restored to its original status afterwards. */
let listing: { id: string; slug: string; title: string; status: string };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const { rows } = await db.query(
    `select id, slug, title, status from "Property" where published and purpose = 'SALE' and status = 'AVAILABLE' order by "createdAt" limit 1`,
  );
  listing = rows[0];
  expect(listing, "the seed has an available listing for sale").toBeTruthy();
});

test.afterAll(async () => {
  await db.query(`update "Property" set status = $2 where id = $1`, [listing.id, listing.status]);
});

async function submitEnquiry(page: Page, fields: { name: string; email: string; message: string }, honeypot?: string) {
  await withFreshIp(page);
  await page.goto(`/properties/${listing.slug}`);
  const form = page.locator("form[data-hydrated]").filter({ has: page.getByLabel("Full name") });
  await expect(form).toBeVisible();
  await form.getByLabel("Full name").fill(fields.name);
  await form.getByLabel("Email").fill(fields.email);
  await form.getByLabel("Phone").fill("0300 1234567");
  await form.getByLabel("Message").fill(fields.message);
  if (honeypot) await form.locator('input[name="company"]').fill(honeypot);
  await form.getByRole("button", { name: "Send enquiry" }).click();
  await expect(page.getByText(/^Thank you, /)).toBeVisible();
}

const emailStatus = async (email: string) =>
  (await db.query(`select "emailStatus" from "Enquiry" where email = $1 order by "createdAt" desc limit 1`, [email])).rows[0]?.emailStatus;

test("an enquiry emails the team and auto-replies, with buyer input escaped", AWS, async ({ page }) => {
  const email = `e2e-${uid()}@example.com`;
  const marker = uid();
  await submitEnquiry(page, { name: "Eve Tester", email: email.toUpperCase(), message: `Viewing please ${marker}\n${XSS}` });

  // Sent in after(), once the response is out
  await expect.poll(() => emailStatus(email), { timeout: 15_000 }).toBe("SENT");

  // The auto-reply follows the alert in the same after() task
  await expect.poll(async () => (await sesMessages()).filter(to(email)).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const messages = await sesMessages();
  const alert = messages.find((m) => to(NOTIFY)(m) && m.Body.text_part?.includes(marker));
  expect(alert, "admin alert was sent").toBeTruthy();
  expect(alert!.Subject).toContain(listing.title);
  expect(alert!.Body.text_part).toContain(XSS); // plain text, never rendered
  expect(alert!.Body.html_part).toContain("&lt;script&gt;window.__pwned = 1&lt;/script&gt;");
  expect(alert!.Body.html_part).not.toContain("<script>");
  expect(alert!.Body.html_part).not.toContain("<img src=x");

  const replies = messages.filter(to(email));
  expect(replies, "one auto-reply to the buyer").toHaveLength(1);
  expect(replies[0].Body.text_part).toContain("Dear Eve,");
  expect(replies[0].Body.html_part).not.toContain(marker); // the buyer's message isn't echoed back
});

test("a second enquiry within the hour alerts the team but sends no second auto-reply", AWS, async ({ page }) => {
  const email = `e2e-${uid()}@example.com`;
  await submitEnquiry(page, { name: "Sam Repeat", email, message: "First enquiry, about a viewing" });
  await expect.poll(() => emailStatus(email), { timeout: 15_000 }).toBe("SENT");
  await submitEnquiry(page, { name: "Sam Repeat", email, message: "Second enquiry, same address" });
  await expect
    .poll(async () => (await db.query(`select count(*)::int as n from "Enquiry" where email = $1 and "emailStatus" = 'SENT'`, [email])).rows[0].n, {
      timeout: 15_000,
    })
    .toBe(2);

  const messages = await sesMessages();
  expect(messages.filter(to(email))).toHaveLength(1);
});

test("the honeypot stops the enquiry and sends nothing", AWS, async ({ page }) => {
  const email = `e2e-${uid()}@example.com`;
  await submitEnquiry(page, { name: "Bot", email, message: "Buy cheap things" }, "Acme Ltd");
  await page.waitForTimeout(1500); // give any (wrongly) scheduled send a chance to happen
  expect((await db.query(`select count(*)::int as n from "Enquiry" where email = $1`, [email])).rows[0].n).toBe(0);
  expect((await sesMessages()).filter(to(email))).toHaveLength(0);
});

test("the admin finds the enquiry, updates its status and notes, and marks the listing sold", AWS, async ({ page }) => {
  const email = `e2e-${uid()}@example.com`;
  await submitEnquiry(page, { name: "Nadia Buyer", email, message: `Interested. ${XSS}` });
  await expect.poll(() => emailStatus(email), { timeout: 15_000 }).toBe("SENT");

  await signInAsAdmin(page);
  await page.getByRole("link", { name: "Enquiries" }).first().click();
  await expect(page.getByRole("heading", { name: "Enquiries", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /New \d+/ })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search enquiries" }).fill(email);
  await page.getByRole("button", { name: "Search" }).click();
  const results = page.getByRole("region", { name: "Enquiries", exact: true }).getByRole("listitem");
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText("Nadia Buyer");
  await expect(results.first()).toContainText(listing.title);
  await expect(results.first()).toContainText("New");
  await results.first().getByRole("link").click();

  const detail = page.getByRole("article", { name: "Nadia Buyer" });
  await expect(detail).toBeVisible();
  // The message is shown as text, not markup
  await expect(detail.getByTestId("enquiry-message")).toContainText("<script>window.__pwned = 1</script>");
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  // The address and number are shown as text; the actions are buttons
  await expect(detail).toContainText(`${email} · 0300 1234567`);
  await expect(detail.getByRole("link", { name: "Email" })).toHaveAttribute("href", new RegExp(`^mailto:${email}`));
  await expect(detail.getByRole("link", { name: "Call" })).toHaveAttribute("href", "tel:03001234567");
  await expect(detail.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/923001234567");
  await expect(detail.getByText("Emailed")).toBeVisible();

  await detail.getByLabel("Status").selectOption("VIEWING_SCHEDULED");
  await detail.getByLabel("Notes").fill("Viewing booked for Saturday 11am.");
  await detail.getByRole("button", { name: "Save" }).click();
  await expect(detail.getByText("Saved.")).toBeVisible();

  await page.reload();
  const reloaded = page.getByRole("article", { name: "Nadia Buyer" });
  await expect(reloaded.getByLabel("Status")).toHaveValue("VIEWING_SCHEDULED");
  await expect(reloaded.getByLabel("Notes")).toHaveValue("Viewing booked for Saturday 11am.");
  await expect(results.first()).toContainText("Viewing scheduled");

  // Close the deal from the enquiry: the public page shows the Sold ribbon straight away
  page.once("dialog", (d) => d.accept());
  await reloaded.getByTestId("deal-status").getByRole("button", { name: "Mark as sold" }).click();
  await expect(reloaded.getByTestId("deal-status")).toContainText("Listing status: Sold");

  const site = await page.context().newPage();
  // The very first load must show it: availability is read fresh on every request (issue #9)
  await site.goto(`/properties/${listing.slug}`);
  await expect(site.locator("main").getByText("Sold", { exact: true }).first()).toBeVisible();
  // Scoped to <main>: while streaming, React briefly holds a second, hidden copy of the
  // panel outside it before swapping it in
  await expect(site.locator("main").getByText("This home has found its owner.")).toBeVisible();

  await reloaded.getByTestId("deal-status").getByRole("button", { name: "Mark as available again" }).click();
  await expect(reloaded.getByTestId("deal-status")).toContainText("Listing status: Available");
  await site.reload();
  await expect(site.locator("main").getByText("For sale", { exact: true }).first()).toBeVisible();
  await expect(site.locator("main").getByText("Arrange a private viewing")).toBeVisible();
  await site.close();
});

test("a failed alert is flagged in the inbox and can be retried", AWS, async ({ page }) => {
  const email = `e2e-${uid()}@example.com`;
  await submitEnquiry(page, { name: "Omar Failed", email, message: "Please call me back" });
  await expect.poll(() => emailStatus(email), { timeout: 15_000 }).toBe("SENT");
  // Simulate an SES outage on this lead
  await db.query(`update "Enquiry" set "emailStatus" = 'FAILED', "emailError" = 'Throttling: Maximum sending rate exceeded.' where email = $1`, [email]);

  await signInAsAdmin(page);
  await page.goto(`/admin/enquiries?q=${encodeURIComponent(email)}`);
  await expect(page.getByText(/got no team alert email/)).toBeVisible();
  const row = page.getByRole("region", { name: "Enquiries", exact: true }).getByRole("listitem").first();
  await expect(row).toContainText("Email failed");
  await row.getByRole("link").click();

  const detail = page.getByRole("article", { name: "Omar Failed" });
  await expect(detail.getByText("Throttling: Maximum sending rate exceeded.")).toBeVisible();
  await detail.getByRole("button", { name: "Retry email" }).click();
  await expect(detail.getByText("Emailed")).toBeVisible();
  await expect(row).not.toContainText("Email failed");
  expect(await emailStatus(email)).toBe("SENT");
});

test("two simultaneous retries of a failed alert send it exactly once", AWS, async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = `e2e-${uid()}@example.com`;
  await submitEnquiry(page, { name: "Rami Twice", email, message: "Please call me" });
  await expect.poll(() => emailStatus(email), { timeout: 15_000 }).toBe("SENT");
  const alertsFor = async () => (await sesMessages()).filter((m) => to(NOTIFY)(m) && (m.Body.text_part ?? "").includes(email)).length;
  const before = await alertsFor();
  await db.query(`update "Enquiry" set "emailStatus" = 'FAILED', "emailError" = 'Throttling' where email = $1`, [email]);
  const { rows } = await db.query(`select id from "Enquiry" where email = $1`, [email]);

  await signInAsAdmin(page);
  const second = await context.newPage();
  const retry = (p: Page) => p.getByRole("article", { name: "Rami Twice" }).getByRole("button", { name: "Retry email" });
  for (const p of [page, second]) {
    await p.goto(`/admin/enquiries?id=${rows[0].id}`);
    await expect(retry(p)).toBeVisible();
  }
  await Promise.all([retry(page).click(), retry(second).click()]);

  await expect.poll(() => emailStatus(email), { timeout: 15_000 }).toBe("SENT");
  // Give a second send time to show up if one had slipped through
  await page.waitForTimeout(1500);
  expect(await alertsFor()).toBe(before + 1);
  await context.close();
});
