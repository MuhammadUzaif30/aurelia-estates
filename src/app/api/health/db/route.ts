import { connection } from "next/server";
import { log } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

const TIMEOUT_MS = 2000;

/**
 * Readiness: the app can reach its database. For deploy gates and the compose healthcheck,
 * not the public internet: phase 8 blocks this path at the ALB/WAF. Failures are logged;
 * the response never carries error details.
 */
export async function GET() {
  await connection();
  const headers = { "Cache-Control": "no-store" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`database check timed out after ${TIMEOUT_MS} ms`)), TIMEOUT_MS);
      }),
    ]);
    return Response.json({ status: "ok", db: "ok" }, { headers });
  } catch (e) {
    log.error("health.db_unavailable", { error: e instanceof Error ? e.message : String(e) });
    return Response.json({ status: "error", db: "unavailable" }, { status: 503, headers });
  } finally {
    clearTimeout(timer);
  }
}
