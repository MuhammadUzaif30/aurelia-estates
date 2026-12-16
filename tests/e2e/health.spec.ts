import { expect, test } from "@playwright/test";

// Liveness is public (the ALB health check); readiness is internal (blocked at the ALB/WAF
// in phase 8). Neither may be cached or reveal anything about the system.

test("liveness answers ok without touching the database", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(await res.json()).toEqual({ status: "ok" });
});

test("readiness confirms the database", async ({ request }) => {
  const res = await request.get("/api/health/db");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(await res.json()).toEqual({ status: "ok", db: "ok" });
});

test("health endpoints only answer GET", async ({ request }) => {
  for (const path of ["/api/health", "/api/health/db"]) {
    expect((await request.post(path)).status(), path).toBe(405);
  }
});

// The 503 path (database down) is covered by scripts/docker-smoke.sh, which can stop it.
