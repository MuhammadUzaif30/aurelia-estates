import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against a production build on its own port, so they never
// clash with a running `next dev` and exercise the real caching and headers.
// Needs Postgres up and seeded (npm run db:up && npm run db:migrate && npm run db:seed).
// Set E2E_SKIP_BUILD=1 to reuse the last build.
//
// Two projects over the same specs:
//   core  everything except tests tagged @aws (S3 uploads, SES email). No LocalStack and
//         no secrets: runs on every pull request (npm run test:e2e:core).
//   full  everything, with LocalStack (npm run aws:up): main, nightly and locally
//         (npm run test:e2e).
const PORT = 3100;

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
    { name: "core", grepInvert: /@aws/, use: { ...devices["Desktop Chrome"] } },
    { name: "full", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: `${process.env.E2E_SKIP_BUILD ? "" : "npm run build && "}npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/admin/login`,
    reuseExistingServer: false,
    timeout: 300_000,
    // One trusted hop lets each test present its own client IP via X-Forwarded-For
    env: { TRUST_PROXY_HOPS: "1", SITE_URL: `http://localhost:${PORT}` },
  },
});
