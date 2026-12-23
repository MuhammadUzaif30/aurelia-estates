"use client";

import { useRef, type ElementType, type ReactNode } from "react";
import { gsap, prefersReducedMotion, SplitText, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/utils";
import { usePreloaded } from "./preloader";

type Base = { children: ReactNode; className?: string; delay?: number };

/**
 * How far a line's mask reaches past the line box. Headlines are set with
 * less line height than Newsreader's letters need, so a mask the size of the line would
 * cut off the tops of the capitals (and a serif at the edge).
 */
const MASK_OVERHANG = "0.25em";

/**
 * Kinetic headline: splits text into masked lines + words (or chars) and lets
 * them rise into place. `immediate` plays on mount (hero), otherwise on scroll.
 * The text is fully rendered on the server, so it's readable without JS and
 * SEO-friendly; `.reveal-pending` only hides it once JS is known to be running.
 */
export function SplitReveal({
  as: Tag = "div",
  children,
  className,
  delay = 0,
  by = "words",
  immediate = false,
}: Base & { as?: ElementType; by?: "words" | "chars" | "lines"; immediate?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const preloaded = usePreloaded();

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      if (prefersReducedMotion()) {
        el.classList.remove("reveal-pending");
        return;
      }
      // Above-the-fold text waits for the intro curtains to open
      if (immediate && !preloaded) return;
      const split = SplitText.create(el, {
        type: by === "chars" ? "lines,words,chars" : by === "words" ? "lines,words" : "lines",
        mask: "lines",
        autoSplit: true,
        onSplit(self) {
          const targets = by === "chars" ? self.chars : by === "words" ? self.words : self.lines;
          // clip-path instead of the masks' own overflow: it can reach past the box without
          // changing the layout
          gsap.set(self.masks, { overflow: "visible", clipPath: `inset(-${MASK_OVERHANG})` });
          el.classList.remove("reveal-pending");
          return gsap.from(targets, {
            // Far enough to start below the overhang too
            yPercent: 150,
            rotate: by === "lines" ? 0 : 4,
            duration: 1.4,
            stagger: by === "chars" ? 0.025 : 0.06,
            delay,
            scrollTrigger: immediate ? undefined : { trigger: el, start: "top 88%", once: true },
          });
        },
      });
      return () => split.revert();
    },
    { scope: ref, dependencies: [preloaded] },
  );

  return (
    <Tag ref={ref} className={cn("reveal-pending", className)}>
      {children}
    </Tag>
  );
}

/** Fade/blur/rise any block into view on scroll. */
export function Reveal({
  as: Tag = "div",
  children,
  className,
  delay = 0,
  y = 40,
  stagger,
}: Base & { as?: ElementType; y?: number; stagger?: number }) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      el.classList.remove("reveal-pending");
      if (prefersReducedMotion()) return;
      const targets = stagger ? Array.from(el.children) : el;
      gsap.from(targets, {
        y,
        opacity: 0,
        filter: "blur(8px)",
        duration: 1.4,
        delay,
        stagger,
        clearProps: "filter",
        scrollTrigger: { trigger: el, start: "top 90%", once: true },
      });
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref} className={cn("reveal-pending", className)}>
      {children}
    </Tag>
  );
}

/** "Decode" effect: characters scramble before resolving to the real text. */
export function Scramble({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      if (!ref.current || prefersReducedMotion()) return;
      gsap.to(ref.current, {
        duration: 1.6,
        delay,
        ease: "none",
        scrambleText: { text, chars: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789—/", speed: 0.6, revealDelay: 0.3 },
        scrollTrigger: { trigger: ref.current, start: "top 92%", once: true },
      });
    },
    { scope: ref },
  );

  return (
    <span ref={ref} className={className}>
      {text}
    </span>
  );
}

/** Odometer-style count up. Accepts values like "08", "$12.5M", "45K". */
export function Counter({ value, className }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      const match = value.match(/^(\D*)([\d.]+)(.*)$/);
      if (!el || !match || prefersReducedMotion()) return;
      const [, prefix, num, suffix] = match;
      const decimals = num.includes(".") ? num.split(".")[1].length : 0;
      const pad = num.startsWith("0") && !num.includes(".") ? num.length : 0;
      const state = { n: 0 };
      gsap.to(state, {
        n: Number(num),
        duration: 2.2,
        ease: "power4.out",
        scrollTrigger: { trigger: el, start: "top 90%", once: true },
        onUpdate: () => {
          const v = decimals ? state.n.toFixed(decimals) : String(Math.round(state.n)).padStart(pad, "0");
          el.textContent = `${prefix}${v}${suffix}`;
        },
      });
    },
    { scope: ref, dependencies: [value] },
  );

  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {value}
    </span>
  );
}
