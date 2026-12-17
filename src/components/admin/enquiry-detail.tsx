import Link from "next/link";
import { Badge, secondaryButton } from "@/components/admin/fields";
import { DealStatus, EnquiryUpdateForm, RetryEmailButton } from "@/components/admin/enquiry-controls";
import { mailtoHref, telHref, whatsappHref } from "@/lib/contact-links";
import { followUpState, followUpToInput } from "@/lib/crm";
import { ENQUIRY_STATUS_LABEL } from "@/lib/enquiry-schema";
import { formatDate, formatDateTime, formatDateTimeShort } from "@/lib/format";
import { alertProblem } from "@/lib/mail-templates";
import type { getEnquiry, getRelatedEnquiries } from "@/lib/admin-queries";

type Enquiry = NonNullable<Awaited<ReturnType<typeof getEnquiry>>>;

type Related = Awaited<ReturnType<typeof getRelatedEnquiries>>;

export function EnquiryDetail({
  enquiry: e,
  closeHref,
  now,
  agents,
  related,
  hrefFor,
}: {
  enquiry: Enquiry;
  closeHref: string;
  now: Date;
  agents: { id: string; name: string }[];
  related: Related;
  hrefFor: (id: string) => string;
}) {
  const due = followUpState(e.followUpAt, now);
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

      <p className="mt-4 text-sm break-words text-subtle">
        {e.email} · {e.phone}
      </p>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Contact">
        <li>
          <a href={telHref(e.phone)} className={secondaryButton}>
            Call
          </a>
        </li>
        {wa && (
          <li>
            <a href={wa} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
              WhatsApp
            </a>
          </li>
        )}
        <li>
          <a href={mailtoHref(e.email, subject)} className={secondaryButton}>
            Email
          </a>
        </li>
      </ul>

      {(e.assignedAgent || e.followUpAt) && (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          {e.assignedAgent && <span>With {e.assignedAgent.name}</span>}
          {e.assignedAgent && e.followUpAt && <span aria-hidden>·</span>}
          {e.followUpAt && (
            <>
              <span>Follow up {formatDate(e.followUpAt)}</span>
              {due === "overdue" && <Badge tone="alert">Overdue</Badge>}
              {due === "today" && <Badge tone="brand">Due today</Badge>}
            </>
          )}
        </p>
      )}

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

      <EnquiryUpdateForm
        key={e.id}
        id={e.id}
        status={e.status}
        notes={e.notes ?? ""}
        agents={agents}
        assignedAgentId={e.assignedAgentId ?? ""}
        listingAgent={e.property?.agent ?? undefined}
        followUp={followUpToInput(e.followUpAt)}
      />

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-6 border-t border-contrast/10 pt-5">
          <h3 id="related-heading" className="meta-label">
            Other enquiries from this person ({related.length})
          </h3>
          <p className="mt-1 text-xs text-subtle">Same email or phone number. Each stays a separate enquiry.</p>
          <ul className="mt-3 divide-y divide-contrast/10 text-sm">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={hrefFor(r.id)} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 hover:text-brand">
                  <span className="min-w-0 truncate">{r.property?.title ?? "General enquiry"}</span>
                  <span className="flex items-center gap-2 text-subtle">
                    <time dateTime={r.createdAt.toISOString()}>{formatDateTimeShort(r.createdAt)}</time>
                    <Badge tone="muted">{ENQUIRY_STATUS_LABEL[r.status]}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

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
