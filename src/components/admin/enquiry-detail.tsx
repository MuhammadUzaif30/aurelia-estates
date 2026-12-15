import Link from "next/link";
import { Badge } from "@/components/admin/fields";
import { DealStatus, EnquiryUpdateForm, RetryEmailButton } from "@/components/admin/enquiry-controls";
import { mailtoHref, telHref, whatsappHref } from "@/lib/contact-links";
import type { getEnquiry } from "@/lib/admin-queries";

type Enquiry = NonNullable<Awaited<ReturnType<typeof getEnquiry>>>;

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

export function EnquiryDetail({ enquiry: e, closeHref }: { enquiry: Enquiry; closeHref: string }) {
  const wa = whatsappHref(e.phone);
  const subject = e.property ? `Your enquiry about ${e.property.title}` : "Your enquiry";

  return (
    <article aria-labelledby="enquiry-heading" className="border border-contrast/10 bg-surface p-5 md:p-6 lg:sticky lg:top-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="enquiry-heading" className="font-display text-3xl break-words">
            {e.name}
          </h2>
          <p className="mt-1 text-sm text-subtle">
            <time dateTime={e.createdAt.toISOString()}>{dateFmt.format(e.createdAt)}</time>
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
        {e.emailStatus === "PENDING" && <Badge tone="muted">Not sent yet</Badge>}
        {e.emailStatus === "FAILED" && (
          <>
            <Badge tone="alert">Email failed</Badge>
            <RetryEmailButton id={e.id} />
          </>
        )}
      </div>
      {e.emailStatus === "FAILED" && e.emailError && <p className="mt-1 text-xs text-subtle">{e.emailError}</p>}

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
