import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/admin/fields";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { getDashboard } from "@/lib/admin-queries";
import { isPlaceholderEmail } from "@/lib/deliverability";
import { env } from "@/lib/env";
import { formatDateTimeShort } from "@/lib/format";
import { resolveNotifyAddress } from "@/lib/mail-templates";
import { requireAdmin } from "@/lib/auth";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function DashboardPage() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <DashboardPageContent />
    </Suspense>
  );
}

async function DashboardPageContent() {
  const admin = await requireAdmin();
  const d = await getDashboard(new Date());
  // Where enquiry alerts go right now, and whether anyone can receive them there
  const alertTo = resolveNotifyAddress(env.ENQUIRY_NOTIFY_EMAIL, d.siteEmail);
  const alertToProblem = !alertTo ? "missing" : isPlaceholderEmail(alertTo) ? "placeholder" : null;

  const stats = [
    { label: "Live listings", value: d.published, href: "/admin/listings" },
    { label: "Drafts", value: d.drafts, href: "/admin/listings" },
    { label: "New enquiries", value: d.newEnquiries, href: "/admin/enquiries?status=NEW" },
  ];

  return (
    <>
      <PageHeader title={`Hello, ${admin.name}`} intro="What needs your attention today." />
      <dl className="grid gap-px border border-contrast/10 bg-contrast/10 sm:grid-cols-3">
        {/* Each stat is a <div> group (valid inside <dl>); a linked stat's label is the link,
            stretched over the whole card so the click area is unchanged */}
        {stats.map((s) => (
          <div
            key={s.label}
            className={cn("relative bg-canvas p-6", s.href && "transition-colors focus-within:bg-surface hover:bg-surface")}
          >
            <dt className="meta-label">
              {s.href ? (
                <Link href={s.href} className="after:absolute after:inset-0 focus-visible:outline-none">
                  {s.label}
                </Link>
              ) : (
                s.label
              )}
            </dt>
            <dd className="mt-2 font-display text-5xl">{s.value}</dd>
          </div>
        ))}
      </dl>

      {alertToProblem && env.STRICT_DELIVERY && (
        <p role="alert" className="mt-8 border-l-2 border-destructive bg-surface px-5 py-4">
          <span className="font-medium">
            {alertToProblem === "missing"
              ? "Enquiry alerts have nowhere to go."
              : `Enquiry alerts go to ${alertTo}, which can't receive mail.`}
          </span>{" "}
          <Link href="/admin/settings" className="text-sm text-brand underline-offset-4 hover:underline">
            Set the team email in Settings
          </Link>
        </p>
      )}
      {!env.STRICT_DELIVERY && (alertToProblem || env.AWS_ENDPOINT_URL) && (
        <p className="mt-8 text-sm text-subtle">
          Test setup: enquiry alerts go to {alertTo ?? "no address"}
          {env.AWS_ENDPOINT_URL ? ", and email and uploads are caught by LocalStack." : "."}
          {alertToProblem && " A real deployment refuses placeholder addresses."}
        </p>
      )}

      {d.alertProblems > 0 && (
        <p role="status" className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 border-l-2 border-destructive bg-surface px-5 py-4">
          <span className="font-medium">
            {d.alertProblems === 1 ? "1 lead" : `${d.alertProblems} leads`} got no team alert email.
          </span>
          <Link href="/admin/enquiries?alert=problem" className="text-sm text-brand underline-offset-4 hover:underline">
            Review {d.alertProblems === 1 ? "it" : "them"}
          </Link>
        </p>
      )}

      {d.liveIncomplete.length > 0 && (
        <section aria-labelledby="live-incomplete-heading" className="mt-8 border-l-2 border-destructive bg-surface px-5 py-4">
          <h2 id="live-incomplete-heading" className="font-medium">
            {d.liveIncomplete.length === 1 ? "1 live listing is" : `${d.liveIncomplete.length} live listings are`} missing details
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {d.liveIncomplete.map((l) => (
              <li key={l.id}>
                <Link href={`/admin/listings/${l.id}`} className="underline-offset-4 hover:underline">
                  {l.title}
                </Link>
                <span className="text-subtle">: {l.problems.join(", ").toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-12">
        <h2 className="font-display text-2xl">Latest enquiries</h2>
        {d.recentEnquiries.length === 0 ? (
          <p className="mt-4 text-subtle">No enquiries yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-contrast/10 border-y border-contrast/10">
            {d.recentEnquiries.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/admin/enquiries?id=${e.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 transition-colors hover:bg-surface/60"
                >
                  <div className="min-w-0">
                    <p className="truncate">{e.name}</p>
                    <p className="truncate text-sm text-subtle">{e.property?.title ?? "General enquiry"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {e.status === "NEW" && <Badge tone="brand">New</Badge>}
                    <time className="text-sm text-subtle" dateTime={e.createdAt.toISOString()}>
                      {formatDateTimeShort(e.createdAt)}
                    </time>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
