"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { DEAL_PROPERTY_STATUSES, updateEnquirySchema } from "@/lib/enquiry-schema";
import { log } from "@/lib/logger";
import { retryAdminAlert } from "@/lib/mail";
import { alertProblem, canRetryAlert } from "@/lib/mail-templates";
import { prisma } from "@/lib/prisma";

export type EnquiryFormState = { message?: string; error?: string; fieldErrors?: Partial<Record<"status" | "notes" | "assignedAgentId" | "followUp", string>> };

export async function updateEnquiry(_prev: EnquiryFormState, formData: FormData): Promise<EnquiryFormState> {
  const admin = await requireAdmin();
  const parsed = updateEnquirySchema.safeParse({
    id: formData.get("id"),
    status: formData.get("status"),
    notes: formData.get("notes") ?? "",
    assignedAgentId: formData.get("assignedAgentId") ?? "",
    followUp: formData.get("followUp") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }

  const { id, status, notes, assignedAgentId, followUp } = parsed.data;
  const existing = await prisma.enquiry.findUnique({ where: { id }, select: { status: true } });
  if (!existing) return { error: "This enquiry no longer exists." };
  if (assignedAgentId && !(await prisma.agent.findUnique({ where: { id: assignedAgentId }, select: { id: true } }))) {
    return { error: "Please check the highlighted fields.", fieldErrors: { assignedAgentId: "That agent no longer exists" } };
  }

  await prisma.enquiry.update({ where: { id }, data: { status, notes, assignedAgentId, followUpAt: followUp } });
  log.info("enquiry.updated", { adminId: admin.id, enquiryId: id, from: existing.status, to: status, assigned: Boolean(assignedAgentId), followUp: Boolean(followUp) });
  // Inbox data is uncached; re-render the current route so counts and badges update
  refresh();
  return { message: "Saved." };
}

export type RetryResult = { ok: boolean; error?: string; needsConfirm?: boolean };

/**
 * Resends a failed or stuck team alert. A stuck one (PENDING for 10+ minutes) may already
 * have gone out, so it is only resent with confirmedStuck, after the admin agreed to that.
 */
export async function retryEnquiryEmail(id: string, confirmedStuck = false): Promise<RetryResult> {
  const admin = await requireAdmin();
  if (!z.cuid().safeParse(id).success) return { ok: false, error: "Invalid enquiry." };
  const enquiry = await prisma.enquiry.findUnique({ where: { id }, select: { emailStatus: true, updatedAt: true } });
  if (!enquiry) return { ok: false, error: "This enquiry no longer exists." };
  if (!canRetryAlert(enquiry.emailStatus, enquiry.updatedAt, { confirmedStuck })) {
    if (alertProblem(enquiry.emailStatus, enquiry.updatedAt) === "stuck") return { ok: false, needsConfirm: true };
    refresh();
    return { ok: false, error: "This alert doesn't need resending." };
  }

  const status = await retryAdminAlert(id);
  log.info("enquiry.alert_retried", { adminId: admin.id, enquiryId: id, status });
  refresh();
  if (status === "SENT") return { ok: true };
  if (status === "BUSY") return { ok: false, error: "This alert is already being sent." };
  return { ok: false, error: "Sending failed again. Check the SES configuration." };
}

const dealSchema = z.object({ propertyId: z.cuid(), status: z.enum(DEAL_PROPERTY_STATUSES) });

/** Marks the enquiry's listing Sold/Rented (or back) and refreshes the public pages showing it. */
export async function setPropertyStatus(propertyId: string, status: string): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireAdmin();
  const parsed = dealSchema.safeParse({ propertyId, status });
  if (!parsed.success) return { ok: false, error: "Invalid status." };

  const property = await prisma.property.findUnique({ where: { id: propertyId }, select: { slug: true, purpose: true } });
  if (!property) return { ok: false, error: "Listing not found." };
  if ((parsed.data.status === "SOLD" && property.purpose !== "SALE") || (parsed.data.status === "RENTED" && property.purpose !== "RENT")) {
    return { ok: false, error: property.purpose === "SALE" ? "A listing for sale is marked Sold, not Rented." : "A rental is marked Rented, not Sold." };
  }

  await prisma.property.update({ where: { id: propertyId }, data: { status: parsed.data.status } });
  log.info("listing.status_changed", { adminId: admin.id, propertyId, status: parsed.data.status });
  // Cards, the detail page ribbon, featured and agent pages are all cached under these tags
  updateTag("properties");
  updateTag("agents");
  updateTag(`property:${property.slug}`);
  return { ok: true };
}
