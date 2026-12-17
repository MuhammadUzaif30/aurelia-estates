import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/admin/back-link";
import { Badge, NeedNote } from "@/components/admin/fields";
import { FocusOnMount } from "@/components/admin/focus-on-mount";
import { DeleteListingButton } from "@/components/admin/delete-listing-button";
import { ListingForm, type ListingFormValues } from "@/components/admin/listing-form";
import { PageHeader } from "@/components/admin/page-header";
import { PhotoManager } from "@/components/admin/photo-manager";
import { TourManager } from "@/components/admin/tour-manager";
import { getListingForEdit, getListingFormOptions } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { fromMarla } from "@/lib/listing-schema";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Edit listing" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function EditListingPage(props: PageProps<"/admin/listings/[id]">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <EditListingPageContent {...props} />
    </Suspense>
  );
}

async function EditListingPageContent({ params, searchParams }: PageProps<"/admin/listings/[id]">) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [p, options] = await Promise.all([getListingForEdit(id), getListingFormOptions()]);
  if (!p) notFound();

  const land = fromMarla(p.landMarla);
  const values: ListingFormValues = {
    id: p.id,
    title: p.title,
    slug: p.slug,
    tagline: p.tagline ?? "",
    description: p.description,
    type: p.type,
    purpose: p.purpose,
    status: p.status,
    featured: p.featured,
    agentId: p.agentId ?? "",
    pricePkr: p.priceCents > 0n ? String(p.priceCents / 100n) : "",
    kanal: p.landMarla ? String(land.kanal) : "",
    marla: p.landMarla ? String(land.marla) : "",
    areaSqft: p.areaSqft ? String(p.areaSqft) : "",
    // 0 means "not stated": shown blank, like a new listing
    bedrooms: p.bedrooms ? String(p.bedrooms) : "",
    bathrooms: p.bathrooms ? String(p.bathrooms) : "",
    parking: p.parking ? String(p.parking) : "",
    yearBuilt: p.yearBuilt ? String(p.yearBuilt) : "",
    amenities: p.amenities.join(", "),
    address: p.address,
    area: p.area,
    city: p.city,
    latitude: p.latitude || p.longitude ? String(p.latitude) : "",
    longitude: p.latitude || p.longitude ? String(p.longitude) : "",
    videoUrl: p.videoUrl ?? "",
    published: p.published,
    imageCount: p.images.length,
  };

  return (
    <>
      <BackLink href="/admin/listings">Listings</BackLink>
      <PageHeader
        title={p.title}
        intro={p.published ? undefined : "Draft: only visible in the admin."}
        actions={
          <div className="flex items-center gap-3">
            {p.published ? <Badge tone="brand">Live</Badge> : <Badge tone="muted">Draft</Badge>}
            {p.published ? (
              <Link href={`/properties/${p.slug}`} className="text-sm text-subtle hover:text-contrast">
                View on site
              </Link>
            ) : (
              <Link href={`/admin/listings/${p.id}/preview`} className="text-sm text-subtle hover:text-contrast">
                Preview
              </Link>
            )}
          </div>
        }
      />
      <div className="max-w-3xl">
        <ListingForm options={options} values={values} />
        <section id="photos" aria-labelledby="photos-heading" className="mt-14 scroll-mt-6 border-t border-contrast/10 pt-6">
          <h2 id="photos-heading" tabIndex={-1} className="mb-5 font-display text-2xl outline-none">
            Photos
            <NeedNote need="publish" />
          </h2>
          {sp.created && (
            <p role="status" className="mb-5 border-l-2 border-brand bg-surface px-4 py-3 text-sm">
              Draft created. Add photos, then publish when it&apos;s ready.
            </p>
          )}
          {/* After the first save the next step is photos: land there */}
          {sp.created && <FocusOnMount id="photos-heading" />}
          <PhotoManager propertyId={p.id} photos={p.images} />
        </section>
        <section aria-labelledby="tour-heading" className="mt-14 border-t border-contrast/10 pt-6">
          <h2 id="tour-heading" className="mb-5 font-display text-2xl">
            360° tour
          </h2>
          <TourManager propertyId={p.id} tourUrl={p.tourUrl} publicPath={p.published ? `/properties/${p.slug}` : undefined} />
        </section>
      </div>
      <div className="mt-16 border-t border-contrast/10 pt-6">
        <DeleteListingButton id={p.id} title={p.title} />
      </div>
    </>
  );
}
