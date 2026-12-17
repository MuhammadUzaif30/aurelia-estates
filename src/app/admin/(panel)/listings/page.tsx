import type { Metadata } from "next";
import Link from "next/link";
import { Badge, controlClass, primaryButton, secondaryButton } from "@/components/admin/fields";
import { MediaImage } from "@/components/media-image";
import { CleanGetForm } from "@/components/admin/clean-get-form";
import { PageHeader } from "@/components/admin/page-header";
import { countAdminListings, getAdminListings } from "@/lib/admin-queries";
import { hasFilters, parseListingsQuery } from "@/lib/admin-listings-query";
import { PROPERTY_TYPES } from "@/lib/listing-schema";
import { requireAdmin } from "@/lib/auth";
import { formatPrice, propertyTypeLabel } from "@/lib/format";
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
  const sp = await searchParams;
  const query = parseListingsQuery(sp);
  const [listings, total] = await Promise.all([getAdminListings(query), countAdminListings()]);
  const filtered = hasFilters(query);

  const select = (name: "visibility" | "status" | "type" | "purpose", label: string, options: [string, string][]) => (
    <div className="space-y-1.5">
      <label htmlFor={`f-${name}`} className="field-label">
        {label}
      </label>
      <select id={`f-${name}`} name={name} defaultValue={query[name] ?? ""} className={controlClass}>
        <option value="">Any</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Listings"
        intro={`${total} in total. Drafts are only visible here.`}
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

      {/* A plain GET form: every search and filter is in the URL, so it can be bookmarked or shared */}
      <CleanGetForm action="/admin/listings" role="search" aria-label="Search listings" className="mb-6 space-y-4">
        <div className="flex gap-2">
          <label htmlFor="f-q" className="sr-only">
            Search by title, sector or city
          </label>
          <input id="f-q" name="q" type="search" defaultValue={query.q} placeholder="Search title, sector or city" className={controlClass} />
          <button type="submit" className={secondaryButton}>
            Search
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {select("visibility", "Visibility", [
            ["live", "Live"],
            ["draft", "Draft"],
          ])}
          {select("status", "Status", Object.entries(STATUS_LABEL))}
          {select("type", "Type", PROPERTY_TYPES.map((t) => [t, propertyTypeLabel[t]]))}
          {select("purpose", "For", [
            ["SALE", "Sale"],
            ["RENT", "Rent"],
          ])}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <button type="submit" className={secondaryButton}>
            Apply filters
          </button>
          {filtered && (
            <>
              <p role="status" className="text-subtle">
                {listings.length === 1 ? "1 listing matches" : `${listings.length} listings match`}
              </p>
              <Link href="/admin/listings" className="text-brand underline-offset-4 hover:underline">
                Clear search and filters
              </Link>
            </>
          )}
        </div>
      </CleanGetForm>

      {listings.length === 0 ? (
        <p className="border border-contrast/10 px-4 py-10 text-center text-subtle">
          {filtered ? "No listings match. Try fewer filters." : "No listings yet."}
        </p>
      ) : (
        <>
          {/* Phone: cards */}
          <ul className="divide-y divide-contrast/10 border-y border-contrast/10 md:hidden" aria-label="Listings">
            {listings.map((p) => (
              <li key={p.id} className="flex gap-3 py-3">
                <Cover url={p.images[0]?.url} />
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/listings/${p.id}`} className="block truncate font-medium hover:text-brand">
                    {p.title}
                  </Link>
                  <p className="truncate text-sm text-subtle">{[p.area, p.city].filter(Boolean).join(", ") || "No location yet"}</p>
                  <p className="mt-1 text-sm">
                    {p.priceCents > 0n ? formatPrice(p.priceCents, p.currency, p.purpose) : <span className="text-subtle">No price</span>}
                    <span className="text-subtle"> · {STATUS_LABEL[p.status]}</span>
                  </p>
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    {p.published ? <Badge tone="brand">Live</Badge> : <Badge tone="muted">Draft</Badge>}
                    {p.featured && <Badge tone="muted">Featured</Badge>}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {/* Tablet and up: a table. relative: the sr-only "Actions" label is absolutely
              positioned; without a containing block it escapes the scroll box */}
          <div className="relative hidden overflow-x-auto border border-contrast/10 md:block">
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
                      <div className="flex items-center gap-3">
                        <Cover url={p.images[0]?.url} />
                        <div className="min-w-0">
                          <Link href={`/admin/listings/${p.id}`} className="font-medium hover:text-brand">
                            {p.title}
                          </Link>
                          <p className="text-subtle">
                            {propertyTypeLabel[p.type]} · {[p.area, p.city].filter(Boolean).join(", ") || "No location yet"}
                          </p>
                        </div>
                      </div>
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
      )}
    </>
  );
}

/** The cover photo, small; decorative (the title next to it names the listing). */
function Cover({ url }: { url?: string }) {
  return (
    <div className="relative size-14 shrink-0 overflow-hidden bg-surface">
      {url && <MediaImage src={url} alt="" fill sizes="56px" className="object-cover" />}
    </div>
  );
}
