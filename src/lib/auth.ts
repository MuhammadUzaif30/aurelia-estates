import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";

export type Admin = { id: string; name: string; email: string };

/**
 * Data Access Layer entry point: the signed-in admin for this request, or null.
 * Verifies the cookie signature and expiry, then checks the admin still exists and
 * that the token's sessionVersion matches (logout / password change bump it).
 * Deduplicated per request with React cache(); never cached across requests.
 */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  const session = await readSession();
  if (!session) return null;
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.adminId },
    select: { id: true, name: true, email: true, sessionVersion: true },
  });
  if (!admin || admin.sessionVersion !== session.version) return null;
  return { id: admin.id, name: admin.name, email: admin.email };
});

/** Call first in every admin page and server action. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}
