import type { Metadata } from "next";
import { ListingForm } from "@/components/admin/listing-form";
import { PageHeader } from "@/components/admin/page-header";
import { getListingFormOptions } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "New listing" };

export default async function NewListingPage() {
  await requireAdmin();
  const options = await getListingFormOptions();
  return (
    <>
      <PageHeader title="New listing" intro="Saved as a draft. Add photos, then publish when it's ready." />
      <ListingForm options={options} />
    </>
  );
}
