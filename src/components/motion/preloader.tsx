"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { gsap, prefersReducedMotion } from "@/lib/gsap";

// Shown once per browser session. The inline boot script in layout.tsx adds
// `no-preloader` to <html> on repeat visits before first paint, so there's no flash.

const SESSION_KEY = "aurelia:preloaded";
const EVENT = "aurelia:preloaded";

let done = false;
function markDone() {
  if (done) return;
  done = true;
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

/** True once the intro has finished (or was skipped). Hero animations wait on this. */
export function usePreloaded() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      return () => window.removeEventListener(EVENT, cb);
    },
    () => done || document.documentElement.classList.contains("no-preloader"),
    () => false,
  );
}

export function Preloader() {
  const root = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (document.documentElement.classList.contains("no-preloader") || prefersReducedMotion()) {
      el.remove();
      markDone();
      return;
    }

    document.documentElement.style.overflow = "hidden";
    const path = el.querySelector<SVGPathElement>("[data-draw]")!;
    const len = path.getTotalLength();
    const state = { p: 0 };

    const tl = gsap.timeline({
      defaults: { ease: "expo" },
      onComplete: () => {
        document.documentElement.style.overflow = "";
        el.remove();
      },
    });
    tl.set(path, { strokeDasharray: len, strokeDashoffset: len })
      .to(path, { strokeDashoffset: 0, duration: 2.2, ease: "power2.inOut" }, 0)
      .to(
        state,
        {
          p: 100,
          duration: 2.2,
          ease: "power2.inOut",
          onUpdate: () => {
            if (count.current) count.current.textContent = String(Math.round(state.p)).padStart(3, "0");
          },
        },
        0,
      )
      .to("[data-preloader-fade]", { opacity: 0, y: -20, duration: 0.6, stagger: 0.05 }, 2.3)
      // Curtains part from the centre
      .to("[data-curtain=top]", { yPercent: -100, duration: 1.3, ease: "expo.inOut" }, 2.6)
      .to("[data-curtain=bottom]", { yPercent: 100, duration: 1.3, ease: "expo.inOut" }, 2.6)
      .add(markDone, 3.0); // hero intro overlaps the curtain exit

    return () => {
      tl.kill();
      document.documentElement.style.overflow = "";
    };
  }, []);

  return (
    <div ref={root} className="preloader fixed inset-0 z-[150]" aria-hidden>
      <div data-curtain="top" className="absolute inset-x-0 top-0 h-1/2 bg-canvas" />
      <div data-curtain="bottom" className="absolute inset-x-0 bottom-0 h-1/2 bg-canvas" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-8">
        <svg data-preloader-fade viewBox="0 0 120 120" className="size-28 text-brand" fill="none" stroke="currentColor" strokeWidth="1.2">
          {/* Monogram: an "A" formed by a roofline over a doorway */}
          <path
            data-draw
            d="M10 110 L60 14 L110 110 M30 72 L90 72 M48 110 L48 88 Q60 78 72 88 L72 110"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div data-preloader-fade className="flex items-baseline gap-3">
          <span className="font-display text-3xl">Aurelia</span>
          <span className="eyebrow">Estates</span>
        </div>
        <span data-preloader-fade ref={count} className="absolute right-8 bottom-8 tabular-nums text-sm text-subtle tabular-nums">
          000
        </span>
      </div>
    </div>
  );
}
