import type { Metadata } from "next";
import { AgentPortrait } from "@/components/agent/agent-portrait";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft, Bath, BedDouble, CalendarDays, Car, Check, LandPlot, Maximize, Phone } from "lucide-react";
import { Gallery } from "@/components/property/gallery";
import { EnquiryForm } from "@/components/property/enquiry-form";
import { FavoriteButton } from "@/components/property/favorite-button";
import { StatusBadge } from "@/components/property/status-badge";
import { PropertyGrid } from "@/components/property/property-grid";
import { PropertyMap } from "@/components/properties/property-map";
import { FloorPlan } from "@/components/property/floor-plan";
import { VirtualTour } from "@/components/property/virtual-tour";
import { Reveal, SplitReveal } from "@/components/motion/reveal";
import { cn } from "@/lib/utils";
import { formatArea, formatLand, formatLandSqft, formatPrice, propertyTypeLabel } from "@/lib/format";
import { typeFields } from "@/lib/listing-schema";
import { getPropertyAvailability, getPropertyBySlug, getSimilarProperties } from "@/lib/queries";
import { toCardView } from "@/lib/view-models";
import { BUILD_PLACEHOLDER_SLUG } from "@/lib/build-placeholder";

// The build never reads the database (see docs/ROADMAP.md, phase 6). One placeholder
// satisfies cacheComponents' build-time validation; real listings render on their first
// request, are cached by the tagged "use cache" reads, and are then served as static.
export async function generateStaticParams() {
  return [{ slug: BUILD_PLACEHOLDER_SLUG }];
}

export async function generateMetadata(props: PageProps<"/properties/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  if (slug === BUILD_PLACEHOLDER_SLUG) return { title: "Property not found" };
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
  const p = await getPropertyBySlug(slug);
  if (!p) notFound();

  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-28 md:px-10">
      <Link href="/properties" className="inline-flex items-center gap-2 text-sm text-subtle transition-colors hover:text-brand">
        <ArrowLeft className="size-4" /> All properties
      </Link>
      <PropertyDetail p={p} />
    </main>
  );
}

function PropertyDetail({ p }: { p: NonNullable<Awaited<ReturnType<typeof getPropertyBySlug>>> }) {
  const slug = p.slug;

  const price = formatPrice(p.priceCents, p.currency, p.purpose);
  // Only what this type of property has, and only what was stated (0 means not stated)
  const tf = typeFields(p.type);
  const specs = [
    tf.bedrooms && p.bedrooms > 0 && { icon: BedDouble, label: "Bedrooms", value: p.bedrooms },
    tf.bathrooms && p.bathrooms > 0 && { icon: Bath, label: p.type === "COMMERCIAL" ? "Washrooms" : "Bathrooms", value: p.bathrooms },
    tf.land && p.landMarla && {
      icon: LandPlot,
      label: "Plot",
      value: formatLand(p.landMarla),
      // Marla count and sq ft equivalent, for buyers who think in either
      note: `${p.landMarla} Marla · ${formatLandSqft(p.landMarla)}`,
    },
    tf.coveredArea && p.areaSqft > 0 && { icon: Maximize, label: "Covered area", value: formatArea(p.areaSqft) },
    tf.parking && p.parking > 0 && { icon: Car, label: "Parking", value: p.parking },
    tf.yearBuilt && p.yearBuilt && { icon: CalendarDays, label: "Built", value: p.yearBuilt },
  ].filter(Boolean) as { icon: typeof Bath; label: string; value: string | number; note?: string }[];

  return (
    <>
      <header className="mt-8 flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div>
          <div className="flex items-center gap-3">
            <Suspense fallback={<span aria-hidden className="inline-block h-[26px] w-[4.5rem] rounded-full border border-border" />}>
              <LiveStatusBadge slug={slug} purpose={p.purpose} />
            </Suspense>
            <span className="eyebrow">
              {propertyTypeLabel[p.type]} · {p.area}, {p.city}
            </span>
          </div>
          <SplitReveal as="h1" immediate by="words" className="mt-5 text-display-lg leading-[0.95]">
            {p.title}
          </SplitReveal>
          {p.tagline && <p className="mt-3 font-display text-2xl text-subtle italic">{p.tagline}</p>}
        </div>
        <div className="flex items-center gap-4">
          <p className="tabular-nums text-3xl text-brand">{price}</p>
          <FavoriteButton slug={p.slug} title={p.title} className="border border-border" />
        </div>
      </header>

      <div className="mt-10">
        <Gallery images={p.images.map((i) => ({ url: i.url, alt: i.alt }))} title={p.title} slug={p.slug} />
      </div>

      <div className="mt-16 grid gap-16 lg:grid-cols-[1fr_22rem] lg:gap-12 xl:grid-cols-[1fr_26rem] xl:gap-16">
        <div>
          {/* 4 or 5 specs: one row of equal columns. 6 (houses with a plot size): two rows of three. No empty cell either way. */}
          <dl
            className={cn(
              "grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border",
              specs.length > 5 ? "sm:grid-cols-3" : "sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none",
            )}
          >
            {specs.map(({ icon: Icon, label, value, note }) => (
              <div key={label} className="bg-background p-5">
                <Icon className="size-5 text-brand" />
                <dt className="meta-label mt-4">{label}</dt>
                <dd className="mt-1 font-display text-2xl whitespace-nowrap">{value}</dd>
                {note && <dd className="mt-1 text-xs text-subtle tabular-nums">{note}</dd>}
              </div>
            ))}
          </dl>

          {p.tourUrl && (
            <Reveal className="mt-10">
              <VirtualTour url={p.tourUrl} title={p.title} />
            </Reveal>
          )}

          <section className="mt-16">
            <p className="eyebrow">{tf.bedrooms ? "About this home" : "About this property"}</p>
            <SplitReveal as="p" by="lines" className="mt-6 text-xl leading-relaxed text-contrast/90 md:text-2xl">
              {p.description}
            </SplitReveal>
          </section>

          {/* Drawn from the room count and area, so only for types with rooms (never a plot) */}
          {tf.floorPlan && p.areaSqft > 0 && (
            <section className="mt-16">
              <p className="eyebrow">Floor plan</p>
              <div className="mt-6 rounded-xl border border-border p-6 md:p-8">
                <FloorPlan type={p.type} bedrooms={p.bedrooms} areaSqft={p.areaSqft} />
              </div>
            </section>
          )}

          {p.amenities.length > 0 && (
            <section className="mt-16">
              <p className="eyebrow">Amenities</p>
              <Reveal as="ul" stagger={0.05} y={16} className="mt-6 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {p.amenities.map((a) => (
                  <li key={a} className="flex items-center gap-3 border-b border-border pb-4">
                    <Check className="size-4 text-brand" /> {a}
                  </li>
                ))}
              </Reveal>
            </section>
          )}

          <section className="mt-16">
            <p className="eyebrow">Location</p>
            <p className="mt-4 text-subtle">{p.address}</p>
            <PropertyMap
              properties={[{ slug: p.slug, title: p.title, price, latitude: p.latitude, longitude: p.longitude }]}
              variant="detail"
              className="mt-6 h-[28rem] overflow-hidden rounded-xl border border-border"
            />
          </section>
        </div>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="rounded-2xl border border-border bg-surface p-8">
            <Suspense fallback={<div aria-hidden className="min-h-[34rem]" />}>
              <LiveEnquiryPanel slug={slug} id={p.id} title={p.title} />
            </Suspense>
          </div>

          {p.agent && (
            <Link
              href={`/agents/${p.agent.slug}`}
              className="mt-6 flex items-center gap-4 rounded-2xl border border-border p-5 transition-colors hover:border-brand/40"
            >
              <div className="relative size-14 shrink-0 overflow-hidden rounded-full">
                <AgentPortrait name={p.agent.name} photoUrl={p.agent.photoUrl} sizes="56px" monogramClassName="text-xl" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{p.agent.name}</p>
                <p className="truncate text-sm text-subtle">{p.agent.title}</p>
              </div>
              <Phone className="size-4 text-brand" />
            </Link>
          )}
        </aside>
      </div>

      <Suspense>
        <Similar id={p.id} type={p.type} purpose={p.purpose} />
      </Suspense>
    </>
  );
}

/*
 * Availability is read fresh on every request, outside the prerendered shell and the
 * data cache: after an admin marks a listing sold, other visitors would otherwise see
 * the old status once (issue #9). Everything else on the page stays prerendered.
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
