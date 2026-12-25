import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { EnquiryForm } from "@/components/property/enquiry-form";
import { StatusBadge } from "@/components/property/status-badge";
import { PropertyGrid } from "@/components/property/property-grid";
import { getPropertyAvailability, getPropertyBySlug, getSimilarProperties } from "@/lib/queries";
import { PropertyDetail } from "@/components/property/property-detail";
import { toCardView } from "@/lib/view-models";
import { BUILD_PLACEHOLDER_SLUG } from "@/lib/build-placeholder";

// Rendered per request, from the tagged "use cache" reads (no database query while cached).
// Next stamps a cached page when it's written, not when its render began, so a page that a
// visitor was loading during an admin's save would keep the old content for up to an hour
// (issue #9). The data cache stamps entries when they start, and doesn't have that gap.
export const instant = false;

// The build never reads the database (see docs/ROADMAP.md, phase 6). One placeholder
// satisfies cacheComponents' build-time validation; real listings render on their first
// request and their data is cached by the tagged "use cache" reads.
export async function generateStaticParams() {
  return [{ slug: BUILD_PLACEHOLDER_SLUG }];
}

export async function generateMetadata(props: PageProps<"/properties/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  if (slug === BUILD_PLACEHOLDER_SLUG) return { title: "Property not found" };
  await connection();
  const p = await getPropertyBySlug(slug);
  if (!p) return { title: "Property not found" };
  return {
    title: p.title,
    description: p.tagline ?? p.description.slice(0, 150),
    openGraph: { images: p.images[0] ? [{ url: p.images[0].url }] : [] },
  };
}

// Existence is decided here, outside any Suspense boundary, so an unknown or draft slug
// gets a real 404 status before anything streams.
export default async function PropertyPage(props: PageProps<"/properties/[slug]">) {
  const { slug } = await props.params;
  if (slug === BUILD_PLACEHOLDER_SLUG) notFound();
  await connection();
  const p = await getPropertyBySlug(slug);
  if (!p) notFound();

  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-28 md:px-10">
      <Link href="/properties" className="inline-flex items-center gap-2 text-sm text-subtle transition-colors hover:text-brand">
        <ArrowLeft className="size-4" /> All properties
      </Link>
      <PropertyDetail
        p={p}
        status={
          <Suspense fallback={<span aria-hidden className="inline-block h-[26px] w-[4.5rem] rounded-full border border-border" />}>
            <LiveStatusBadge slug={p.slug} purpose={p.purpose} />
          </Suspense>
        }
        enquiry={
          <Suspense fallback={<div aria-hidden className="min-h-[34rem]" />}>
            <LiveEnquiryPanel slug={p.slug} id={p.id} title={p.title} />
          </Suspense>
        }
        after={
          <Suspense>
            <Similar id={p.id} type={p.type} purpose={p.purpose} />
          </Suspense>
        }
      />
    </main>
  );
}

/*
 * Availability is read from the database on every request, not from the data cache: a
 * stale "for sale" on a sold home would mislead buyers (issue #9).
 */
async function LiveStatusBadge({ slug, purpose }: { slug: string; purpose: "SALE" | "RENT" }) {
  await connection();
  const live = await getPropertyAvailability(slug);
  if (!live) return null;
  return <StatusBadge status={live.status} purpose={purpose} className="border border-border" />;
}

async function LiveEnquiryPanel({ slug, id, title }: { slug: string; id: string; title: string }) {
  await connection();
  const live = await getPropertyAvailability(slug);
  if (!live) return null;
  return live.status === "SOLD" || live.status === "RENTED" ? (
    <div className="py-6">
      <p className="font-display text-3xl">This home has found its owner.</p>
      <p className="mt-3 text-subtle">Tell us what you loved about it and we&apos;ll find you something similar.</p>
      <EnquiryForm className="mt-8" />
    </div>
  ) : (
    <>
      <p className="eyebrow">Enquire</p>
      <p className="mt-3 font-display text-3xl leading-tight">Arrange a private viewing</p>
      <EnquiryForm propertyId={id} propertyTitle={title} className="mt-8" />
    </>
  );
}

async function Similar({ id, type, purpose }: { id: string; type: string; purpose: string }) {
  const similar = (await getSimilarProperties(id, type, purpose)).map(toCardView);
  if (similar.length === 0) return null;
  return (
    <section className="mt-24 md:mt-32">
      <div className="flex items-end justify-between border-b border-border pb-6">
        <h2 className="text-display-md">You may also like</h2>
        <Link href="/properties" className="text-sm text-subtle hover:text-brand">
          View all →
        </Link>
      </div>
      <PropertyGrid properties={similar} className="mt-10" />
    </section>
  );
}
