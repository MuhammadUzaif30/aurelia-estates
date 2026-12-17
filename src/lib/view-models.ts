import type { PropertyCardData } from "@/lib/queries";
import { formatArea, formatLand, formatLandSqft, formatPrice, formatPriceShort, propertyTypeLabel } from "@/lib/format";
import { typeFields } from "@/lib/listing-schema";

/** Plain, serialisable card data: safe to pass to Client Components and server actions. */
export type PropertyCardView = {
  slug: string;
  title: string;
  tagline: string | null;
  price: string;
  /** Compact price for map pins, e.g. "85 Cr" */
  shortPrice: string;
  purpose: "SALE" | "RENT";
  status: "AVAILABLE" | "UNDER_OFFER" | "SOLD" | "RENTED";
  typeLabel: string;
  location: string;
  /** 0 when not stated or the type has none (a plot): hidden */
  bedrooms: number;
  /** 0 when not stated or the type has none (a plot): hidden */
  bathrooms: number;
  /** "" when there's no size to show */
  area: string;
  latitude: number;
  longitude: number;
  image: { url: string; alt: string } | null;
  hoverImage: { url: string; alt: string } | null;
};

export function toCardView(p: PropertyCardData): PropertyCardView {
  const tf = typeFields(p.type);
  return {
    slug: p.slug,
    title: p.title,
    tagline: p.tagline,
    price: formatPrice(p.priceCents, p.currency, p.purpose),
    shortPrice: formatPriceShort(p.priceCents, p.currency, p.purpose),
    purpose: p.purpose,
    status: p.status,
    typeLabel: propertyTypeLabel[p.type] ?? p.type,
    location: `${p.area}, ${p.city}`,
    bedrooms: tf.bedrooms ? p.bedrooms : 0,
    bathrooms: tf.bathrooms ? p.bathrooms : 0,
    // Houses, villas and plots are sized by land (kanal/marla); the rest by covered area
    area:
      tf.land && p.landMarla
        ? `${formatLand(p.landMarla)} · ${formatLandSqft(p.landMarla)}`
        : tf.coveredArea && p.areaSqft > 0
          ? formatArea(p.areaSqft)
          : "",
    latitude: p.latitude,
    longitude: p.longitude,
    image: p.images[0] ? { url: p.images[0].url, alt: p.images[0].alt } : null,
    hoverImage: p.images[1] ? { url: p.images[1].url, alt: p.images[1].alt } : null,
  };
}
