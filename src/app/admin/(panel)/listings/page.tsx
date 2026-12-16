import type { Metadata } from "next";
import Link from "next/link";
import { Badge, primaryButton } from "@/components/admin/fields";
import { PageHeader } from "@/components/admin/page-header";
import { getAdminListings } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Listings" };

const STATUS_LABEL = { AVAILABLE: "Available", UNDER_OFFER: "Under offer", SOLD: "Sold", RENTED: "Rented" } as const;

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function ListingsPage(props: PageProps<"/admin/listings">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <ListingsPageContent {...props} />
    </Suspense>
  );
}

async function ListingsPageContent({ searchParams }: PageProps<"/admin/listings">) {
  await requireAdmin();
  const [listings, sp] = await Promise.all([getAdminListings(), searchParams]);

  return (
    <>
      <PageHeader
        title="Listings"
        intro={`${listings.length} in total. Drafts are only visible here.`}
        actions={
          <Link href="/admin/listings/new" className={primaryButton}>
            New listing
          </Link>
        }
      />
      {sp.deleted && (
        <p role="status" className="mb-6 border-l-2 border-brand bg-surface px-4 py-3 text-sm">
          Listing deleted.
        </p>
      )}
      {/* relative: the sr-only "Actions" label is absolutely positioned; without a containing
          block here it escapes the scroll box and widens the whole page on a phone */}
      <div className="relative overflow-x-auto border border-contrast/10">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-surface text-subtle">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Listing</th>
              <th scope="col" className="px-4 py-3 font-medium">Price</th>
              <th scope="col" className="px-4 py-3 font-medium">Status</th>
              <th scope="col" className="px-4 py-3 font-medium">Visibility</th>
              <th scope="col" className="px-4 py-3 font-medium">Photos</th>
              <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-contrast/10">
            {listings.map((p) => (
              <tr key={p.id} className="transition-colors hover:bg-surface/60">
                <td className="px-4 py-3">
                  <Link href={`/admin/listings/${p.id}`} className="font-medium hover:text-brand">
                    {p.title}
                  </Link>
                  <p className="text-subtle">{[p.area, p.city].filter(Boolean).join(", ") || "No location yet"}</p>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {p.priceCents > 0n ? formatPrice(p.priceCents, p.currency, p.purpose) : <span className="text-subtle">Not set</span>}
                </td>
                <td className="px-4 py-3">{STATUS_LABEL[p.status]}</td>
                <td className="px-4 py-3">
                  <span className="flex flex-wrap gap-1.5">
                    {p.published ? <Badge tone="brand">Live</Badge> : <Badge tone="muted">Draft</Badge>}
                    {p.featured && <Badge tone="muted">Featured</Badge>}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums">{p._count.images}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Link href={`/admin/listings/${p.id}`} className="text-subtle hover:text-contrast">
                    Edit
                  </Link>
                  {p.published && (
                    <Link href={`/properties/${p.slug}`} className="ml-4 text-subtle hover:text-contrast">
                      View
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
