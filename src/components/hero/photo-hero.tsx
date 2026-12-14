"use client";

import { useRef, type ReactNode } from "react";
import { gsap, prefersReducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { setHeroSearchHidden } from "@/lib/hero-search";
import { usePreloaded } from "@/components/motion/preloader";
import { BLANK_IMG, HERO_NARROW, HERO_WIDE } from "./villa-geometry";

// Photo: Unsplash 1600585154340-be6161a56a0c (a modern home at dusk), resized
// to public/hero/home-mobile-{640,960,1600}.webp.
const PHOTO = {
  src: "/hero/home-mobile-960.webp",
  srcSet: "/hero/home-mobile-640.webp 640w, /hero/home-mobile-960.webp 960w, /hero/home-mobile-1600.webp 1600w",
};

/**
 * Homepage hero for phones and portrait tablets (everything outside HERO_WIDE):
 * one full-screen photograph, heading and search set low over a dark scrim,
 * no pinning. The villa lift needs a landscape screen to read well.
 */
export function PhotoHero({ heading, search }: { heading: ReactNode; search: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const preloaded = usePreloaded();

  // Hand search over to the header once this bar slides under it
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(HERO_NARROW, () => {
        ScrollTrigger.create({
          trigger: searchRef.current,
          start: "top top+=72",
          end: "max",
          onToggle: (self) => setHeroSearchHidden(self.isActive),
        });
        return () => setHeroSearchHidden(false);
      });
      return () => mm.revert();
    },
    { scope: section },
  );

  // Search entrance once the preloader curtain has gone
  useGSAP(
    () => {
      if (!preloaded || prefersReducedMotion()) return;
      gsap.from(searchRef.current, { y: 16, opacity: 0, filter: "blur(6px)", duration: 1.3, delay: 0.6, clearProps: "filter" });
    },
    { scope: section, dependencies: [preloaded] },
  );

  return (
    <section ref={section} className="photo-hero hero-narrow on-dark relative overflow-hidden bg-canvas" aria-label="Introduction">
      <picture>
        <source media={HERO_WIDE} srcSet={BLANK_IMG} />
        <img
          src={PHOTO.src}
          srcSet={PHOTO.srcSet}
          sizes="100vw"
          alt="A modern home at dusk, its glass ground floor glowing beneath a tall gum tree"
          fetchPriority="high"
          decoding="async"
          draggable={false}
          className="photo-hero-img absolute inset-0 size-full object-cover"
        />
      </picture>

      {/* Scrims: a little under the header, a deep fall-off behind the text */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-canvas/60 to-transparent" aria-hidden />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-canvas via-canvas/70 to-transparent"
        aria-hidden
      />

      <div className="absolute inset-x-0 bottom-0 px-6 pb-[max(2.25rem,env(safe-area-inset-bottom))] sm:px-10 sm:pb-14">
        <div className="max-w-xl">{heading}</div>
        <div ref={searchRef} className="mt-7 max-w-xl">
          {search}
        </div>
      </div>
    </section>
  );
}
