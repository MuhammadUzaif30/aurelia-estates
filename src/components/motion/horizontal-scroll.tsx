"use client";

import { useRef, type ReactNode } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";

/**
 * Pins the section and converts vertical scroll into horizontal travel of the
 * track. Cards skew with scroll velocity and their images parallax inside
 * their frames. Desktop + motion-OK only; otherwise it's a normal vertical list.
 */
export function HorizontalScroll({ header, children }: { header: ReactNode; children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        const el = track.current!;
        const distance = () => el.scrollWidth - window.innerWidth + 80;
        const items = gsap.utils.toArray<HTMLElement>("[data-hs-item]", el);
        const skew = gsap.quickTo(items, "skewX", { duration: 0.6, ease: "power3" });

        const tween = gsap.to(el, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: {
            trigger: root.current,
            start: "top top",
            end: () => `+=${distance()}`,
            pin: true,
            scrub: 1,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              skew(gsap.utils.clamp(-8, 8, self.getVelocity() / -400));
              if (bar.current) bar.current.style.transform = `scaleX(${self.progress})`;
            },
          },
        });

        // Image parallax inside each card, tied to the horizontal tween
        items.forEach((item) => {
          const img = item.querySelector("img");
          if (!img) return;
          gsap.fromTo(
            img,
            { xPercent: -8, scale: 1.18 },
            {
              xPercent: 8,
              ease: "none",
              scrollTrigger: { trigger: item, containerAnimation: tween, start: "left right", end: "right left", scrub: true },
            },
          );
        });

        return () => ScrollTrigger.refresh();
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="relative overflow-hidden lg:flex lg:h-screen lg:flex-col lg:justify-center">
      <div className="mx-auto w-full max-w-7xl px-6 md:px-10">{header}</div>
      <div
        ref={track}
        className="mt-12 flex flex-col gap-16 px-6 md:px-10 lg:w-max lg:flex-row lg:gap-10 lg:pr-[30vw] lg:will-change-transform [&>*]:lg:w-[34vw]"
      >
        {children}
      </div>
      <div className="mx-auto mt-10 hidden h-px w-full max-w-7xl bg-border px-10 lg:block">
        <div ref={bar} className="h-px origin-left scale-x-0 bg-gold" />
      </div>
    </section>
  );
}
