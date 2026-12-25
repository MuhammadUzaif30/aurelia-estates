import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { e2eDatabaseUrl } from "./tests/support/e2e-database";

// End-to-end tests run against a production build on its own port, so they never
// clash with a running `next dev` and exercise the real caching and headers.
// Needs Postgres up (npm run db:up). The suite uses its own database, aurelia_e2e on the
// same server (or E2E_DATABASE_URL), never the development one: tests/e2e/prepare-db.ts
// creates, migrates and reseeds it before the server starts, on every run.
// Set E2E_SKIP_BUILD=1 to reuse the last build.
//
// Projects over the same specs, selected by tags:
//   core    everything except @aws (S3 uploads, SES email) and @mobile. No local AWS and
//           no secrets: runs on every pull request (npm run test:e2e:core).
//   full    everything except @mobile, with local S3 and email (npm run aws:up): main, nightly and
//           locally (npm run test:e2e).
//   mobile  a phone (Pixel 7, Chromium): @mobile tests, which only make sense on a phone,
//           plus the @a11y scans again at phone size. Runs alongside core and full.
const PORT = 3100;

// Set here so test workers (tests/e2e/helpers.ts) read and write the same database
const E2E_DATABASE_URL = e2eDatabaseUrl(process.env);
process.env.E2E_DATABASE_URL = E2E_DATABASE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  // Logout bumps the shared admin's sessionVersion, so tests must not run in parallel
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "core", grepInvert: /@aws|@mobile/, use: { ...devices["Desktop Chrome"] } },
    { name: "full", grepInvert: /@mobile/, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", grep: /@mobile|@a11y/, grepInvert: /@aws/, use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `${process.env.E2E_SKIP_BUILD ? "" : "npm run build && "}npx tsx tests/e2e/prepare-db.ts && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/admin/login`,
    reuseExistingServer: false,
    timeout: 300_000,
    // One trusted hop lets each test present its own client IP via X-Forwarded-For
    // APP_ENV=local: a production build on localhost with local S3 and email, and test addresses
    env: {
      TRUST_PROXY_HOPS: "1",
      SITE_URL: `http://localhost:${PORT}`,
      DATABASE_URL: E2E_DATABASE_URL,
      APP_ENV: "local",
      AWS_ENDPOINT_URL: process.env.AWS_ENDPOINT_URL || "http://127.0.0.1:1",
    },
  },
});
