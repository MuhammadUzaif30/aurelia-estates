import type { PropertyCardData } from "@/lib/queries";
import { formatArea, formatPrice, propertyTypeLabel } from "@/lib/format";

/** Plain, serialisable card data: safe to pass to Client Components and server actions. */
export type PropertyCardView = {
  slug: string;
  title: string;
  tagline: string | null;
  price: string;
  purpose: "SALE" | "RENT";
  status: "AVAILABLE" | "UNDER_OFFER" | "SOLD" | "RENTED";
  typeLabel: string;
  location: string;
  bedrooms: number;
  bathrooms: number;
  area: string;
  latitude: number;
  longitude: number;
  image: { url: string; alt: string } | null;
  hoverImage: { url: string; alt: string } | null;
};

export function toCardView(p: PropertyCardData): PropertyCardView {
  return {
    slug: p.slug,
    title: p.title,
    tagline: p.tagline,
    price: formatPrice(p.priceCents, p.currency, p.purpose),
    purpose: p.purpose,
    status: p.status,
    typeLabel: propertyTypeLabel[p.type] ?? p.type,
    location: `${p.area}, ${p.city}`,
    bedrooms: p.bedrooms,
    bathrooms: p.bathrooms,
    area: formatArea(p.areaSqft),
    latitude: p.latitude,
    longitude: p.longitude,
    image: p.images[0] ? { url: p.images[0].url, alt: p.images[0].alt } : null,
    hoverImage: p.images[1] ? { url: p.images[1].url, alt: p.images[1].alt } : null,
  };
}
