"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { saltedHash } from "@/lib/ip";
import { log } from "@/lib/logger";
import { ACCOUNT_LIMIT, ATTEMPT_RETENTION_MS, IP_LIMIT, isLockedOut, normaliseEmail } from "@/lib/login-throttle";
import { hashPassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { clientIpHash } from "@/lib/request";
import { endSession, startSession } from "@/lib/session";

export type LoginState = { error?: string; email?: string };

const schema = z.object({
  email: z.string().trim().max(120).pipe(z.email()),
  password: z.string().min(1).max(200),
});

const GENERIC_ERROR = "That email and password don't match.";
const LOCKED_ERROR = "Too many attempts. Please wait a few minutes and try again.";

// Compared against when the email is unknown, so timing doesn't reveal which accounts exist.
let dummyHash: Promise<string> | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const rawEmail = String(formData.get("email") ?? "").slice(0, 120);
  if (!parsed.success) return { error: GENERIC_ERROR, email: rawEmail };

  const email = normaliseEmail(parsed.data.email);
  const ipHash = await clientIpHash();
  const emailHash = saltedHash(email, env.IP_HASH_SALT);
  const now = Date.now();

  const [ipFailures, accountFailures] = await Promise.all([
    prisma.loginAttempt.count({
      where: { ipHash, success: false, createdAt: { gte: new Date(now - IP_LIMIT.windowMs) } },
    }),
    prisma.loginAttempt.count({
      where: { emailHash, success: false, createdAt: { gte: new Date(now - ACCOUNT_LIMIT.windowMs) } },
    }),
  ]);
  if (isLockedOut({ ip: ipFailures, account: accountFailures })) {
    log.warn("auth.login_locked", { ipHash, emailHash });
    return { error: LOCKED_ERROR, email: rawEmail };
  }

  const admin = await prisma.adminUser.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, sessionVersion: true },
  });
  dummyHash ??= hashPassword("not-a-real-password");
  const ok = await verifyPassword(parsed.data.password, admin?.passwordHash ?? (await dummyHash));
  const success = ok && !!admin;

  await prisma.loginAttempt.create({ data: { ipHash, emailHash, success } });
  // Opportunistic pruning keeps the table small without a cron job
  await prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: new Date(now - ATTEMPT_RETENTION_MS) } } });

  if (!success) {
    log.warn("auth.login_failed", { ipHash, emailHash });
    return { error: GENERIC_ERROR, email: rawEmail };
  }

  await startSession(admin.id, admin.sessionVersion);
  log.info("auth.login", { adminId: admin.id });
  redirect("/admin");
}

/** Signs out everywhere: bumping sessionVersion invalidates every cookie issued so far. */
export async function logout() {
  const admin = await getAdmin();
  if (admin) {
    await prisma.adminUser.update({ where: { id: admin.id }, data: { sessionVersion: { increment: 1 } } });
    log.info("auth.logout", { adminId: admin.id });
  }
  await endSession();
  redirect("/admin/login");
}
