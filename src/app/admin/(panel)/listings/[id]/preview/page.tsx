import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/admin/back-link";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";
import { PropertyDetail } from "@/components/property/property-detail";
import { StatusBadge } from "@/components/property/status-badge";
import { getListingPreview } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";

// The admin layout already sets noindex; repeated here because a preview shows a draft
export const metadata: Metadata = { title: "Preview listing", robots: { index: false, follow: false } };

/** A draft (or live listing) as its public page will show it. Admin only; nothing here is public. */
export default function PreviewListingPage(props: PageProps<"/admin/listings/[id]/preview">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <PreviewContent {...props} />
    </Suspense>
  );
}

async function PreviewContent({ params }: PageProps<"/admin/listings/[id]/preview">) {
  await requireAdmin();
  const { id } = await params;
  const p = await getListingPreview(id);
  if (!p) notFound();

  return (
    <>
      <BackLink href={`/admin/listings/${p.id}`}>Back to editing</BackLink>
      <p role="status" className="mb-2 border-l-2 border-brand bg-surface px-4 py-3 text-sm">
        {p.published
          ? "Preview of a live listing. Visitors see this page at its web address."
          : "Preview of a draft. It isn't public: only signed-in admins can open this page."}
      </p>
      <PropertyDetail
        p={p}
        preview
        status={<StatusBadge status={p.status} purpose={p.purpose} className="border border-border" />}
        enquiry={
          <>
            <p className="eyebrow">Enquire</p>
            <p className="mt-3 font-display text-3xl leading-tight">Arrange a private viewing</p>
            <p className="mt-6 text-sm text-subtle">Visitors see the enquiry form here once the listing is live.</p>
          </>
        }
      />
    </>
  );
}
