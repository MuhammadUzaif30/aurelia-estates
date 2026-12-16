import { expect, test, type Page } from "@playwright/test";
import { AWS, createDraft, db, fixtureFile, formAlert, listKeys, signInAsAdmin, uid, uploadPhotos } from "./helpers";

// Agent and listing photos need LocalStack, so those tests are tagged @aws. Settings run
// in `core`. Agents without photos are covered by no-build-data.spec.ts in core.

test.describe.configure({ mode: "serial" });

const run = uid();
const NAME = `Hira Test ${run}`;
let agent: { id: string; slug: string };
let listing: { id: string; slug: string; title: string };
let savedSettings: Record<string, string>;

test.beforeAll(async () => {
  const { rows } = await db.query(`select key, value from "Setting" where key in ('phone','whatsapp','email','officeAddress')`);
  savedSettings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
});

test.afterAll(async () => {
  // Fallbacks if a test failed midway; the tests themselves clean up through the UI
  for (const [key, value] of Object.entries(savedSettings)) await db.query(`update "Setting" set value = $2 where key = $1`, [key, value]);
  if (listing) await db.query(`delete from "Property" where id = $1`, [listing.id]);
  if (agent) await db.query(`delete from "Agent" where id = $1`, [agent.id]);
});

const photo = (page: Page) => page.getByTestId("agent-photo");

test("create an agent, then upload, verify and replace their photo", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole("link", { name: "Agents" }).first().click();
  await page.getByRole("link", { name: "New agent" }).click();

  // Validation runs on the server; a bad phone is reported on its field
  await page.getByLabel("Name").fill(NAME);
  await page.getByLabel("Job title").fill("Associate Advisor");
  await page.getByLabel("Email").fill(`hira-${run}@aurelia.example`);
  await page.getByLabel("Phone").fill("12345");
  await page.getByLabel("Bio").fill("Hira handles family homes across F-6, F-7 and E-7.");
  await page.getByRole("button", { name: "Create agent" }).click();
  await expect(page.getByText(/Enter a Pakistani phone number/)).toBeVisible();

  await page.getByLabel("Phone").fill("0333-1234567");
  await page.getByRole("button", { name: "Create agent" }).click();
  await expect(page).toHaveURL(/\/admin\/agents\/[a-z0-9]+\?created=1$/);
  const id = page.url().match(/agents\/([a-z0-9]+)/)![1];
  await expect(page.getByLabel("URL")).toHaveValue(`hira-test-${run}`); // generated from the name
  await expect(page.getByLabel("Phone")).toHaveValue("+92 333 1234567"); // normalised
  agent = { id, slug: await page.getByLabel("URL").inputValue() };

  const input = page.getByLabel("Upload agent photo");
  await expect(input).toBeEnabled();
  await expect(photo(page).getByRole("img", { name: NAME })).toHaveText(`H${run[0].toUpperCase()}`); // monogram (first and last initials) without a photo

  // A text file named .jpg passes the browser but fails the server's check, and is deleted
  await input.setInputFiles(await fixtureFile("fake.jpg", Buffer.from("not really an image")));
  // A full presign, upload and verify round trip: allow for a cold server, as the success path does
  await expect(photo(page).getByRole("alert")).toContainText(/isn't a JPEG, PNG or WebP/, { timeout: 20_000 });
  await expect.poll(() => listKeys(`agents/${id}/`)).toHaveLength(0);

  await input.setInputFiles(await fixtureFile("hira.jpg", { width: 600, height: 800 }));
  await expect(photo(page).locator(`img[alt="${NAME}"]`)).toBeVisible({ timeout: 20_000 });
  const [first] = await listKeys(`agents/${id}/`);
  expect(first).toMatch(new RegExp(`^agents/${id}/[a-f0-9]{24}\\.jpg$`));

  // Replacing deletes the old object
  await expect(input).toBeEnabled();
  await input.setInputFiles(await fixtureFile("hira-2.webp", { width: 900, height: 1200, format: "webp" }));
  // Wait for the old object's deletion too: the new key can appear before the old one goes
  await expect.poll(() => listKeys(`agents/${id}/`), { timeout: 20_000 }).toEqual([expect.stringMatching(/\.webp$/)]);
  const { rows } = await db.query(`select "photoUrl" from "Agent" where id = $1`, [id]);
  expect(rows[0].photoUrl).toContain(".webp");
});

test("assign the agent to a listing and see them on the public agents pages", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  const title = `Agent Test Villa ${run}`;
  const draft = await createDraft(page, title);
  listing = { ...draft, title };
  await uploadPhotos(page, [await fixtureFile("villa.jpg", { width: 1600, height: 1000 })]);
  await page.getByLabel("Agent").selectOption({ label: NAME });
  await page.getByRole("button", { name: "Save and publish" }).click();
  await expect(page.getByText("Published. The listing is now live.")).toBeVisible();

  await page.goto("/agents");
  const card = page.getByRole("link").filter({ hasText: NAME });
  await expect(card).toBeVisible();
  await expect(card).toContainText("1 listing");
  await card.click();
  await expect(page).toHaveURL(`/agents/${agent.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
  await expect(page.getByText(title).first()).toBeVisible();

  await page.goto(`/properties/${listing.slug}`);
  await expect(page.getByRole("link", { name: new RegExp(NAME) })).toHaveAttribute("href", `/agents/${agent.slug}`);
});

test("edit settings and see the new phone and WhatsApp on the site", async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole("link", { name: "Settings" }).first().click();
  // The enquiry-alert note on the email field (the e2e server sets no ENQUIRY_NOTIFY_EMAIL)
  await expect(page.getByText("Shown on the site. Enquiry alerts are emailed here too.", { exact: false })).toBeVisible();

  await page.getByLabel("Phone").fill("+1 555 0100");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(formAlert(page)).toContainText("Please check the highlighted fields.");
  await expect(page.getByText(/Enter a Pakistani phone number/)).toBeVisible();

  await page.getByLabel("Phone").fill("051-7654321");
  await page.getByLabel("WhatsApp").fill("0333 7654321");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await expect(page.getByLabel("Phone")).toHaveValue("051-7654321");

  await page.goto("/contact");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "+92 51 7654321" })).toHaveAttribute("href", "tel:+92517654321");
  await expect(footer.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/923337654321");

  // Put the original details back through the same form
  await page.goto("/admin/settings");
  await page.getByLabel("Phone").fill(savedSettings.phone);
  await page.getByLabel("WhatsApp").fill(savedSettings.whatsapp);
  await page.getByLabel("Email").fill(savedSettings.email);
  await page.getByLabel("Office address").fill(savedSettings.officeAddress);
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
});

test("deleting an agent with listings leaves the listings live and unassigned", AWS, async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto(`/admin/agents/${agent.id}`);
  await expect(page.getByRole("region", { name: "Listings" })).toContainText(listing.title);

  let message = "";
  page.once("dialog", (d) => {
    message = d.message();
    d.accept();
  });
  await page.getByRole("button", { name: "Delete agent" }).click();
  await expect(page).toHaveURL(/\/admin\/agents\?deleted=1$/);
  expect(message).toContain("1 listing stays live but becomes unassigned");
  await expect(page.getByRole("status")).toContainText("1 listing is now unassigned");

  const { rows } = await db.query(`select published, "agentId" from "Property" where id = $1`, [listing.id]);
  expect(rows[0]).toEqual({ published: true, agentId: null });
  await expect.poll(() => listKeys(`agents/${agent.id}/`)).toHaveLength(0);

  await page.goto("/agents");
  await expect(page.getByText(NAME)).toHaveCount(0);
  await page.goto(`/properties/${listing.slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(listing.title);

  // Clean up the listing through the admin too
  await page.goto(`/admin/listings/${listing.id}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete listing" }).click();
  await expect(page).toHaveURL(/deleted=1/);
});

test("an agent whose photo can't load shows their initials, not an empty circle", async ({ page }) => {
  const tag = uid();
  const id = `e2eportrait${tag}`.replace(/[^a-z0-9]/g, "").slice(0, 30);
  // A CloudFront URL that doesn't exist: the image optimizer can't fetch it
  await db.query(
    `INSERT INTO "Agent" (id, slug, name, title, bio, email, phone, "photoUrl", position) VALUES ($1, $2, $3, 'Advisor', 'x', 'a@aurelia-estates.pk', '+92 300 1234567', $4, 99)`,
    [id, `zara-broken-${tag}`, `Zara ${tag} Broken`, `https://d111111abcdef8.cloudfront.net/agents/${id}/missing.jpg`],
  );
  try {
    await signInAsAdmin(page);
    await page.goto("/admin/agents");
    const row = page.getByRole("link", { name: new RegExp(`Zara ${tag} Broken`) });
    await expect(row.getByText("ZB", { exact: true })).toBeVisible({ timeout: 15_000 });
    // No portrait on the page is left as a broken image
    const broken = await page.$$eval("main img", (imgs) => (imgs as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth === 0).length);
    expect(broken).toBe(0);
  } finally {
    await db.query(`DELETE FROM "Agent" WHERE id = $1`, [id]);
  }
});
