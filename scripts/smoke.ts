// Checks a running site from the outside: pages, database, sign-in gate, 404s, static
// files and, through CloudFront, the firewall. Read-only: GET requests only.
//
//   tsx scripts/smoke.ts                                      # SITE_URL, through CloudFront
//   tsx scripts/smoke.ts --target http://host:8080 --direct   # its test listener
//
// Runs as a one-off ECS task (infra/scripts/ecs-run.sh smoke), because staging's firewall
// lets in only the owner's address and the VPC's own.
import { pathToFileURL } from "node:url";

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type Options = { direct?: boolean; fetch?: Fetch; waitMs?: number; report?: (line: string) => void };

const REQUEST_TIMEOUT_MS = 20_000;

/** Runs every check and returns the names of those that failed. */
export async function smoke(base: string, options: Options = {}): Promise<string[]> {
  const { direct = false, fetch: send = fetch, waitMs = 90_000, report = console.log } = options;
  const origin = base.replace(/\/+$/, "");
  const failed: string[] = [];

  const get = (path: string) => send(origin + path, { redirect: "manual", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const check = async (name: string, run: () => Promise<string | void>) => {
    try {
      const note = await run();
      report(`ok    ${name}${note ? ` (${note})` : ""}`);
    } catch (e) {
      failed.push(name);
      report(`FAIL  ${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const expectStatus = (res: Response, ...wanted: number[]) => {
    if (!wanted.includes(res.status)) throw new Error(`status ${res.status}, expected ${wanted.join(" or ")}`);
  };
  const page = async (path: string) => {
    const res = await get(path);
    expectStatus(res, 200);
    return { res, html: await res.text() };
  };

  // Only this check waits: a new distribution or firewall change takes a moment to spread
  await check("health", async () => {
    const until = Date.now() + waitMs;
    for (;;) {
      try {
        const res = await get("/api/health");
        expectStatus(res, 200);
        if ((await res.json()).status !== "ok") throw new Error("unexpected answer");
        return;
      } catch (e) {
        if (Date.now() >= until) throw e;
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  });
  if (failed.length) return failed; // nothing else can work

  let home = "";
  await check("home page", async () => {
    const { res, html } = await page("/");
    home = html;
    if (!/<title>[^<]*Aurelia/i.test(html)) throw new Error("the title isn't the site's");
    if (!res.headers.get("content-security-policy")) throw new Error("no Content-Security-Policy");
  });
  await check("static files", async () => {
    const asset = /\/_next\/static\/[^"'\\\s]+\.(?:js|css)/.exec(home)?.[0];
    if (!asset) throw new Error("the home page names none");
    const res = await get(asset);
    expectStatus(res, 200);
    if (!/immutable/.test(res.headers.get("cache-control") ?? "")) throw new Error("not cached for good");
  });
  await check("listings, from the database", async () => {
    const { html } = await page("/properties");
    const listing = /href="(\/properties\/[a-z0-9-]+)"/.exec(html)?.[1];
    if (!listing) return "no listings published";
    await page(listing);
    return "and one listing's page";
  });
  await check("advisors", async () => void (await page("/agents")));
  await check("sitemap", async () => {
    const { html } = await page("/sitemap.xml");
    if (!html.includes("<urlset")) throw new Error("not a sitemap");
  });
  await check("unknown listing is a 404", async () => expectStatus(await get("/properties/smoke-test-no-such-listing"), 404));
  await check("sign-in page", async () => void (await page("/admin/login")));
  await check("admin needs a sign-in", async () => {
    const res = await get("/admin/listings");
    expectStatus(res, 307, 302);
    if (!res.headers.get("location")?.includes("/admin/login")) throw new Error("doesn't lead to the sign-in page");
  });
  // Open on the load balancer's test listener, which only the one-off tasks can reach; the
  // firewall hides it from everyone else
  if (direct) {
    await check("database connection", async () => expectStatus(await get("/api/health/db"), 200));
  } else {
    await check("database check is hidden", async () => expectStatus(await get("/api/health/db"), 403));
    await check("firewall blocks an attack pattern", async () =>
      expectStatus(await get("/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"), 403),
    );
  }
  return failed;
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf("--target");
  const target = at >= 0 ? args[at + 1] : process.env.SITE_URL;
  if (!target || !URL.canParse(target)) throw new Error("Set SITE_URL, or pass --target <url>");
  const direct = args.includes("--direct");
  console.log(`Smoke test: ${direct ? "straight to the load balancer" : "through CloudFront"}`);
  const failed = await smoke(target, { direct });
  console.log(failed.length ? `${failed.length} failed: ${failed.join(", ")}` : "All passed");
  process.exitCode = failed.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
