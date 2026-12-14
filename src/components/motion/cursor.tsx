"use client";

import { useEffect } from "react";
import { gsap } from "@/lib/gsap";

/**
 * Magnetic elements: anything with data-magnetic (optionally a strength, e.g.
 * data-magnetic="0.25") is pulled gently toward the pointer. The native cursor
 * is left untouched. Fine pointers only; off for reduced motion.
 */
export function Cursor() {
  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!fine.matches || reduced.matches) return;

    let magnet: HTMLElement | null = null;

    const onMove = (e: PointerEvent) => {
      const m = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-magnetic]") ?? null;
      if (magnet && magnet !== m) gsap.to(magnet, { x: 0, y: 0, duration: 0.8, ease: "elastic.out(1, 0.4)" });
      magnet = m;
      if (!m) return;
      const r = m.getBoundingClientRect();
      const strength = Number(m.dataset.magnetic) || 0.35;
      gsap.to(m, {
        x: (e.clientX - (r.left + r.width / 2)) * strength,
        y: (e.clientY - (r.top + r.height / 2)) * strength,
        duration: 0.6,
        ease: "power3",
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return null;
}
