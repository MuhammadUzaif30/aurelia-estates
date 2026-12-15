import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/admin/fields";
import { PageHeader } from "@/components/admin/page-header";
import { getDashboard } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Dashboard" };

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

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
  const d = await getDashboard();

  const stats = [
    { label: "Live listings", value: d.published, href: "/admin/listings" },
    { label: "Drafts", value: d.drafts, href: "/admin/listings" },
    { label: "New enquiries", value: d.newEnquiries, href: "/admin/enquiries?status=NEW" },
  ];

  return (
    <>
      <PageHeader title={`Hello, ${admin.name}`} intro="What needs your attention today." />
      <dl className="grid gap-px border border-contrast/10 bg-contrast/10 sm:grid-cols-3">
        {stats.map((s) => {
          const body = (
            <>
              <dt className="meta-label">{s.label}</dt>
              <dd className="mt-2 font-display text-5xl">{s.value}</dd>
            </>
          );
          return s.href ? (
            <Link key={s.label} href={s.href} className="bg-canvas p-6 transition-colors hover:bg-surface">
              {body}
            </Link>
          ) : (
            <div key={s.label} className="bg-canvas p-6">
              {body}
            </div>
          );
        })}
      </dl>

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
                      {dateFmt.format(e.createdAt)}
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
