import "server-only";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { SESSION_TTL_MS, signSession, verifySession } from "@/lib/session-token";

export async function readSession() {
  // Expiry checks read the clock; admin views are per-request, never prefetched or prerendered
  await connection();
  return verifySession((await cookies()).get(SESSION_COOKIE)?.value, env.SESSION_SECRET);
}

export async function startSession(adminId: string, version: number) {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  (await cookies()).set(SESSION_COOKIE, signSession({ adminId, version, expiresAt }, env.SESSION_SECRET), {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
