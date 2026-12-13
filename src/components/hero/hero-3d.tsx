"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/utils";
import { usePreloaded } from "@/components/motion/preloader";
import type { TimeMode } from "./villa-scene";

const HeroCanvas = dynamic(() => import("./hero-canvas"), { ssr: false });

const CHAPTERS = [
  { at: 0.0, eyebrow: "06:12 — Sunrise", title: "Light arrives first." },
  { at: 0.22, eyebrow: "Every floor, considered", title: "Open the house. Floor by floor." },
  { at: 0.58, eyebrow: "18:40 — Golden hour", title: "Built around the evening." },
  { at: 0.84, eyebrow: "22:05 — Night", title: "And quietly glowing after dark." },
];

type Capability = "high" | "low" | "none";

/** Cheap, offline capability check (no benchmark download): WebGL2 + device hints. */
function detectCapability(): Capability {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "none";
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  if (!gl) return "none";
  const nav = navigator as Navigator & { deviceMemory?: number };
  const weak = (nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
  const small = window.matchMedia("(max-width: 768px)").matches;
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return weak || small ? "low" : "high";
}

export function Hero3D({ fallbackImage, children }: { fallbackImage: string; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  const modeRef = useRef<TimeMode>("auto");
  const [mode, setMode] = useState<TimeMode>("auto");
  const [chapter, setChapter] = useState(0);
  const [capability, setCapability] = useState<Capability | null>(null);
  const [inView, setInView] = useState(true);
  const [ready, setReady] = useState(false);
  const preloaded = usePreloaded();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only capability probe
    setCapability(detectCapability());
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // Pause the WebGL loop when the hero is scrolled away
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Scroll → progress (0..1 over the pinned stage) → scene + captions
  useGSAP(
    () => {
      ScrollTrigger.create({
        trigger: section.current,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => {
          progress.current = self.progress;
          let idx = 0;
          CHAPTERS.forEach((c, i) => self.progress >= c.at && (idx = i));
          setChapter(idx);
        },
      });
      // Intro headline drifts up and fades as the story begins
      gsap.to(intro.current, {
        yPercent: -30,
        opacity: 0,
        ease: "none",
        scrollTrigger: { trigger: section.current, start: "top top", end: "12% top", scrub: true },
      });
    },
    { scope: section },
  );

  // Fade the canvas in once the first frames are drawn and the preloader is gone
  useEffect(() => {
    if (capability && capability !== "none" && preloaded) {
      const id = setTimeout(() => setReady(true), 400);
      return () => clearTimeout(id);
    }
  }, [capability, preloaded]);

  const setTimeMode = (m: TimeMode) => {
    modeRef.current = m;
    setMode(m);
  };

  const show3D = capability === "high" || capability === "low";

  return (
    <section ref={section} className={cn("relative", show3D ? "h-[480vh]" : "h-auto")} aria-label="Introduction">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {/* Static image: SSR/no-JS, reduced motion, no WebGL, and while the scene boots */}
        <Image
          src={fallbackImage}
          alt=""
          aria-hidden
          fill
          priority
          sizes="100vw"
          className={cn("object-cover transition-opacity duration-[1.5s]", ready && show3D ? "opacity-0" : "opacity-100")}
        />
        {show3D && (
          <div className={cn("absolute inset-0 transition-opacity duration-[1.5s]", ready ? "opacity-100" : "opacity-0")}>
            <HeroCanvas progress={progress} mode={modeRef} pointer={pointer} initialQuality={capability} active={inView} />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ink/40 via-transparent to-ink/80" />

        {/* Intro: headline + search (children) */}
        <div ref={intro} className="absolute inset-x-0 bottom-0">
          {children}
        </div>

        {show3D && (
          <>
            {/* Scroll chapters */}
            <div className="pointer-events-none absolute top-1/2 left-6 max-w-md -translate-y-1/2 md:left-10">
              {CHAPTERS.map((c, i) => (
                <div
                  key={c.title}
                  className={cn(
                    "absolute top-0 left-0 w-[min(28rem,80vw)] transition-all duration-1000 ease-out-expo",
                    chapter === i && i > 0 ? "translate-y-0 opacity-100 blur-0" : "translate-y-6 opacity-0 blur-sm",
                  )}
                  aria-hidden={chapter !== i}
                >
                  <p className="eyebrow text-gold!">{c.eyebrow}</p>
                  <p className="mt-4 font-display text-5xl leading-[0.95] md:text-6xl">{c.title}</p>
                </div>
              ))}
            </div>

            {/* Progress rail */}
            <div className="absolute top-1/2 right-6 hidden h-40 w-px -translate-y-1/2 bg-bone/15 md:right-10 md:block">
              {CHAPTERS.map((c, i) => (
                <span
                  key={c.title}
                  className={cn("absolute -left-[3px] size-[7px] rounded-full transition-colors duration-500", chapter >= i ? "bg-gold" : "bg-bone/30")}
                  style={{ top: `${(i / (CHAPTERS.length - 1)) * 100}%` }}
                />
              ))}
            </div>

            {/* Day / night override */}
            <div className="absolute top-24 right-6 flex rounded-full border border-bone/15 bg-ink/40 p-1 backdrop-blur-md md:right-10" role="radiogroup" aria-label="Lighting">
              {(
                [
                  ["auto", SunMoon, "Follow scroll"],
                  ["day", Sun, "Daylight"],
                  ["night", Moon, "Night"],
                ] as const
              ).map(([value, Icon, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={mode === value}
                  aria-label={label}
                  title={label}
                  onClick={() => setTimeMode(value)}
                  className={cn("grid size-9 place-items-center rounded-full transition-colors", mode === value ? "bg-bone text-ink" : "text-bone/70 hover:text-bone")}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </div>

            <div className="eyebrow pointer-events-none absolute right-6 bottom-8 hidden animate-pulse text-bone/60! md:right-10 md:block">Scroll to explore</div>
          </>
        )}
      </div>
    </section>
  );
}
