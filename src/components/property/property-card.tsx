import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";
import { BedDouble, Bath, Maximize } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PropertyCardView } from "@/lib/view-models";
import { FavoriteButton } from "./favorite-button";
import { StatusBadge } from "./status-badge";
import { LiquidHover } from "@/components/motion/liquid-hover";

// Presentational only (no server-only imports), so it renders from both
// Server Components and the client-side favourites page.
// On fine pointers the LiquidHover shader melts photo 1 into photo 2; the CSS
// cross-fade is the fallback (touch, no WebGL, reduced motion).
// The first photo carries a shared view-transition name so it morphs into the
// detail page's hero image on navigation.

export function PropertyCard({
  property: p,
  priority,
  className,
}: {
  property: PropertyCardView;
  priority?: boolean;
  className?: string;
}) {
  return (
    <Link href={`/properties/${p.slug}`} className={cn("group block", className)} data-cursor="View">
      <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-muted">
        {p.image && (
          <ViewTransition name={`photo-${p.slug}`} share="morph" default="none">
            <Image
              src={p.image.url}
              alt={p.image.alt}
              fill
              sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
              priority={priority}
              className="object-cover transition-transform duration-[1.4s] ease-out-expo group-hover:scale-[1.06]"
            />
          </ViewTransition>
        )}
        {p.hoverImage && (
          <Image
            src={p.hoverImage.url}
            alt=""
            aria-hidden
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            className="liquid-fallback object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100"
          />
        )}
        <LiquidHover />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-transparent" />

        <div className="absolute inset-x-4 top-4 flex items-start justify-between">
          <StatusBadge status={p.status} purpose={p.purpose} />
          <FavoriteButton slug={p.slug} title={p.title} />
        </div>

        <div className="absolute inset-x-5 bottom-5 flex gap-4 font-mono text-xs text-bone/90">
          {p.bedrooms > 0 && (
            <span className="flex items-center gap-1.5">
              <BedDouble className="size-3.5" /> {p.bedrooms}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Bath className="size-3.5" /> {p.bathrooms}
          </span>
          <span className="flex items-center gap-1.5">
            <Maximize className="size-3.5" /> {p.area}
          </span>
        </div>
      </div>

      <div className="mt-5 flex items-baseline justify-between gap-4">
        <h3 className="text-2xl leading-tight md:text-3xl">{p.title}</h3>
        <span className="shrink-0 font-mono text-sm text-gold">{p.price}</span>
      </div>
      <p className="mt-1.5 text-sm text-stone">
        {p.typeLabel} · {p.location}
      </p>
    </Link>
  );
}

export function PropertyGrid({ properties, className }: { properties: PropertyCardView[]; className?: string }) {
  return (
    <ul className={cn("grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {properties.map((p, i) => (
        <li key={p.slug}>
          <PropertyCard property={p} priority={i < 3} />
        </li>
      ))}
    </ul>
  );
}
