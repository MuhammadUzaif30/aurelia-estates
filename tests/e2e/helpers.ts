import "dotenv/config";
import { randomInt } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { GetObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { Pool } from "pg";
import { DEFAULT_AWS_REGION } from "../../src/lib/env-schema";
import { saltedHash } from "../../src/lib/ip";
import { normaliseEmail } from "../../src/lib/login-throttle";
import { e2eDatabaseUrl } from "../support/e2e-database";
import { makeImage } from "../support/images";

/**
 * Tag for tests that need LocalStack (S3 uploads or SES email). The `core` project
 * (pull requests) skips them; the `full` project runs everything (main and nightly).
 * Tag individual tests, not files, so core keeps whatever doesn't touch AWS.
 */
export const AWS = { tag: "@aws" } as const;

/** Phone-only tests: run in the `mobile` project only (see playwright.config.ts). */
export const MOBILE = { tag: "@mobile" } as const;

/** Accessibility scans: run at desktop size (core, full) and again on a phone (mobile). */
export const A11Y = { tag: "@a11y" } as const;

export const ADMIN = {
  email: process.env.SEED_ADMIN_EMAIL ?? "admin@aurelia.local",
  password: process.env.SEED_ADMIN_PASSWORD ?? "change-me-locally",
};

// The e2e database (never the development one; see playwright.config.ts). Shared by every
// spec in the worker; idle connections let the process exit, so specs never end() it
export const db = new Pool({ connectionString: process.env.E2E_DATABASE_URL ?? e2eDatabaseUrl(process.env), max: 2, allowExitOnIdle: true });

/** Gives the page its own client IP (the server trusts one proxy hop in e2e), isolating rate limits per test. */
export async function withFreshIp(page: Page) {
  const ip = `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  return ip;
}

export async function signIn(page: Page, email = ADMIN.email, password = ADMIN.password) {
  await page.goto("/admin/login");
  // Wait for hydration so the form submits as a server action, not a slower full-page POST
  await page.locator("form[data-hydrated]").waitFor();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/**
 * Clears the real admin's failed attempts. The wrong-password test fails against this
 * account on every run, so repeated runs would otherwise trip the per-account lockout.
 */
export async function clearAdminFailures() {
  const emailHash = saltedHash(normaliseEmail(ADMIN.email), process.env.IP_HASH_SALT || "local-dev-salt");
  await db.query(`DELETE FROM "LoginAttempt" WHERE "emailHash" = $1 AND success = false`, [emailHash]);
}

export async function signInAsAdmin(page: Page) {
  await clearAdminFailures();
  await withFreshIp(page);
  await signIn(page);
  // Password hashing is deliberately slow; with several workers signing in at once it
  // can take longer than the default 5 s
  await expect(page).toHaveURL(/\/admin$/, { timeout: 15_000 });
}

export const uid = () => Date.now().toString(36) + randomInt(0, 1e6).toString(36);

/** Errors rendered by our forms (Next's route announcer also has role=alert, so scope to forms). */
export const formAlert = (page: Page) => page.locator("form [role=alert]");

/**
 * Unknown and draft detail pages must return a real HTTP 404 on the first request: Proxy
 * checks the slug before the page streams (src/lib/slug-presence.ts). Also checks the
 * rendered page, which is marked noindex.
 */
export async function expectNotFound(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), `${path} status`).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("doesn't exist");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
}

const fixtureDir = mkdtempSync(path.join(tmpdir(), "aurelia-e2e-"));

/** Writes a generated image (or arbitrary bytes) to a temp file for setInputFiles. */
export async function fixtureFile(name: string, content: { width: number; height: number; format?: "jpeg" | "png" | "webp" } | Buffer) {
  const file = path.join(fixtureDir, name);
  writeFileSync(file, Buffer.isBuffer(content) ? content : await makeImage(content.width, content.height, content.format));
  return file;
}

const s3 = new S3Client({
  region: process.env.AWS_REGION || DEFAULT_AWS_REGION,
  ...(process.env.AWS_ENDPOINT_URL ? { endpoint: process.env.AWS_ENDPOINT_URL, forcePathStyle: true } : {}),
});

/** The bytes stored at a key in the media bucket. */
export async function readStored(key: string): Promise<Buffer> {
  const res = await s3.send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET ?? "aurelia-media", Key: key }));
  return Buffer.from(await res.Body!.transformToByteArray());
}

/** Keys stored under a prefix in the media bucket. */
export async function listKeys(prefix: string): Promise<string[]> {
  const res = await s3.send(new ListObjectsV2Command({ Bucket: process.env.S3_BUCKET ?? "aurelia-media", Prefix: prefix }));
  return (res.Contents ?? []).map((o) => o.Key!).filter(Boolean);
}

/** Creates a minimal draft listing through the form and returns its id and slug. */
export async function createDraft(page: Page, title: string) {
  await page.goto("/admin/listings/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Description").fill("A test listing created by the end-to-end suite.");
  await page.getByLabel("Type").selectOption("VILLA");
  await page.getByLabel("Price (PKR)").fill("8,50,00,000");
  await page.getByLabel("Plot size: kanal").fill("1");
  await page.getByLabel("Plot size: marla").fill("10");
  await page.getByLabel("Covered area (sq ft)").fill("6500");
  await page.getByLabel("Street address").fill("House 1, Street 1");
  await page.getByLabel("Sector or society").fill("F-6");
  await page.getByLabel("Latitude").fill("33.7290");
  await page.getByLabel("Longitude").fill("73.0753");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/admin\/listings\/[a-z0-9]+\?created=1#photos$/);
  const id = page.url().match(/listings\/([a-z0-9]+)/)![1];
  const slug = (await page.getByLabel("Web address").inputValue()).trim();
  return { id, slug };
}

/**
 * Gives a listing a stored photo without S3, for core tests that need a publishable
 * listing: reuses a seed photo's URL (an Unsplash image, not a bucket object, so deleting
 * the listing touches no storage).
 */
export async function insertPhoto(propertyId: string) {
  const { rows } = await db.query<{ url: string }>(
    `SELECT url FROM "PropertyImage" WHERE url LIKE 'https://images.unsplash.com/%' ORDER BY url LIMIT 1`,
  );
  expect(rows[0], "the seed has an Unsplash photo to reuse").toBeTruthy();
  await db.query(
    `INSERT INTO "PropertyImage" (id, "propertyId", url, alt, width, height, position) VALUES ($1, $2, $3, $4, 1600, 1000, 0)`,
    [`e2eimg${uid()}`, propertyId, rows[0].url, "Test photo"],
  );
}

/** Uploads photos through the PhotoManager and waits until they are all listed. */
export async function uploadPhotos(page: Page, files: string[]) {
  const before = await page.getByTestId("photo-tile").count();
  const input = page.getByLabel("Add photos");
  await expect(input).toBeEnabled(); // enabled once hydrated
  await input.setInputFiles(files);
  await expect(page.getByTestId("photo-tile")).toHaveCount(before + files.length, { timeout: 30_000 });
}

/** Sets the 360° input once the page has hydrated. */
export async function chooseTour(page: Page, file: string) {
  const input = page.getByLabel("Upload 360° photo");
  await expect(input).toBeEnabled();
  await input.setInputFiles(file);
}
