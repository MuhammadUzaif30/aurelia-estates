import "dotenv/config";
import { randomInt } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { Pool } from "pg";

export const ADMIN = {
  email: process.env.SEED_ADMIN_EMAIL ?? "admin@aurelia.local",
  password: process.env.SEED_ADMIN_PASSWORD ?? "change-me-locally",
};

export const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

/** Gives the page its own client IP (the server trusts one proxy hop in e2e), isolating rate limits per test. */
export async function withFreshIp(page: Page) {
  const ip = `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  return ip;
}

export async function signIn(page: Page, email = ADMIN.email, password = ADMIN.password) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signInAsAdmin(page: Page) {
  await withFreshIp(page);
  await signIn(page);
  await expect(page).toHaveURL(/\/admin$/);
}

export const uid = () => Date.now().toString(36) + randomInt(0, 1e6).toString(36);

/** Errors rendered by our forms (Next's route announcer also has role=alert, so scope to forms). */
export const formAlert = (page: Page) => page.locator("form [role=alert]");

/**
 * Streamed pages commit a 200 before notFound() runs, so check the rendered 404 instead of the
 * status code. Next marks such responses noindex.
 */
export async function expectNotFound(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("doesn't exist");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
}
