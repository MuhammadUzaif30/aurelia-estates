// Email content for enquiries. Pure (no SES or Next imports) so escaping and
// fallbacks are unit-tested directly. Everything a buyer typed is untrusted:
// escaped in HTML, stripped of control characters in headers.

export type EmailContent = { subject: string; text: string; html: string };
export type EmailStatusValue = "PENDING" | "SENT" | "FAILED";

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** Safe for a header such as Subject: no CR/LF or other control characters, collapsed whitespace, capped. */
export function headerSafe(value: string, max = 120): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** Where admin alerts go: ENQUIRY_NOTIFY_EMAIL if valid, else the site's email setting, else nowhere. */
export function resolveNotifyAddress(configured?: string | null, settingEmail?: string | null): string | null {
  for (const candidate of [configured, settingEmail]) {
    const v = candidate?.trim();
    if (v && EMAIL_RE.test(v)) return v;
  }
  return null;
}

/**
 * The buyer's first name for the auto-reply greeting, only if it looks like a name.
 * The auto-reply goes to an address anyone can type, so it must not carry arbitrary
 * attacker text (a "name" like "Win a prize at evil.example") to a third party.
 */
export function greetingName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  // Letters (any script) and apostrophes, at most one hyphen ("Jean-Luc"), no dots, digits or URLs
  return /^\p{L}[\p{L}\p{M}']{0,23}(?:-\p{L}[\p{L}\p{M}']{0,23})?$/u.test(first) ? first : "there";
}

/**
 * Admin-alert status after a send attempt. A sent alert stays sent (a retry never
 * re-sends it); a failed one can be retried until it succeeds.
 */
export function emailStatusAfter(current: EmailStatusValue, outcome: "sent" | "failed"): EmailStatusValue {
  if (current === "SENT") return "SENT";
  return outcome === "sent" ? "SENT" : "FAILED";
}

/** Whether the admin may trigger another alert attempt. */
export function canRetryAlert(status: EmailStatusValue): boolean {
  return status === "FAILED";
}

type AlertInput = {
  enquiry: { name: string; email: string; phone: string; message: string; createdAt: Date };
  property: { title: string; url: string } | null;
  inboxUrl: string;
};

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

export function renderAdminAlert({ enquiry, property, inboxUrl }: AlertInput): EmailContent {
  const about = property ? property.title : "General enquiry";
  const subject = headerSafe(`New enquiry: ${about}, from ${enquiry.name}`, 150);

  const text = [
    `New enquiry${property ? ` about ${property.title}` : ""}`,
    "",
    `Name:    ${enquiry.name}`,
    `Email:   ${enquiry.email}`,
    `Phone:   ${enquiry.phone}`,
    `Received: ${when.format(enquiry.createdAt)} (PKT)`,
    ...(property ? [`Listing: ${property.url}`] : []),
    "",
    "Message:",
    enquiry.message,
    "",
    `Open the inbox: ${inboxUrl}`,
  ].join("\n");

  const e = escapeHtml;
  const row = (label: string, value: string) =>
    `<tr><td style="padding:4px 16px 4px 0;color:#6b6b6b">${label}</td><td style="padding:4px 0">${value}</td></tr>`;
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#1d1d1b;line-height:1.5">
<h2 style="font-weight:normal">New enquiry${property ? ` about ${e(property.title)}` : ""}</h2>
<table style="border-collapse:collapse">
${row("Name", e(enquiry.name))}
${row("Email", `<a href="mailto:${e(enquiry.email)}">${e(enquiry.email)}</a>`)}
${row("Phone", e(enquiry.phone))}
${row("Received", `${e(when.format(enquiry.createdAt))} (PKT)`)}
${property ? row("Listing", `<a href="${e(property.url)}">${e(property.title)}</a>`) : ""}
</table>
<p style="margin-top:20px;color:#6b6b6b">Message</p>
<p style="white-space:pre-wrap;border-left:3px solid #ddd;padding-left:12px">${e(enquiry.message)}</p>
<p><a href="${e(inboxUrl)}">Open the inbox</a></p>
</body></html>`;

  return { subject, text, html };
}

type AutoReplyInput = { name: string; propertyTitle: string | null; companyName: string; phone: string | null };

/** Deliberately repeats nothing the buyer wrote except a validated first name. */
export function renderAutoReply({ name, propertyTitle, companyName, phone }: AutoReplyInput): EmailContent {
  const first = greetingName(name);
  const subject = headerSafe(`We've received your enquiry · ${companyName}`, 150);
  const about = propertyTitle ? ` about ${propertyTitle}` : "";
  const call = phone ? ` If it's urgent, call us on ${phone}.` : "";

  const text = [
    `Dear ${first},`,
    "",
    `Thank you for your enquiry${about}. An advisor will be in touch shortly, usually within the hour during office hours.${call}`,
    "",
    companyName,
    "",
    "You're receiving this because this address was entered on our website. If that wasn't you, you can ignore this email.",
  ].join("\n");

  const e = escapeHtml;
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#1d1d1b;line-height:1.6">
<p>Dear ${e(first)},</p>
<p>Thank you for your enquiry${propertyTitle ? ` about <strong>${e(propertyTitle)}</strong>` : ""}. An advisor will be in touch shortly, usually within the hour during office hours.${phone ? ` If it's urgent, call us on ${e(phone)}.` : ""}</p>
<p>${e(companyName)}</p>
<p style="color:#8a8a8a;font-size:12px">You're receiving this because this address was entered on our website. If that wasn't you, you can ignore this email.</p>
</body></html>`;

  return { subject, text, html };
}
