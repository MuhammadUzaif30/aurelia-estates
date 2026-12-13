"use client";

import { useMemo, useRef, useState } from "react";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/utils";

type Room = { name: string; x: number; y: number; w: number; h: number };

const W = 800;
const H = 500;

/**
 * Indicative plan generated from the listing's room counts. Deterministic, so
 * the same listing always gets the same plan. Real plans would be uploaded by
 * the admin as SVG; this makes every listing have one from day one.
 */
function layout(bedrooms: number, bathrooms: number, commercial: boolean): Room[] {
  if (commercial) {
    return [
      { name: "Reception", x: 0, y: 0, w: 240, h: 200 },
      { name: "Open office", x: 240, y: 0, w: 560, h: 300 },
      { name: "Meeting room", x: 0, y: 200, w: 240, h: 150 },
      { name: "Boardroom", x: 0, y: 350, w: 320, h: 150 },
      { name: "Kitchenette", x: 320, y: 300, w: 200, h: 200 },
      { name: "WC", x: 520, y: 300, w: 120, h: 200 },
      { name: "Store", x: 640, y: 300, w: 160, h: 200 },
    ];
  }
  const beds = Math.min(Math.max(bedrooms, 1), 6);
  const baths = Math.min(Math.max(bathrooms, 1), 3);
  const rooms: Room[] = [
    { name: "Living", x: 0, y: 0, w: 330, h: 290 },
    { name: "Kitchen", x: 0, y: 290, w: 170, h: 210 },
    { name: "Dining", x: 170, y: 290, w: 160, h: 210 },
  ];
  const bw = 470 / beds;
  for (let i = 0; i < beds; i++) {
    rooms.push({ name: i === 0 ? "Primary suite" : `Bedroom ${i + 1}`, x: 330 + i * bw, y: 0, w: bw, h: 270 });
  }
  const bathW = 100;
  for (let i = 0; i < baths; i++) {
    rooms.push({ name: i === 0 ? "Bath" : `Bath ${i + 1}`, x: 330 + i * bathW, y: 270, w: bathW, h: 230 });
  }
  rooms.push({ name: "Terrace", x: 330 + baths * bathW, y: 270, w: 470 - baths * bathW, h: 230 });
  return rooms;
}

const shortName = (n: string) => n.replace("Primary suite", "Suite").replace("Bedroom ", "Bed ").replace("Kitchenette", "Kitchen");

export function FloorPlan({
  bedrooms,
  bathrooms,
  areaSqft,
  commercial,
}: {
  bedrooms: number;
  bathrooms: number;
  areaSqft: number;
  commercial: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<Room | null>(null);
  const rooms = useMemo(() => layout(bedrooms, bathrooms, commercial), [bedrooms, bathrooms, commercial]);
  const sqftPerUnit = areaSqft / (W * H);

  useGSAP(
    () => {
      if (!ref.current || prefersReducedMotion()) return;
      const lines = ref.current.querySelectorAll("[data-draw]");
      const labels = ref.current.querySelectorAll("[data-label]");
      const tl = gsap.timeline({ scrollTrigger: { trigger: ref.current, start: "top 75%", once: true } });
      tl.fromTo(lines, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 2.4, ease: "power2.inOut", stagger: 0.08 })
        .from(labels, { opacity: 0, y: 8, duration: 0.8, stagger: 0.05 }, "-=1.4");
    },
    { scope: ref, dependencies: [rooms] },
  );

  return (
    <div className="relative">
      <svg ref={ref} viewBox={`-10 -10 ${W + 20} ${H + 20}`} className="w-full" role="img" aria-label="Indicative floor plan">
        {rooms.map((r) => {
          const on = active?.name === r.name;
          return (
            <g key={r.name} onPointerEnter={() => setActive(r)} onPointerLeave={() => setActive(null)} className="cursor-crosshair">
              <rect x={r.x} y={r.y} width={r.w} height={r.h} className={cn("transition-[fill] duration-500", on ? "fill-gold/15" : "fill-transparent")} />
              <rect
                data-draw
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                pathLength={1}
                strokeDasharray="1"
                className={cn("fill-none transition-[stroke] duration-500", on ? "stroke-gold" : "stroke-bone/50")}
                strokeWidth={on ? 2.5 : 1.5}
                vectorEffect="non-scaling-stroke"
              />
              <text data-label x={r.x + 12} y={r.y + 26} className={cn("font-mono text-[11px] tracking-widest uppercase transition-[fill]", on ? "fill-gold" : "fill-stone")}>
                {r.w < 120 ? shortName(r.name) : r.name}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-4 flex h-6 items-baseline justify-between font-mono text-xs text-stone">
        <span>Indicative layout · not to scale</span>
        <span className={cn("transition-opacity duration-300", active ? "opacity-100" : "opacity-0")}>
          {active && `${active.name} · ~${Math.round((active.w * active.h * sqftPerUnit) / 10) * 10} sq ft`}
        </span>
      </div>
    </div>
  );
}
