"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { gsap, prefersReducedMotion, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { setHeroSearchHidden } from "@/lib/hero-search";
import { usePreloaded } from "@/components/motion/preloader";
import { cn } from "@/lib/utils";
import {
  BLANK_IMG,
  CLOSED_Y_PERCENT,
  GROUND_STYLE,
  HERO_NARROW,
  HERO_WIDE,
  IMG,
  LABELS,
  SIZES,
  SRC,
  UPPER_STYLE,
  ZOOM_MAX,
  ZOOM_ORIGIN,
  type RoomLabel,
} from "./villa-geometry";

/**
 * Pinned hero: a villa whose upper floor lifts off as you scroll.
 *
 * Three aligned layers (back to front): the full scene without the upper floor,
 * the upper floor cut out with its underside, and a copy of the ground floor
 * that hides that underside while the floor is lowered. Scroll timeline over
 * the ~3 pinned screens:
 *   0–20% intro fades · 20–60% floor rises · 60–85% room labels · 85–100% hold
 *
 * Shown only on wide, landscape screens (HERO_WIDE); elsewhere PhotoHero takes
 * its place, and this one neither animates nor downloads its layers.
 */
export function VillaHero({ heading, search }: { heading: ReactNode; search: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const preloaded = usePreloaded();

  // Decode every layer before anything moves, so the floor never pops in mid-lift.
  // Waits until the screen is wide (until then the <picture>s hold a blank pixel).
  useEffect(() => {
    const wide = window.matchMedia(HERO_WIDE);
    let alive = true;
    const decoded = (img: HTMLImageElement) =>
      (img.complete && img.currentSrc && !img.currentSrc.startsWith("data:")
        ? img.decode()
        : new Promise((resolve) => img.addEventListener("load", resolve, { once: true })).then(() => img.decode())
      ).catch(() => undefined);
    const check = () => {
      if (!wide.matches) return;
      const imgs = Array.from(stage.current?.querySelectorAll("img") ?? []);
      Promise.all(imgs.map(decoded)).then(() => alive && setReady(true));
    };
    check();
    wide.addEventListener("change", check);
    return () => {
      alive = false;
      wide.removeEventListener("change", check);
    };
  }, []);

  // Tell the header when this search bar has gone, so it can take over.
  // Animated: once the intro fade (0–20% of the pin) is mostly done.
  // Reduced motion: once the bar itself has scrolled out of view.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add(HERO_WIDE, () => {
      ScrollTrigger.create({
        trigger: el,
        start: () => (prefersReducedMotion() ? "top+=55% top" : `top+=${window.innerHeight * 3 * 0.12} top`),
        end: "max",
        onToggle: (self) => setHeroSearchHidden(self.isActive),
      });
      return () => setHeroSearchHidden(false);
    });
    return () => mm.revert();
  }, []);

  useGSAP(
    () => {
      if (!ready || prefersReducedMotion()) return;
      const q = gsap.utils.selector(section);
      const mm = gsap.matchMedia();
      mm.add(HERO_WIDE, () => {
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: section.current,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.6,
          },
        });

        // 0–20%: heading, search and hint fade out gently
        tl.to(q("[data-intro]"), { autoAlpha: 0, y: -14, duration: 0.2, ease: "power1.inOut" }, 0)
          .to(q("[data-scrim-top]"), { opacity: 0.35, duration: 0.2 }, 0)
          // 20–60%: upper floor rises to its position in the lifted render
          // (y: 0 discards the CSS closed-state transform GSAP would otherwise read back as px)
          .fromTo(q("[data-upper]"), { y: 0, yPercent: CLOSED_Y_PERCENT }, { y: 0, yPercent: 0, duration: 0.4, ease: "power2.inOut" }, 0.2)
          // A slight push-in across the lift, all layers together
          .fromTo(stage.current, { scale: 1 }, { scale: ZOOM_MAX, duration: 0.65, ease: "power1.inOut" }, 0.2);

        // 60–85%: labels arrive one by one
        q("[data-label]").forEach((label, i) => {
          const at = 0.6 + i * 0.0625;
          const down = label.dataset.dir === "down";
          tl.fromTo(label.querySelector("[data-dot]"), { scale: 0, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.02 }, at)
            .fromTo(label.querySelector("[data-line]"), { scaleY: 0 }, { scaleY: 1, duration: 0.03, ease: "power2.out" }, at + 0.01)
            .fromTo(
              label.querySelector("[data-chip]"),
              { autoAlpha: 0, y: down ? -6 : 6 },
              { autoAlpha: 1, y: 0, duration: 0.03, ease: "power2.out" },
              at + 0.025,
            );
        });

        // 85–100%: hold
        tl.set({}, {}, 1);
      });
      return () => mm.revert();
    },
    { scope: section, dependencies: [ready] },
  );

  // Search bar entrance once the preloader curtain has gone
  useGSAP(
    () => {
      if (!preloaded || prefersReducedMotion()) return;
      gsap.from("[data-search-inner]", {
        y: 18,
        opacity: 0,
        filter: "blur(6px)",
        duration: 1.4,
        delay: 0.7,
        clearProps: "filter",
      });
    },
    { scope: section, dependencies: [preloaded] },
  );

  return (
    <section ref={section} className="villa-hero hero-wide on-dark relative" aria-label="Introduction">
      <div className="villa-frame sticky top-0 overflow-hidden">
        <div
          ref={stage}
          data-ready={ready || undefined}
          className="villa-stage"
          style={{ transformOrigin: ZOOM_ORIGIN }}
          role="img"
          aria-label="Illustrative render of a modern villa. As you scroll, its upper floor lifts away to reveal the bedrooms above the living room, kitchen and garage."
        >
          <div className="villa-ext-sky" aria-hidden />
          <div className="villa-ext-ground" aria-hidden />

          <picture>
            <source media={HERO_NARROW} srcSet={BLANK_IMG} />
            <img
              className="villa-bg absolute inset-0 size-full"
              src={SRC.bg.fallback}
              srcSet={SRC.bg.srcSet}
              sizes={SIZES.bg}
              width={IMG.w}
              height={IMG.h}
              alt=""
              fetchPriority="high"
              decoding="async"
              draggable={false}
            />
          </picture>
          <picture>
            <source media={HERO_NARROW} srcSet={BLANK_IMG} />
            <img
              data-upper
              className="villa-upper absolute"
              style={
                {
                  ...UPPER_STYLE,
                  "--closed": `${CLOSED_Y_PERCENT}%`,
                } as CSSProperties
              }
              src={SRC.upper.fallback}
              srcSet={SRC.upper.srcSet}
              sizes={SIZES.upper}
              alt=""
              fetchPriority="high"
              decoding="async"
              draggable={false}
            />
          </picture>
          <picture>
            <source media={HERO_NARROW} srcSet={BLANK_IMG} />
            <img
              className="absolute"
              style={GROUND_STYLE}
              src={SRC.ground.fallback}
              srcSet={SRC.ground.srcSet}
              sizes={SIZES.ground}
              alt=""
              decoding="async"
              draggable={false}
            />
          </picture>

          {LABELS.map((l) => (
            <Label key={l.name} {...l} />
          ))}
        </div>

        <div data-scrim-top className="villa-scrim-top pointer-events-none absolute inset-x-0 top-0" aria-hidden />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[30%] bg-gradient-to-t from-canvas/80 via-canvas/25 to-transparent"
          aria-hidden
        />

        {/* Heading: lives in the sky above the house, never over it */}
        <div className="villa-sky absolute inset-x-0 flex items-center justify-center px-6 text-center">
          <div data-intro>{heading}</div>
        </div>

        {/* Search: near the bottom, over the driveway */}
        <div className="villa-search absolute">
          <div data-intro>
            <div data-search-inner>{search}</div>
          </div>
        </div>

        <p className="pointer-events-none absolute bottom-5 left-6 tabular-nums text-[0.6rem] tracking-[0.25em] text-contrast/70 uppercase [text-shadow:0_1px_8px_rgb(0_0_0/0.5)] md:left-10">
          Illustrative render
        </p>
        <div
          data-intro
          className="eyebrow pointer-events-none absolute right-6 bottom-5 hidden items-center gap-3 text-contrast/70! motion-reduce:hidden! md:right-10 md:flex"
        >
          Scroll
          <span className="villa-scroll-line h-px w-10 bg-contrast/50" />
        </div>
      </div>
    </section>
  );
}

function Label({ name, x, y, dir }: RoomLabel) {
  const down = dir === "down";
  return (
    <div
      data-label
      data-dir={dir}
      className="villa-label absolute size-0"
      style={{ left: `${(x / IMG.w) * 100}%`, top: `${(y / IMG.h) * 100}%` }}
      aria-hidden
    >
      {/* Wrappers position (CSS translate); inner spans are what GSAP animates */}
      <span className="absolute -translate-x-1/2 -translate-y-1/2">
        <span
          data-dot
          className="block size-[7px] rounded-full bg-brand shadow-[0_0_0_3px_color-mix(in_oklch,var(--brand)_30%,transparent)]"
        />
      </span>
      <span className={cn("villa-label-line absolute left-0 w-px -translate-x-1/2", down ? "top-[5px]" : "bottom-[5px]")}>
        <span data-line className={cn("block size-full bg-contrast/80", down ? "origin-top" : "origin-bottom")} />
      </span>
      <span className={cn("villa-label-chip absolute left-0 -translate-x-1/2", down ? "villa-label-chip-down" : "villa-label-chip-up")}>
        <span
          data-chip
          className="block rounded-full border border-contrast/20 bg-canvas/55 px-2.5 py-1 tabular-nums text-[0.55rem] tracking-[0.22em] whitespace-nowrap text-contrast uppercase backdrop-blur-md md:px-3 md:text-[0.62rem]"
        >
          {name}
        </span>
      </span>
    </div>
  );
}
