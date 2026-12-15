import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { hashPassword, verifyPassword } from "../../src/lib/password";
import { db, formAlert, signIn, uid, withFreshIp } from "./helpers";

// A throwaway admin, so changing passwords never touches the seeded account other specs use.
test.describe.configure({ mode: "serial" });

const EMAIL = `e2e-account-${uid()}@aurelia.local`;
const FIRST = "Tr4m-Mango-Pine";
const SECOND = "River-Lamp-Copper-9";

test.beforeAll(async () => {
  await db.query(
    `insert into "AdminUser"(id, email, name, "passwordHash") values ($1, $2, 'E2E Account', $3)`,
    [`e2eacct${randomBytes(8).toString("hex")}`, EMAIL, await hashPassword(FIRST)],
  );
});

test.afterAll(async () => {
  await db.query(`delete from "AdminUser" where email = $1`, [EMAIL]);
});

async function signedIn(browser: Browser, password: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await withFreshIp(page);
  await signIn(page, EMAIL, password);
  await expect(page).toHaveURL(/\/admin$/);
  return page;
}

async function submitChange(page: Page, current: string, next: string, confirm = next) {
  await page.getByLabel("Current password").fill(current);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Confirm new password").fill(confirm);
  await page.getByRole("button", { name: "Change password" }).click();
}

test("a wrong current password or a weak new one is rejected", async ({ browser }) => {
  const page = await signedIn(browser, FIRST);
  await page.getByRole("link", { name: "Account" }).first().click();
  await expect(page.getByRole("heading", { name: "Change password" })).toBeVisible();

  await submitChange(page, "Not-My-Password-1", SECOND);
  await expect(formAlert(page)).toContainText("Please check the highlighted fields.");
  await expect(page.getByText("That isn't your current password.")).toBeVisible();
  await expect(page.getByLabel("New password", { exact: true })).toHaveValue(SECOND); // kept for a retry

  await submitChange(page, FIRST, "weakpassword");
  await expect(page.getByText(/Mix at least three of/)).toBeVisible();
  await submitChange(page, FIRST, SECOND, `${SECOND}x`);
  await expect(page.getByText("The passwords don't match.")).toBeVisible();

  // Nothing changed: the original password still signs in
  const again = await signedIn(browser, FIRST);
  await again.context().close();
  await page.context().close();
});

test("changing the password signs out other sessions and keeps this one", async ({ browser }) => {
  const mine = await signedIn(browser, FIRST);
  const other = await signedIn(browser, FIRST);
  await expect(other.getByRole("heading", { level: 1 })).toBeVisible();

  await mine.goto("/admin/account");
  await submitChange(mine, FIRST, SECOND);
  await expect(mine.getByRole("status").filter({ hasText: "Password changed" })).toBeVisible();
  await expect(mine.getByLabel("Current password")).toHaveValue(""); // cleared after success

  // This browser got a fresh cookie and stays signed in
  await mine.reload();
  await expect(mine).toHaveURL(/\/admin\/account$/);
  await mine.goto("/admin/listings");
  await expect(mine).toHaveURL(/\/admin\/listings$/);

  // The other session's cookie carries the old version and is rejected
  await other.goto("/admin/listings");
  await expect(other).toHaveURL(/\/admin\/login/);

  // Old password no longer works; the new one does
  const fresh = await (await browser.newContext()).newPage();
  await withFreshIp(fresh);
  await signIn(fresh, EMAIL, FIRST);
  await expect(formAlert(fresh)).toContainText("don't match");
  await signIn(fresh, EMAIL, SECOND);
  await expect(fresh).toHaveURL(/\/admin$/);

  for (const p of [mine, other, fresh]) await p.context().close();
});

test("repeated wrong current passwords are rate-limited like sign-ins", async ({ browser }) => {
  const page = await signedIn(browser, SECOND);
  await page.goto("/admin/account");
  for (let i = 0; i < 5; i++) {
    await submitChange(page, `Wrong-Guess-${i}x`, "Brand-New-Pass-7");
    await expect(page.getByText("That isn't your current password.")).toBeVisible();
  }
  await submitChange(page, SECOND, "Brand-New-Pass-7");
  await expect(formAlert(page)).toContainText("Too many attempts");
  // The lock held even with the right password: it is unchanged
  const { rows } = await db.query(`select "passwordHash" from "AdminUser" where email = $1`, [EMAIL]);
  expect(await verifyPassword(SECOND, rows[0].passwordHash)).toBe(true);
  await page.context().close();
});
