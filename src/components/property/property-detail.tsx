import Link from "next/link";
import { Bath, BedDouble, CalendarDays, Car, Check, LandPlot, Maximize, Phone } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { AgentPortrait } from "@/components/agent/agent-portrait";
import { Reveal, SplitReveal } from "@/components/motion/reveal";
import { PropertyMap } from "@/components/properties/property-map";
import { FavoriteButton } from "@/components/property/favorite-button";
import { FloorPlan } from "@/components/property/floor-plan";
import { Gallery } from "@/components/property/gallery";
import { VirtualTour } from "@/components/property/virtual-tour";
import { formatArea, formatLand, formatLandSqft, formatPrice, propertyTypeLabel } from "@/lib/format";
import { typeFields } from "@/lib/listing-schema";
import { cn } from "@/lib/utils";

export type PropertyDetailData = Prisma.PropertyGetPayload<{ include: { images: true; agent: true } }>;

/**
 * The body of a listing page. The public page passes live (per-request) status and
 * enquiry panels and the similar listings; the admin draft preview passes static ones.
 */
export function PropertyDetail({
  p,
  status,
  enquiry,
  after,
  preview = false,
}: {
  p: PropertyDetailData;
  status: React.ReactNode;
  enquiry: React.ReactNode;
  after?: React.ReactNode;
  /** No saving to favourites: the listing isn't public */
  preview?: boolean;
}) {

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
            {status}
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
          <p className="tabular-nums text-3xl whitespace-nowrap text-brand">{price}</p>
          {!preview && <FavoriteButton slug={p.slug} title={p.title} className="border border-border" />}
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
            {enquiry}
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

      {after}
    </>
  );
}
