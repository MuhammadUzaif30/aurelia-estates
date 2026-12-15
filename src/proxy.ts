import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { verifySession } from "@/lib/session-token";

// Optimistic gate for /admin: bounce requests without a validly signed, unexpired
// session cookie before any rendering. The real check (admin exists, sessionVersion
// matches) happens in the Data Access Layer (src/lib/auth.ts) on every page and action.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isLogin = pathname === "/admin/login";

  if (!isLogin && !verifySession(request.cookies.get(SESSION_COOKIE)?.value, env.SESSION_SECRET)) {
    const url = new URL("/admin/login", request.url);
    return withNoIndex(NextResponse.redirect(url));
  }
  return withNoIndex(NextResponse.next());
}

function withNoIndex(res: NextResponse) {
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
