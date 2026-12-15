"use client";

import Lenis from "lenis";
import { usePathname } from "next/navigation";
import { createContext, Suspense, useContext, useEffect, useState, type ReactNode } from "react";
import { gsap, prefersReducedMotion, ScrollTrigger } from "@/lib/gsap";

const LenisContext = createContext<Lenis | null>(null);
export const useLenis = () => useContext(LenisContext);

/**
 * Inertial smooth scrolling (Lenis) driven by GSAP's ticker, so ScrollTrigger,
 * Lenis and every tween share one requestAnimationFrame. Disabled for
 * reduced-motion users and on touch devices (native momentum is better there).
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const [lenis, setLenis] = useState<Lenis | null>(null);

  useEffect(() => {
    if (prefersReducedMotion() || window.matchMedia("(pointer: coarse)").matches) return;

    const instance = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9, anchors: true });
    instance.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => instance.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- publishing an external instance
    setLenis(instance);

    return () => {
      gsap.ticker.remove(tick);
      instance.destroy();
      setLenis(null);
    };
  }, []);

  return (
    <LenisContext value={lenis}>
      {children}
      {/* URL data must sit inside Suspense: read here, the whole site would depend on it
          and pages regenerated on demand fail to render (CLIENT_HOOK_DYNAMIC) */}
      <Suspense fallback={null}>
        <ScrollReset lenis={lenis} />
      </Suspense>
    </LenisContext>
  );
}

/** New page: jump to top and let ScrollTrigger re-measure the new layout. */
function ScrollReset({ lenis }: { lenis: Lenis | null }) {
  const pathname = usePathname();
  useEffect(() => {
    lenis?.scrollTo(0, { immediate: true });
    const id = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [pathname, lenis]);
  return null;
}
