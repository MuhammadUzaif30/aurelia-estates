"use server";

import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { saltedHash } from "@/lib/ip";
import { log } from "@/lib/logger";
import { ACCOUNT_LIMIT, IP_LIMIT, isLockedOut, normaliseEmail } from "@/lib/login-throttle";
import { hashPassword, verifyPassword } from "@/lib/password";
import { changePasswordSchema, type ChangePasswordField } from "@/lib/password-policy";
import { prisma } from "@/lib/prisma";
import { clientIpHash } from "@/lib/request";
import { startSession } from "@/lib/session";

export type AccountFormState = { message?: string; error?: string; fieldErrors?: Partial<Record<ChangePasswordField, string>> };

const LOCKED = "Too many attempts. Please wait a few minutes and try again.";

/**
 * Changes the signed-in admin's password. Wrong current passwords count as failed sign-ins
 * (same table and limits as login), so a stolen session can't be used to guess faster.
 * On success every other session is signed out and this one gets a fresh cookie.
 */
export async function changePassword(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const admin = await requireAdmin();
  const parsed = changePasswordSchema(admin.email).safeParse({
    currentPassword: formData.get("currentPassword") ?? "",
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }

  const ipHash = await clientIpHash();
  const emailHash = saltedHash(normaliseEmail(admin.email), env.IP_HASH_SALT);
  const now = Date.now();
  const [ipFailures, accountFailures] = await Promise.all([
    prisma.loginAttempt.count({ where: { ipHash, success: false, createdAt: { gte: new Date(now - IP_LIMIT.windowMs) } } }),
    prisma.loginAttempt.count({ where: { emailHash, success: false, createdAt: { gte: new Date(now - ACCOUNT_LIMIT.windowMs) } } }),
  ]);
  if (isLockedOut({ ip: ipFailures, account: accountFailures })) {
    log.warn("auth.password_change_locked", { adminId: admin.id, ipHash });
    return { error: LOCKED };
  }

  const user = await prisma.adminUser.findUnique({ where: { id: admin.id }, select: { passwordHash: true } });
  const ok = !!user && (await verifyPassword(parsed.data.currentPassword, user.passwordHash));
  await prisma.loginAttempt.create({ data: { ipHash, emailHash, success: ok } });
  if (!ok) {
    log.warn("auth.password_change_failed", { adminId: admin.id, ipHash });
    return { error: "Please check the highlighted fields.", fieldErrors: { currentPassword: "That isn't your current password." } };
  }

  // Bumping sessionVersion invalidates every cookie issued so far, including this one...
  const updated = await prisma.adminUser.update({
    where: { id: admin.id },
    data: { passwordHash: await hashPassword(parsed.data.newPassword), sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  // ...so reissue this browser's cookie at the new version to keep it signed in
  await startSession(admin.id, updated.sessionVersion);
  log.info("auth.password_changed", { adminId: admin.id });
  return { message: "Password changed. Other devices have been signed out." };
}
