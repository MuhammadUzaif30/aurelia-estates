import { MediaImage } from "@/components/media-image";
import Link from "next/link";
import { ViewTransition } from "react";
import { BedDouble, Bath, Maximize } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PropertyCardView } from "@/lib/view-models";
import { FavoriteButton } from "./favorite-button";
import { StatusBadge } from "./status-badge";

// Presentational only (no server-only imports), so it renders from both
// Server Components and the client-side favourites page.
// On hover the photo eases in slightly and cross-fades to the second photo.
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
    <Link href={`/properties/${p.slug}`} className={cn("group block", className)}>
      <div className="on-dark relative aspect-[4/5] overflow-hidden rounded-xl bg-muted">
        {p.image && (
          <ViewTransition name={`photo-${p.slug}`} share="morph" default="none">
            <MediaImage
              src={p.image.url}
              alt={p.image.alt}
              fill
              sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
              priority={priority}
              className="object-cover transition-transform duration-[1.4s] ease-out-expo group-hover:scale-[1.04]"
            />
          </ViewTransition>
        )}
        {p.hoverImage && (
          <MediaImage
            src={p.hoverImage.url}
            alt=""
            aria-hidden
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            className="object-cover opacity-0 transition-[opacity,scale] duration-[1.4s] ease-out-expo group-hover:scale-[1.04] group-hover:opacity-100"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-canvas/70 via-transparent to-transparent" />

        <div className="absolute inset-x-4 top-4 flex items-start justify-between">
          <StatusBadge status={p.status} purpose={p.purpose} />
          <FavoriteButton slug={p.slug} title={p.title} />
        </div>

        <div className="absolute inset-x-5 bottom-5 flex gap-4 tabular-nums text-xs text-contrast/90">
          {p.bedrooms > 0 && (
            <span className="flex items-center gap-1.5">
              <BedDouble className="size-3.5" /> {p.bedrooms}
            </span>
          )}
          {p.bathrooms > 0 && (
            <span className="flex items-center gap-1.5">
              <Bath className="size-3.5" /> {p.bathrooms}
            </span>
          )}
          {p.area && (
            <span className="flex items-center gap-1.5">
              <Maximize className="size-3.5" /> {p.area}
            </span>
          )}
        </div>
      </div>

      <div className="mt-5 flex items-baseline justify-between gap-4">
        <h3 className="text-2xl leading-tight md:text-3xl">{p.title}</h3>
        <span className="shrink-0 tabular-nums text-sm text-brand">{p.price}</span>
      </div>
      <p className="mt-1.5 text-sm text-subtle">
        {p.typeLabel} · {p.location}
      </p>
    </Link>
  );
}

