import type { Metadata } from "next";
import { BackLink } from "@/components/admin/back-link";
import { ListingForm } from "@/components/admin/listing-form";
import { PageHeader } from "@/components/admin/page-header";
import { getListingFormOptions } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "New listing" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function NewListingPage() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <NewListingPageContent />
    </Suspense>
  );
}

async function NewListingPageContent() {
  await requireAdmin();
  const options = await getListingFormOptions();
  return (
    <>
      <BackLink href="/admin/listings">Listings</BackLink>
      <PageHeader title="New listing" intro="Saved as a draft. Add photos, then publish when it's ready." />
      <div className="max-w-3xl">
        <ListingForm options={options} />
      </div>
    </>
  );
}
