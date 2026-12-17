import { describe, expect, it } from "vitest";
import { smoke } from "../../scripts/smoke";

type Answer = { status?: number; body?: string; headers?: Record<string, string> };

const HOME = '<title>Aurelia Estates</title><script src="/_next/static/chunks/a1.js"></script>';
const healthy: Record<string, Answer> = {
  "/api/health": { body: '{"status":"ok"}' },
  "/": { body: HOME, headers: { "content-security-policy": "default-src 'self'" } },
  "/_next/static/chunks/a1.js": { headers: { "cache-control": "public, max-age=31536000, immutable" } },
  "/properties": { body: '<a href="/properties/sea-view-villa">' },
  "/properties/sea-view-villa": {},
  "/agents": {},
  "/sitemap.xml": { body: "<urlset>" },
  "/properties/smoke-test-no-such-listing": { status: 404 },
  "/admin/login": {},
  "/admin/listings": { status: 307, headers: { location: "https://site.example/admin/login" } },
  "/api/health/db": { status: 403 },
  "/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E": { status: 403 },
};

async function run(changes: Record<string, Answer> = {}, direct = false) {
  const asked: { path: string; method: string }[] = [];
  const site = { ...healthy, ...changes };
  const failed = await smoke("https://site.example/", {
    direct,
    waitMs: 0,
    report: () => {},
    fetch: async (url, init) => {
      const path = url.replace("https://site.example", "");
      asked.push({ path, method: init?.method ?? "GET" });
      const a = site[path];
      if (!a) throw new Error(`unexpected request: ${path}`);
      return new Response(a.body ?? "", { status: a.status ?? 200, headers: a.headers });
    },
  });
  return { failed, asked };
}

describe("smoke test", () => {
  it("passes a healthy site, with GET requests only", async () => {
    const { failed, asked } = await run();
    expect(failed).toEqual([]);
    expect(asked.every((r) => r.method === "GET")).toBe(true);
    expect(asked.map((r) => r.path)).toContain("/properties/sea-view-villa");
  });
  it("on the test listener, checks the database and skips the firewall", async () => {
    const { failed, asked } = await run({ "/api/health/db": { status: 200 } }, true);
    expect(failed).toEqual([]);
    expect(asked.some((r) => r.path.includes("script"))).toBe(false);
  });
  it("on the test listener, reports a version that can't reach its database", async () => {
    expect((await run({ "/api/health/db": { status: 503 } }, true)).failed).toEqual(["database connection"]);
  });
  it("accepts an empty database", async () => {
    expect((await run({ "/properties": { body: "No listings" } })).failed).toEqual([]);
  });
  it("stops at once if the site isn't up", async () => {
    const { failed, asked } = await run({ "/api/health": { status: 503 } });
    expect(failed).toEqual(["health"]);
    expect(asked).toHaveLength(1);
  });
  it.each<[string, Record<string, Answer>]>([
    ["home page", { "/": { body: HOME } }], // no Content-Security-Policy
    ["listings, from the database", { "/properties/sea-view-villa": { status: 500 } }],
    ["unknown listing is a 404", { "/properties/smoke-test-no-such-listing": { status: 200 } }],
    ["admin needs a sign-in", { "/admin/listings": { status: 200 } }],
    ["database check is hidden", { "/api/health/db": { status: 200 } }],
    ["firewall blocks an attack pattern", { "/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E": { status: 200 } }],
  ])("reports a broken %s", async (name, changes) => {
    expect((await run(changes)).failed).toEqual([name]);
  });
});
