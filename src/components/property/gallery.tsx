"use client";

import { MediaImage } from "@/components/media-image";
import { useCallback, useEffect, useState, ViewTransition } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Img = { url: string; alt: string };

// Mosaic + full-screen lightbox with keyboard and swipe support.
// The hero photo shares a view-transition name with the property card, so it
// morphs from the card into place when you navigate here.

export function Gallery({ images, title, slug }: { images: Img[]; title: string; slug: string }) {
  const [index, setIndex] = useState<number | null>(null);
  const open = index !== null;

  const go = useCallback(
    (dir: 1 | -1) => setIndex((i) => (i === null ? i : (i + dir + images.length) % images.length)),
    [images.length],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIndex(null);
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, go]);

  if (images.length === 0) return null;
  const [hero, ...rest] = images;

  // Shown on the cover and repeated in its accessible name (WCAG 2.5.3)
  const photoCount = `${images.length} ${images.length === 1 ? "photo" : "photos"}`;

  return (
    <>
      <div className="grid gap-3 md:grid-cols-4 md:grid-rows-2">
        <button
          type="button"
          onClick={() => setIndex(0)}
          className="group relative aspect-[4/3] overflow-hidden rounded-xl md:col-span-3 md:row-span-2 md:aspect-auto md:min-h-[32rem]"
          aria-label={`Open gallery: ${hero.alt}, ${photoCount}`}
        >
          <ViewTransition name={`photo-${slug}`} share="morph" default="none">
            <MediaImage src={hero.url} alt={hero.alt} fill priority sizes="(min-width: 768px) 75vw, 100vw" className="object-cover transition-transform duration-[1.4s] ease-out-expo group-hover:scale-[1.03]" />
          </ViewTransition>
          <span className="on-dark absolute right-4 bottom-4 flex items-center gap-2 rounded-full bg-canvas/70 px-4 py-2 text-xs backdrop-blur">
            <Expand className="size-3.5" /> {photoCount}
          </span>
        </button>
        {rest.slice(0, 2).map((img, i) => (
          <button
            key={img.url}
            type="button"
            onClick={() => setIndex(i + 1)}
            className="group relative hidden overflow-hidden rounded-xl md:block"
            aria-label={`Open gallery: ${img.alt}`}
          >
            <MediaImage src={img.url} alt={img.alt} fill sizes="25vw" className="object-cover transition-transform duration-[1.4s] ease-out-expo group-hover:scale-105" />
          </button>
        ))}
      </div>

      {open && (
        <div
          className="on-dark fixed inset-0 z-[60] flex flex-col bg-canvas/95 backdrop-blur-xl animate-in fade-in duration-300"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} photo gallery`}
          onTouchStart={(e) => ((e.currentTarget as HTMLElement).dataset.x = String(e.touches[0].clientX))}
          onTouchEnd={(e) => {
            const start = Number((e.currentTarget as HTMLElement).dataset.x);
            const dx = e.changedTouches[0].clientX - start;
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          }}
        >
          <div className="flex items-center justify-between px-6 py-5">
            <span className="tabular-nums text-sm text-subtle">
              {String(index + 1).padStart(2, "0")} / {String(images.length).padStart(2, "0")}
            </span>
            <button type="button" onClick={() => setIndex(null)} className="grid size-10 place-items-center rounded-full hover:bg-muted" aria-label="Close gallery" autoFocus>
              <X className="size-5" />
            </button>
          </div>
          <div className="relative flex-1">
            <MediaImage key={images[index].url} src={images[index].url} alt={images[index].alt} fill sizes="100vw" className="object-contain animate-in fade-in zoom-in-95 duration-500" />
            {images.length > 1 &&
              ([
                [-1, ChevronLeft, "Previous photo", "left-4"],
                [1, ChevronRight, "Next photo", "right-4"],
              ] as const).map(([dir, Icon, label, pos]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => go(dir)}
                  className={cn("absolute top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-canvas/60 backdrop-blur hover:bg-brand hover:text-canvas", pos)}
                  aria-label={label}
                >
                  <Icon className="size-5" />
                </button>
              ))}
          </div>
          <div className="flex justify-center gap-2 overflow-x-auto px-6 py-5">
            {images.map((img, i) => (
              <button
                key={img.url}
                type="button"
                onClick={() => setIndex(i)}
                className={cn("relative h-14 w-20 shrink-0 overflow-hidden rounded-md transition-opacity", i === index ? "ring-2 ring-brand" : "opacity-50 hover:opacity-100")}
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === index}
              >
                <MediaImage src={img.url} alt="" fill sizes="80px" className="object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
