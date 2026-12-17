"use client";

import { MediaImage } from "@/components/media-image";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Bath, BedDouble, Maximize } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PropertyCardView } from "@/lib/view-models";
import { StatusBadge } from "@/components/property/status-badge";

/**
 * Featured homes as an editorial index: a numbered list beside one large
 * photo that stays in view and cross-fades to whichever home is hovered or
 * focused. On small screens each row carries its own thumbnail instead.
 */
export function FeaturedIndex({ homes }: { homes: PropertyCardView[] }) {
  const [active, setActive] = useState(0);
  const current = homes[active];
  if (!current) return null;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      {/* Preview (desktop) */}
      <div className="relative hidden lg:block">
        <div className="sticky top-28">
          <div className="on-dark relative aspect-[4/5] overflow-hidden rounded-xl bg-muted">
            {homes.map((h, i) =>
              h.image ? (
                <MediaImage
                  key={h.slug}
                  src={h.image.url}
                  alt={i === active ? h.image.alt : ""}
                  aria-hidden={i !== active}
                  fill
                  sizes="(min-width: 1280px) 34rem, 40vw"
                  className={cn(
                    "object-cover transition-[opacity,scale] duration-[1.2s] ease-out-expo",
                    i === active ? "scale-100 opacity-100" : "scale-[1.04] opacity-0",
                  )}
                />
              ) : null,
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-canvas/75 via-canvas/5 to-transparent" />
            <div className="absolute top-4 left-4">
              <StatusBadge status={current.status} purpose={current.purpose} />
            </div>
            <div className="absolute inset-x-6 bottom-6">
              <p className="tabular-nums text-xs text-contrast/70">{String(active + 1).padStart(2, "0")} / {String(homes.length).padStart(2, "0")}</p>
              {current.tagline && <p className="mt-2 max-w-sm font-display text-2xl leading-snug text-contrast">{current.tagline}</p>}
            </div>
          </div>
        </div>
      </div>

      {/* Index */}
      <ol className="border-t border-border">
        {homes.map((h, i) => (
          <li key={h.slug} className="border-b border-border">
            <Link
              href={`/properties/${h.slug}`}
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 py-6 outline-none sm:gap-6 md:py-8"
            >
              {/* Thumbnail (mobile/tablet) or index number (desktop) */}
              <span className="relative block size-20 overflow-hidden rounded-lg bg-muted sm:size-24 lg:hidden">
                {h.image && <MediaImage src={h.image.url} alt="" fill sizes="96px" className="object-cover" />}
              </span>
              <span
                className={cn(
                  "hidden w-8 tabular-nums text-xs transition-colors duration-500 lg:block",
                  i === active ? "text-brand" : "text-subtle",
                )}
              >
                {String(i + 1).padStart(2, "0")}
              </span>

              <span className="min-w-0">
                <span
                  className={cn(
                    "block font-display text-2xl leading-tight text-balance transition-[color,translate] duration-500 ease-out-expo sm:text-3xl md:text-4xl lg:truncate lg:text-4xl xl:text-5xl",
                    i === active ? "text-contrast lg:translate-x-2" : "text-contrast lg:text-contrast/55 lg:group-hover:text-contrast",
                    "group-focus-visible:text-brand",
                  )}
                >
                  {h.title}
                </span>
                <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-subtle">
                  <span>
                    {h.typeLabel} · {h.location}
                  </span>
                  <span className="hidden items-center gap-3 tabular-nums text-xs sm:flex">
                    {h.bedrooms > 0 && (
                      <span className="flex items-center gap-1.5">
                        <BedDouble className="size-3.5" /> {h.bedrooms}
                      </span>
                    )}
                    {h.bathrooms > 0 && (
                      <span className="flex items-center gap-1.5">
                        <Bath className="size-3.5" /> {h.bathrooms}
                      </span>
                    )}
                    {h.area && (
                      <span className="flex items-center gap-1.5">
                        <Maximize className="size-3.5" /> {h.area}
                      </span>
                    )}
                  </span>
                </span>
              </span>

              <span className="flex flex-col items-end gap-3">
                <span className="tabular-nums text-sm whitespace-nowrap text-brand">{h.price}</span>
                <span
                  className={cn(
                    "grid size-9 place-items-center rounded-full border transition-colors duration-500",
                    i === active
                      ? "border-border text-subtle lg:border-brand lg:bg-brand lg:text-canvas"
                      : "border-border text-subtle group-hover:border-contrast/40",
                  )}
                >
                  <ArrowUpRight className="size-4" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
