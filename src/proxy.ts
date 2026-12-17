import { NextResponse, type NextRequest } from "next/server";
import { BUILD_PLACEHOLDER_SLUG } from "@/lib/build-placeholder";
import { buildCsp } from "@/lib/csp";
import { env } from "@/lib/env";
import { log } from "@/lib/logger";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { verifySession } from "@/lib/session-token";
import { lookupSlug } from "@/lib/slug-lookup";
import { checkSlug, type SlugKind } from "@/lib/slug-presence";

// Runs in front of every page (static assets excluded, see `config`):
//  - sets the Content-Security-Policy from runtime env (src/lib/csp.ts);
//  - answers unknown and draft listing/advisor slugs with a real 404;
//  - optimistic gate for /admin.

// Env doesn't change while the process runs, so the policy is built once.
const csp = buildCsp({
  dev: env.NODE_ENV !== "production",
  mediaUrl: env.S3_PUBLIC_URL,
  endpointUrl: env.AWS_ENDPOINT_URL,
  bucket: env.S3_BUCKET,
  region: env.AWS_REGION,
});

const DETAIL = /^\/(properties|agents)\/([^/]+)$/;

export async function proxy(request: NextRequest) {
  const res = await route(request);
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

async function route(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  const detail = DETAIL.exec(pathname);
  if (detail) return detailGate(request, detail[1] === "properties" ? "property" : "agent", detail[2]);

  if (pathname === "/admin" || pathname.startsWith("/admin/")) return adminGate(request);

  return NextResponse.next();
}

/*
 * Bounce /admin requests without a validly signed, unexpired session cookie before any
 * rendering. The real check (admin exists, sessionVersion matches) happens in the Data
 * Access Layer (src/lib/auth.ts) on every page and action.
 */
function adminGate(request: NextRequest) {
  const isLogin = request.nextUrl.pathname === "/admin/login";
  if (!isLogin && !verifySession(request.cookies.get(SESSION_COOKIE)?.value, env.SESSION_SECRET)) {
    return withNoIndex(NextResponse.redirect(new URL("/admin/login", request.url)));
  }
  return withNoIndex(NextResponse.next());
}

/*
 * Listing and advisor pages: a real 404 for unknown and draft slugs, decided before the
 * page streams (see src/lib/slug-presence.ts). Missing slugs are rewritten to the
 * build-time placeholder, which is a prerendered 404, so nothing new is rendered or
 * cached for them. On any lookup failure the request goes through (fail open) and the
 * page's own notFound() still applies.
 */
async function detailGate(request: NextRequest, kind: SlugKind, rawSlug: string) {
  let slug: string;
  try {
    slug = decodeURIComponent(rawSlug);
  } catch {
    slug = "";
  }
  if (slug === BUILD_PLACEHOLDER_SLUG) return NextResponse.next();

  const presence = await checkSlug(kind, slug, lookupSlug, {
    onError: (e) => log.warn("proxy.slug_lookup_failed", { kind, error: e instanceof Error ? e.message : String(e) }),
  });
  if (typeof presence === "object") {
    // An old address of a live listing: permanent, method-preserving redirect to the current one
    const url = request.nextUrl.clone();
    url.pathname = `/properties/${encodeURIComponent(presence.redirectTo)}`;
    return NextResponse.redirect(url, 308);
  }
  if (presence !== "missing") return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/${kind === "property" ? "properties" : "agents"}/${BUILD_PLACEHOLDER_SLUG}`;
  return NextResponse.rewrite(url, { status: 404 });
}

function withNoIndex(res: NextResponse) {
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  // Everything except build assets, the image optimizer and static files in public/
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpe?g|webp|avif|gif|svg|ico|woff2?|js|css|map|txt|xml|webmanifest)$).*)"],
};
