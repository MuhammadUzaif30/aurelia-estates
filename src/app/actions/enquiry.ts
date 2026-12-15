"use server";

import { after } from "next/server";
import { z } from "zod";
import { log } from "@/lib/logger";
import { sendEnquiryEmails } from "@/lib/mail";
import { prisma } from "@/lib/prisma";
import { clientIpHash } from "@/lib/request";

export type EnquiryState =
  | { status: "idle" }
  | { status: "success"; name: string }
  | { status: "error"; message: string; fieldErrors?: Partial<Record<"name" | "email" | "phone" | "message", string>> };

const schema = z.object({
  propertyId: z.cuid().optional().or(z.literal("").transform(() => undefined)),
  name: z.string().trim().min(2, "Please tell us your name").max(80),
  // Stored lower-cased so the one-auto-reply-per-address limit compares like with like
  email: z.string().trim().toLowerCase().pipe(z.email("That email doesn't look right").max(120)),
  phone: z
    .string()
    .trim()
    .min(7, "Please add a phone number so we can call you")
    .max(24)
    .regex(/^[+\d][\d\s()-]+$/, "Digits, spaces and + only"),
  message: z.string().trim().min(5, "Add a short message").max(2000),
});

const RATE_LIMIT = 5; // enquiries per IP per hour

export async function submitEnquiry(_prev: EnquiryState, formData: FormData): Promise<EnquiryState> {
  // Honeypot: real users never see or fill this field
  if (formData.get("company")) return { status: "success", name: "there" };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??= issue.message;
    }
    return { status: "error", message: "Please check the highlighted fields.", fieldErrors };
  }

  const ipHash = await clientIpHash();
  const recent = await prisma.enquiry.count({
    where: { ipHash, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  if (recent >= RATE_LIMIT) {
    log.warn("enquiry.rate_limited", { ipHash });
    return { status: "error", message: "You've sent several enquiries already. We'll be in touch shortly." };
  }

  const { propertyId, ...data } = parsed.data;
  const propertyExists = propertyId ? await prisma.property.count({ where: { id: propertyId, published: true } }) : 0;

  const enquiry = await prisma.enquiry.create({
    data: { ...data, ipHash, propertyId: propertyExists ? propertyId : undefined },
    select: { id: true },
  });
  log.info("enquiry.created", { enquiryId: enquiry.id, propertyId: propertyExists ? propertyId : null });

  // Only reached after the honeypot, validation and rate limit above. Runs after the
  // response is sent, so email never slows down or fails the buyer's submission.
  after(() => sendEnquiryEmails(enquiry.id));

  return { status: "success", name: data.name.split(" ")[0] };
}
