import type { Metadata } from "next";
import Link from "next/link";
import { Badge, controlClass, secondaryButton } from "@/components/admin/fields";
import { EnquiryDetail } from "@/components/admin/enquiry-detail";
import { PageHeader } from "@/components/admin/page-header";
import { getAgentOptions, getEnquiry, getInbox, getRelatedEnquiries } from "@/lib/admin-queries";
import { formatDateTimeShort } from "@/lib/format";
import { alertProblem } from "@/lib/mail-templates";
import { followUpState } from "@/lib/crm";
import { requireAdmin } from "@/lib/auth";
import { ENQUIRY_STATUS_LABEL, ENQUIRY_STATUSES, inboxHref, parseInboxQuery } from "@/lib/enquiry-schema";
import { cn } from "@/lib/utils";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Enquiries" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function EnquiriesPage(props: PageProps<"/admin/enquiries">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <EnquiriesPageContent {...props} />
    </Suspense>
  );
}

async function EnquiriesPageContent({ searchParams }: PageProps<"/admin/enquiries">) {
  await requireAdmin();
  const query = parseInboxQuery(await searchParams);
  const now = new Date();
  const [inbox, selected, agents] = await Promise.all([getInbox(query, now), query.id ? getEnquiry(query.id) : null, getAgentOptions()]);
  const related = selected ? await getRelatedEnquiries(selected) : [];
  const all = Object.values(inbox.counts).reduce<number>((a, b) => a + (b ?? 0), 0);

  return (
    <>
      <PageHeader title="Enquiries" intro="Newest first. Every lead is emailed to the team as it arrives." />

      {(inbox.alertProblems > 0 || query.alert) && (
        <p role="status" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-l-2 border-destructive bg-surface px-4 py-3 text-sm">
          {query.alert ? (
            <>
              <span>Showing leads whose team alert failed or never went out.</span>
              <Link href={inboxHref(query, { alert: undefined, page: 1, id: undefined })} className="text-brand underline-offset-4 hover:underline">
                Show all leads
              </Link>
            </>
          ) : (
            <>
              <span>
                {inbox.alertProblems === 1 ? "1 lead" : `${inbox.alertProblems} leads`} got no team alert email.
              </span>
              <Link href={inboxHref(query, { alert: "problem", page: 1, id: undefined })} className="text-brand underline-offset-4 hover:underline">
                Show {inbox.alertProblems === 1 ? "it" : "them"}
              </Link>
            </>
          )}
        </p>
      )}

      {query.follow && (
        <p role="status" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-l-2 border-brand bg-surface px-4 py-3 text-sm">
          <span>Showing open leads with a follow-up due today or earlier.</span>
          <Link href={inboxHref(query, { follow: undefined, page: 1, id: undefined })} className="text-brand underline-offset-4 hover:underline">
            Show all leads
          </Link>
        </p>
      )}

      <nav aria-label="Filter by status" className="-mx-1 mb-5 flex gap-1 overflow-x-auto pb-1">
        {[undefined, ...ENQUIRY_STATUSES].map((s) => {
          const active = query.status === s;
          const count = s ? (inbox.counts[s] ?? 0) : all;
          return (
            <Link
              key={s ?? "all"}
              href={inboxHref(query, { status: s, page: 1, id: undefined })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
                active ? "bg-contrast/8 text-contrast" : "text-subtle hover:text-contrast",
              )}
            >
              {s ? ENQUIRY_STATUS_LABEL[s] : "All"}
              <span className="tabular-nums text-xs text-subtle">{count}</span>
            </Link>
          );
        })}
      </nav>

      <form action="/admin/enquiries" role="search" className="mb-6 flex gap-2">
        {query.status && <input type="hidden" name="status" value={query.status} />}
        {query.alert && <input type="hidden" name="alert" value={query.alert} />}
        {query.follow && <input type="hidden" name="follow" value={query.follow} />}
        <label htmlFor="q" className="sr-only">
          Search enquiries
        </label>
        <input id="q" name="q" type="search" defaultValue={query.q} placeholder="Search name, email or phone" className={controlClass} />
        <button type="submit" className={secondaryButton}>
          Search
        </button>
      </form>

      <div className={cn("grid gap-8", selected && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
        {selected && (
          <div className="lg:order-2">
            <EnquiryDetail
              enquiry={selected}
              closeHref={inboxHref(query, { id: undefined })}
              now={now}
              agents={agents}
              related={related}
              hrefFor={(id) => inboxHref(query, { id })}
            />
          </div>
        )}
        <section aria-label="Enquiries" className="min-w-0 lg:order-1">
          {inbox.rows.length === 0 ? (
            <p className="border border-contrast/10 px-4 py-10 text-center text-subtle">
              {query.q ? `No enquiries match “${query.q}”.` : "No enquiries here yet."}
            </p>
          ) : (
            <ul className="divide-y divide-contrast/10 border-y border-contrast/10">
              {inbox.rows.map((e) => (
                <li key={e.id}>
                  <Link
                    href={inboxHref(query, { id: e.id })}
                    aria-current={selected?.id === e.id ? "true" : undefined}
                    className={cn(
                      "flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-3 py-3 transition-colors hover:bg-surface",
                      selected?.id === e.id && "bg-surface",
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{e.name}</p>
                      <p className="truncate text-sm text-subtle">
                        {e.email} · {e.phone}
                      </p>
                      <p className="truncate text-sm text-subtle">
                        {e.property?.title ?? "General enquiry"}
                        {e.assignedAgent && ` · ${e.assignedAgent.name}`}
                      </p>
                    </div>
                    <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-col sm:items-end sm:gap-1.5">
                      <time className="text-sm whitespace-nowrap text-subtle" dateTime={e.createdAt.toISOString()}>
                        {formatDateTimeShort(e.createdAt)}
                      </time>
                      <span className="flex flex-wrap gap-1.5 sm:justify-end">
                        {e.status === "NEW" ? <Badge tone="brand">New</Badge> : <Badge tone="muted">{ENQUIRY_STATUS_LABEL[e.status]}</Badge>}
                        {alertProblem(e.emailStatus, e.updatedAt, now) === "failed" && <Badge tone="alert">Email failed</Badge>}
                        {alertProblem(e.emailStatus, e.updatedAt, now) === "stuck" && <Badge tone="alert">Alert not sent</Badge>}
                        {e.status !== "CLOSED_WON" && e.status !== "CLOSED_LOST" && followUpState(e.followUpAt, now) === "overdue" && (
                          <Badge tone="alert">Follow-up overdue</Badge>
                        )}
                        {e.status !== "CLOSED_WON" && e.status !== "CLOSED_LOST" && followUpState(e.followUpAt, now) === "today" && (
                          <Badge tone="brand">Follow up today</Badge>
                        )}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {inbox.pages > 1 && (
            <nav aria-label="Pages" className="mt-5 flex items-center justify-between text-sm">
              {query.page > 1 ? (
                <Link href={inboxHref(query, { page: query.page - 1, id: undefined })} className="text-subtle hover:text-contrast">
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="text-subtle tabular-nums">
                Page {query.page} of {inbox.pages}
              </span>
              {query.page < inbox.pages ? (
                <Link href={inboxHref(query, { page: query.page + 1, id: undefined })} className="text-subtle hover:text-contrast">
                  Older →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </section>
      </div>
    </>
  );
}
