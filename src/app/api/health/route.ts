import { connection } from "next/server";

/**
 * Liveness: the process is up and serving. Deliberately no database check, so a database
 * outage doesn't make the load balancer or ECS replace healthy tasks. Public (the ALB's
 * target-group health check); returns nothing about the system.
 */
export async function GET() {
  await connection();
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
