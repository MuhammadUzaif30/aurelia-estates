import { expect, test } from "@playwright/test";
import { ADMIN, formAlert, signIn, signInAsAdmin, uid, withFreshIp } from "./helpers";

test.describe("admin authentication", () => {
  test("signed-out visitors are sent to the login page, which is not indexable", async ({ page, request }) => {
    await page.goto("/admin/listings");
    await expect(page).toHaveURL(/\/admin\/login$/);

    const res = await request.get("/admin/login");
    expect(res.headers()["x-robots-tag"]).toContain("noindex");
    expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");

    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Disallow: /admin");
  });

  test("a wrong password shows a generic error", async ({ page }) => {
    await withFreshIp(page);
    await signIn(page, ADMIN.email, "not-the-password");
    await expect(formAlert(page)).toHaveText("That email and password don't match.");
    await expect(page).toHaveURL(/\/admin\/login$/);
  });

  test("an IP is locked out after 5 failures, even with the right password", async ({ page }) => {
    await withFreshIp(page);
    for (let i = 0; i < 5; i++) {
      await signIn(page, `nobody-${uid()}@example.com`, "wrong");
      await expect(formAlert(page)).toBeVisible();
    }
    await signIn(page);
    await expect(formAlert(page)).toContainText("Too many attempts");
  });

  test("an account is locked out after 10 failures from any IPs", async ({ page }) => {
    const email = `target-${uid()}@example.com`;
    for (let i = 0; i < 10; i++) {
      await withFreshIp(page);
      await signIn(page, email, "wrong");
      await expect(formAlert(page)).toHaveText("That email and password don't match.");
    }
    await withFreshIp(page);
    await signIn(page, email, "wrong");
    await expect(formAlert(page)).toContainText("Too many attempts");
  });

  test("signing in works, and signing out revokes the old cookie", async ({ page, context }) => {
    await signInAsAdmin(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hello");

    const cookie = (await context.cookies()).find((c) => c.name === "aurelia_admin");
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Lax");

    await page.getByRole("button", { name: "Sign out" }).first().click();
    await expect(page).toHaveURL(/\/admin\/login$/);

    // Replaying the pre-logout cookie must not work: its sessionVersion is stale
    await context.addCookies([cookie!]);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
  });
});
