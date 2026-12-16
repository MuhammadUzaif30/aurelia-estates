import Link from "next/link";
import { Badge } from "@/components/admin/fields";
import { DealStatus, EnquiryUpdateForm, RetryEmailButton } from "@/components/admin/enquiry-controls";
import { mailtoHref, telHref, whatsappHref } from "@/lib/contact-links";
import { formatDateTime } from "@/lib/format";
import { alertProblem } from "@/lib/mail-templates";
import type { getEnquiry } from "@/lib/admin-queries";

type Enquiry = NonNullable<Awaited<ReturnType<typeof getEnquiry>>>;

export function EnquiryDetail({ enquiry: e, closeHref, now }: { enquiry: Enquiry; closeHref: string; now: Date }) {
  const wa = whatsappHref(e.phone);
  const problem = alertProblem(e.emailStatus, e.updatedAt, now);
  const subject = e.property ? `Your enquiry about ${e.property.title}` : "Your enquiry";

  return (
    <article aria-labelledby="enquiry-heading" className="border border-contrast/10 bg-surface p-5 md:p-6 lg:sticky lg:top-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="enquiry-heading" className="font-display text-3xl break-words">
            {e.name}
          </h2>
          <p className="mt-1 text-sm text-subtle">
            <time dateTime={e.createdAt.toISOString()}>{formatDateTime(e.createdAt)}</time>
            {" · "}
            {e.property ? (
              <Link href={`/admin/listings/${e.property.id}`} className="underline-offset-4 hover:text-contrast hover:underline">
                {e.property.title}
              </Link>
            ) : (
              "General enquiry"
            )}
          </p>
        </div>
        <Link href={closeHref} className="shrink-0 text-sm text-subtle hover:text-contrast" aria-label="Close enquiry">
          Close
        </Link>
      </div>

      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Contact">
        <li>
          <a href={mailtoHref(e.email, subject)} className="text-brand underline-offset-4 hover:underline">
            {e.email}
          </a>
        </li>
        <li>
          <a href={telHref(e.phone)} className="text-brand underline-offset-4 hover:underline">
            Call {e.phone}
          </a>
        </li>
        {wa && (
          <li>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="text-brand underline-offset-4 hover:underline">
              WhatsApp
            </a>
          </li>
        )}
      </ul>

      <div className="mt-5">
        <p className="meta-label">Message</p>
        {/* Rendered as text: React escapes it */}
        <p className="mt-1 border-l-2 border-contrast/15 pl-3 whitespace-pre-wrap break-words" data-testid="enquiry-message">
          {e.message}
        </p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
        <span className="meta-label">Team alert</span>
        {e.emailStatus === "SENT" && <Badge tone="muted">Emailed</Badge>}
        {e.emailStatus === "PENDING" && !problem && <Badge tone="muted">Sending</Badge>}
        {problem === "stuck" && (
          <>
            <Badge tone="alert">Not sent</Badge>
            <RetryEmailButton id={e.id} stuck />
          </>
        )}
        {problem === "failed" && (
          <>
            <Badge tone="alert">Email failed</Badge>
            <RetryEmailButton id={e.id} />
          </>
        )}
      </div>
      {problem === "failed" && e.emailError && <p className="mt-1 text-xs text-subtle">{e.emailError}</p>}
      {problem === "stuck" && (
        <p className="mt-1 text-xs text-subtle">
          The server stopped before this alert was sent, or before it recorded that it was. Call the buyer, or resend it.
        </p>
      )}

      <EnquiryUpdateForm key={e.id} id={e.id} status={e.status} notes={e.notes ?? ""} />

      {e.property && (
        <DealStatus
          propertyId={e.property.id}
          status={e.property.status}
          purpose={e.property.purpose}
          publicHref={e.property.published ? `/properties/${e.property.slug}` : undefined}
        />
      )}
    </article>
  );
}
