import "server-only";
import { SendEmailCommand, SESv2Client, type SESv2ClientConfig } from "@aws-sdk/client-sesv2";
import { env } from "@/lib/env";
import { log } from "@/lib/logger";
import {
  emailStatusAfter,
  renderAdminAlert,
  renderAutoReply,
  resolveNotifyAddress,
  STALE_PENDING_MS,
  type EmailContent,
} from "@/lib/mail-templates";
import { prisma } from "@/lib/prisma";

// Enquiry email via SES v2 (a local inbox in development). Callers run this inside after(),
// so a slow or failing send never affects the buyer's form submission.
// Logs carry ids and error codes only: never the buyer's message, name or address.

const AUTO_REPLY_WINDOW_MS = 60 * 60 * 1000;

const globalForSes = globalThis as unknown as { ses?: SESv2Client };
function client() {
  if (!globalForSes.ses) {
    const config: SESv2ClientConfig = { region: env.AWS_REGION };
    const endpoint = env.AWS_ENDPOINT_URL_SESV2 ?? env.AWS_ENDPOINT_URL;
    if (endpoint) config.endpoint = endpoint;
    globalForSes.ses = new SESv2Client(config);
  }
  return globalForSes.ses;
}

async function send(to: string, content: EmailContent, replyTo?: string) {
  await client().send(
    new SendEmailCommand({
      FromEmailAddress: env.SES_FROM,
      Destination: { ToAddresses: [to] },
      ReplyToAddresses: replyTo ? [replyTo] : undefined,
      Content: {
        Simple: {
          Subject: { Data: content.subject, Charset: "UTF-8" },
          Body: { Text: { Data: content.text, Charset: "UTF-8" }, Html: { Data: content.html, Charset: "UTF-8" } },
        },
      },
    }),
  );
}

function errorSummary(e: unknown): string {
  const err = e as { name?: string; message?: string };
  return `${err.name ?? "Error"}: ${err.message ?? String(e)}`.slice(0, 200);
}

async function settingsMap() {
  const rows = await prisma.setting.findMany({ where: { key: { in: ["companyName", "phone", "email"] } } });
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, string | undefined>;
}

/** Sends (or re-sends, after a failure) the admin alert and records the outcome on the enquiry. */
export async function sendAdminAlert(enquiryId: string): Promise<"SENT" | "FAILED" | "PENDING" | "SKIPPED"> {
  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    include: { property: { select: { title: true, slug: true, published: true } } },
  });
  if (!enquiry) return "SKIPPED";
  if (enquiry.emailStatus === "SENT") return "SKIPPED"; // never alert twice

  const settings = await settingsMap();
  const to = resolveNotifyAddress(env.ENQUIRY_NOTIFY_EMAIL, settings.email);
  let outcome: "sent" | "failed" = "failed";
  let error: string | null = null;

  if (!to) {
    error = "No notification address: set ENQUIRY_NOTIFY_EMAIL or the email setting.";
  } else {
    const content = renderAdminAlert({
      enquiry,
      property: enquiry.property
        ? { title: enquiry.property.title, url: `${env.SITE_URL}/properties/${enquiry.property.slug}` }
        : null,
      inboxUrl: `${env.SITE_URL}/admin/enquiries?id=${enquiry.id}`,
    });
    try {
      await send(to, content, enquiry.email);
      outcome = "sent";
    } catch (e) {
      error = errorSummary(e);
    }
  }

  const status = emailStatusAfter(enquiry.emailStatus, outcome);
  await prisma.enquiry.update({ where: { id: enquiryId }, data: { emailStatus: status, emailError: status === "SENT" ? null : error } });
  if (status === "SENT") log.info("mail.alert_sent", { enquiryId });
  else log.error("mail.alert_failed", { enquiryId, error });
  return status;
}

/**
 * Retries the team alert for a failed or stuck enquiry, never twice at once: the row is
 * first claimed with a conditional update (FAILED, or PENDING untouched for
 * STALE_PENDING_MS, becomes PENDING now). Two concurrent retries can't both win the
 * claim, and a SENT alert can never be claimed. "BUSY" means nothing was sent.
 *
 * Limit: if SES accepts the message but recording the result then fails, the row stays
 * PENDING and could be retried after STALE_PENDING_MS; the UI warns that a stuck alert
 * may already have been sent.
 */
export async function retryAdminAlert(enquiryId: string): Promise<"SENT" | "FAILED" | "PENDING" | "SKIPPED" | "BUSY"> {
  const now = new Date();
  const claim = await prisma.enquiry.updateMany({
    where: {
      id: enquiryId,
      OR: [{ emailStatus: "FAILED" }, { emailStatus: "PENDING", updatedAt: { lt: new Date(now.getTime() - STALE_PENDING_MS) } }],
    },
    data: { emailStatus: "PENDING", emailError: null, updatedAt: now },
  });
  if (claim.count !== 1) return "BUSY";
  return sendAdminAlert(enquiryId);
}

/**
 * Claims the auto-reply for this enquiry unless one went to the same address in the
 * last hour. The advisory lock serialises concurrent enquiries from one address, so
 * two quick submissions can't both pass the check.
 */
async function claimAutoReply(enquiryId: string, email: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // executeRaw: the lock function returns void, which queryRaw cannot deserialise
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`autoreply:${email}`}))`;
    const recent = await tx.enquiry.count({
      where: { email, autoReplySentAt: { gte: new Date(Date.now() - AUTO_REPLY_WINDOW_MS) } },
    });
    if (recent > 0) return false;
    await tx.enquiry.update({ where: { id: enquiryId }, data: { autoReplySentAt: new Date() } });
    return true;
  });
}

export async function sendAutoReply(enquiryId: string): Promise<"SENT" | "FAILED" | "THROTTLED" | "SKIPPED"> {
  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: { id: true, name: true, email: true, autoReplySentAt: true, property: { select: { title: true } } },
  });
  if (!enquiry || enquiry.autoReplySentAt) return "SKIPPED";

  if (!(await claimAutoReply(enquiry.id, enquiry.email))) {
    log.info("mail.autoreply_throttled", { enquiryId });
    return "THROTTLED";
  }

  const settings = await settingsMap();
  try {
    await send(
      enquiry.email,
      renderAutoReply({
        name: enquiry.name,
        propertyTitle: enquiry.property?.title ?? null,
        companyName: settings.companyName ?? "Aurelia Estates",
        phone: settings.phone ?? null,
      }),
    );
    log.info("mail.autoreply_sent", { enquiryId });
    return "SENT";
  } catch (e) {
    // Release the claim so a later enquiry from this address can still get a reply
    await prisma.enquiry.update({ where: { id: enquiry.id }, data: { autoReplySentAt: null } });
    log.error("mail.autoreply_failed", { enquiryId, error: errorSummary(e) });
    return "FAILED";
  }
}

/** Both emails for a new enquiry. Never throws: failures are recorded and logged. */
export async function sendEnquiryEmails(enquiryId: string) {
  try {
    await sendAdminAlert(enquiryId);
  } catch (e) {
    log.error("mail.alert_crashed", { enquiryId, error: errorSummary(e) });
    await prisma.enquiry.update({ where: { id: enquiryId }, data: { emailStatus: "FAILED", emailError: errorSummary(e) } }).catch(() => {});
  }
  try {
    await sendAutoReply(enquiryId);
  } catch (e) {
    log.error("mail.autoreply_crashed", { enquiryId, error: errorSummary(e) });
  }
}
