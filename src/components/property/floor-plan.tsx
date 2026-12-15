"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";
import { cn } from "@/lib/utils";

/**
 * Indicative, furnished floor plan generated from the listing's type, room
 * counts and covered area. Deterministic, so a listing always gets the same
 * plan. Rooms carry sizes in feet (derived from the covered area), houses get
 * a ground and a first floor, and a room list mirrors the drawing: hovering or
 * tapping either highlights the room in both. Real plans can replace this once
 * the admin panel accepts uploads.
 */

type Furniture = "bed" | "sofa" | "dining" | "kitchen" | "bath" | "car" | "desks" | "table" | "none";
type Room = {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  furniture: Furniture;
  /** Open to the sky or the street (porch, terrace, balcony): dashed outline, no door */
  open?: boolean;
  /** Which side faces the hall: the door and label go there, furniture against the opposite wall */
  hallSide: "top" | "bottom" | null;
  /** The bedroom this attached bath belongs to */
  partOf?: string;
};
type Floor = { name: string; rooms: Room[] };
type Kind = "house" | "flat" | "office";

const W = 800;
const H = 500;
const TOP_H = 230; // upper band of rooms
const HALL_H = 60; // corridor between the bands
const BOTTOM_Y = TOP_H + HALL_H;
const BOTTOM_H = H - BOTTOM_Y;

type Spec = { name: string; weight: number; furniture: Furniture; open?: boolean; bath?: boolean };

/** Lays one band of rooms across the full width, sized by weight; bedrooms can carry an attached bath. */
function band(specs: Spec[], band: "top" | "bottom", prefix: string): Room[] {
  const y = band === "top" ? 0 : BOTTOM_Y;
  const h = band === "top" ? TOP_H : BOTTOM_H;
  const hallSide = band === "top" ? "bottom" : "top";
  const total = specs.reduce((s, r) => s + r.weight, 0);
  const rooms: Room[] = [];
  let x = 0;
  specs.forEach((s, i) => {
    const w = (s.weight / total) * W;
    const id = `${prefix}-${band}-${i}`;
    rooms.push({ id, name: s.name, x, y, w, h, furniture: s.furniture, open: s.open, hallSide: s.open ? null : hallSide });
    if (s.bath) {
      // Attached bath in the corner away from the hall, against the side wall
      const bw = Math.min(w * 0.42, 100);
      const bh = h * 0.46;
      rooms.push({
        id: `${id}-bath`,
        name: "Bath",
        x: x + w - bw,
        y: band === "top" ? y : y + h - bh,
        w: bw,
        h: bh,
        furniture: "bath",
        hallSide: null,
        partOf: id,
      });
    }
    x += w;
  });
  return rooms;
}

const hall = (prefix: string, stairs: boolean): Room => ({
  id: `${prefix}-hall`,
  name: stairs ? "Hall & stairs" : "Hall",
  x: 0,
  y: TOP_H,
  w: W,
  h: HALL_H,
  furniture: "none",
  hallSide: null,
});

const bedroom = (n: number): Spec => ({ name: n === 1 ? "Master bedroom" : `Bedroom ${n}`, weight: n === 1 ? 1.35 : 1.1, furniture: "bed", bath: true });

function floors(kind: Kind, bedrooms: number): Floor[] {
  if (kind === "office") {
    return [
      {
        name: "Office floor",
        rooms: [
          ...band(
            [
              { name: "Reception", weight: 1.1, furniture: "sofa" },
              { name: "Open office", weight: 3, furniture: "desks" },
            ],
            "top",
            "o",
          ),
          hall("o", false),
          ...band(
            [
              { name: "Meeting room", weight: 1.1, furniture: "table" },
              { name: "Boardroom", weight: 1.5, furniture: "table" },
              { name: "Kitchenette", weight: 0.9, furniture: "kitchen" },
              { name: "WC", weight: 0.6, furniture: "bath" },
              { name: "Store", weight: 0.7, furniture: "none" },
            ],
            "bottom",
            "o",
          ),
        ],
      },
    ];
  }

  const beds = Math.min(Math.max(bedrooms, 1), 6);

  if (kind === "flat") {
    const bedSpecs = Array.from({ length: beds }, (_, i) => bedroom(i + 1));
    // Up to three bedrooms sit along the back; living spaces along the front
    const back = bedSpecs.slice(0, Math.min(beds, 3));
    const front = bedSpecs.slice(back.length);
    return [
      {
        name: "Apartment",
        rooms: [
          ...band(back, "top", "a"),
          hall("a", false),
          ...band(
            [
              { name: "Living", weight: 1.8, furniture: "sofa" },
              { name: "Dining", weight: 1.1, furniture: "dining" },
              { name: "Kitchen", weight: 1, furniture: "kitchen" },
              ...front,
              { name: "Balcony", weight: 0.8, furniture: "none", open: true },
            ],
            "bottom",
            "a",
          ),
        ],
      },
    ];
  }

  // House or villa: guest bedroom downstairs, the rest upstairs (the Pakistani norm)
  const upstairs = Array.from({ length: beds - 1 }, (_, i) => bedroom(i + 1));
  const upBack = upstairs.slice(0, Math.min(upstairs.length, 3));
  const upFront = upstairs.slice(upBack.length);
  return [
    {
      name: "Ground floor",
      rooms: [
        ...band(
          [
            { name: "Drawing room", weight: 1.5, furniture: "sofa" },
            { name: "Dining", weight: 1.2, furniture: "dining" },
            { name: "Kitchen", weight: 1.1, furniture: "kitchen" },
          ],
          "top",
          "g",
        ),
        hall("g", true),
        ...band(
          [
            { name: "Car porch", weight: 1.3, furniture: "car", open: true },
            { name: "TV lounge", weight: 1.5, furniture: "sofa" },
            { name: beds === 1 ? "Master bedroom" : "Guest bedroom", weight: 1.3, furniture: "bed", bath: true },
          ],
          "bottom",
          "g",
        ),
      ],
    },
    ...(upstairs.length
      ? [
          {
            name: "First floor",
            rooms: [
              ...band(upBack, "top", "f"),
              hall("f", true),
              ...band(
                [
                  { name: "Family lounge", weight: 1.3, furniture: "sofa" },
                  ...upFront,
                  { name: "Terrace", weight: upFront.length > 1 ? 0.8 : 1.2, furniture: "none", open: true },
                ],
                "bottom",
                "f",
              ),
            ],
          },
        ]
      : []),
  ];
}

/* ── Furniture: simple outlines, sized to the room ─────────────────────── */

function FurnitureShape({ room, bath }: { room: Room; bath?: Room }) {
  const { furniture: f } = room;
  // Usable area: the room minus its attached bath column, and minus label space on the hall side
  const pad = 14;
  const labelBand = room.hallSide ? 44 : 30;
  const x0 = room.x + pad;
  const x1 = (bath ? bath.x : room.x + room.w) - pad;
  const y0 = room.y + pad + (room.hallSide === "top" || (!room.hallSide && room.furniture !== "bath") ? labelBand : 0);
  const y1 = room.y + room.h - pad - (room.hallSide === "bottom" ? labelBand : 0);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 30 || h < 30) return null;
  const cx = x0 + w / 2;
  // Against the wall away from the hall
  const wallTop = room.hallSide !== "top";
  const common = "fill-none stroke-contrast/35";

  switch (f) {
    case "bed": {
      const bw = Math.min(w * 0.6, 82);
      const bh = Math.min(h * 0.85, bw * 1.2);
      const by = wallTop ? y0 : y1 - bh;
      const pillowY = wallTop ? by + 6 : by + bh - 18;
      return (
        <g className={common}>
          <rect x={cx - bw / 2} y={by} width={bw} height={bh} rx={4} />
          <rect x={cx - bw / 2 + 6} y={pillowY} width={bw / 2 - 9} height={12} rx={3} />
          <rect x={cx + 3} y={pillowY} width={bw / 2 - 9} height={12} rx={3} />
          <line x1={cx - bw / 2} x2={cx + bw / 2} y1={wallTop ? by + bh * 0.42 : by + bh * 0.58} y2={wallTop ? by + bh * 0.42 : by + bh * 0.58} />
        </g>
      );
    }
    case "sofa": {
      const sw = Math.min(w * 0.7, 150);
      const sd = Math.min(h * 0.32, 34);
      const sy = wallTop ? y0 : y1 - sd;
      const ty = wallTop ? sy + sd + 16 : sy - 16 - Math.min(h * 0.22, 26);
      return (
        <g className={common}>
          <rect x={cx - sw / 2} y={sy} width={sw} height={sd} rx={6} />
          <line x1={cx - sw / 2 + 8} x2={cx + sw / 2 - 8} y1={wallTop ? sy + 10 : sy + sd - 10} y2={wallTop ? sy + 10 : sy + sd - 10} />
          {h > sd + 50 && <rect x={cx - sw * 0.25} y={ty} width={sw * 0.5} height={Math.min(h * 0.22, 26)} rx={4} />}
        </g>
      );
    }
    case "dining": {
      const tw = Math.min(w * 0.55, 90);
      const th = Math.min(h * 0.4, 48);
      const ty = y0 + (h - th) / 2;
      const chairs = Math.max(2, Math.floor(tw / 26));
      return (
        <g className={common}>
          <rect x={cx - tw / 2} y={ty} width={tw} height={th} rx={4} />
          {Array.from({ length: chairs }, (_, i) => {
            const chx = cx - tw / 2 + (tw / chairs) * (i + 0.5);
            return (
              <g key={i}>
                <circle cx={chx} cy={ty - 9} r={6} />
                <circle cx={chx} cy={ty + th + 9} r={6} />
              </g>
            );
          })}
        </g>
      );
    }
    case "kitchen": {
      const d = 22;
      const cy = wallTop ? y0 : y1 - d;
      return (
        <g className={common}>
          {/* L-shaped counter: along the back wall and down the side */}
          <path d={wallTop ? `M${x0} ${y0} H${x1} V${y0 + d} H${x0 + d} V${y1} H${x0} Z` : `M${x0} ${y1} H${x1} V${y1 - d} H${x0 + d} V${y0} H${x0} Z`} />
          <circle cx={x1 - 18} cy={cy + d / 2} r={5} />
          <circle cx={x1 - 34} cy={cy + d / 2} r={5} />
          <rect x={x0 + d + 12} y={cy + 4} width={22} height={d - 8} rx={3} />
        </g>
      );
    }
    case "bath": {
      const tubW = Math.min(w * 0.75, 60);
      const tubH = Math.min(h * 0.3, 24);
      return (
        <g className={common}>
          <rect x={x1 - tubW} y={wallTop ? y0 : y1 - tubH} width={tubW} height={tubH} rx={8} />
          <circle cx={x0 + 10} cy={wallTop ? y1 - 10 : y0 + 10} r={7} />
        </g>
      );
    }
    case "car": {
      const cw = Math.min(w * 0.45, 56);
      const ch = Math.min(h * 0.85, cw * 2);
      const cy = y0 + (h - ch) / 2;
      return (
        <g className={common}>
          <rect x={cx - cw / 2} y={cy} width={cw} height={ch} rx={12} />
          <rect x={cx - cw / 2 + 6} y={cy + ch * 0.28} width={cw - 12} height={ch * 0.4} rx={6} />
        </g>
      );
    }
    case "desks": {
      const cols = Math.max(2, Math.floor(w / 70));
      const rows = Math.max(1, Math.floor(h / 50));
      return (
        <g className={common}>
          {Array.from({ length: rows * cols }, (_, i) => {
            const c = i % cols;
            const r = Math.floor(i / cols);
            return <rect key={i} x={x0 + c * (w / cols) + 6} y={y0 + r * (h / rows) + 6} width={w / cols - 18} height={Math.min(h / rows - 18, 24)} rx={3} />;
          })}
        </g>
      );
    }
    case "table": {
      const tw = Math.min(w * 0.65, 120);
      const th = Math.min(h * 0.35, 40);
      return (
        <g className={common}>
          <rect x={cx - tw / 2} y={y0 + (h - th) / 2} width={tw} height={th} rx={th / 2} />
        </g>
      );
    }
    default:
      return null;
  }
}

function Door({ room }: { room: Room }) {
  if (!room.hallSide || room.partOf) return null;
  const r = Math.min(30, room.w * 0.25);
  // Near the left corner on the hall side, clear of the attached bath
  const dx = room.x + 22;
  if (room.hallSide === "bottom") {
    const y = room.y + room.h;
    return <path d={`M${dx} ${y} V${y - r} A${r} ${r} 0 0 1 ${dx + r} ${y}`} className="fill-none stroke-contrast/50" />;
  }
  const y = room.y;
  return <path d={`M${dx} ${y} V${y + r} A${r} ${r} 0 0 0 ${dx + r} ${y}`} className="fill-none stroke-contrast/50" />;
}

function Stairs({ room }: { room: Room }) {
  const sw = 120;
  const x = room.x + room.w - sw - 10;
  const steps = 8;
  return (
    <g className="fill-none stroke-contrast/35">
      <rect x={x} y={room.y + 10} width={sw} height={room.h - 20} />
      {Array.from({ length: steps - 1 }, (_, i) => {
        const lx = x + (sw / steps) * (i + 1);
        return <line key={i} x1={lx} x2={lx} y1={room.y + 10} y2={room.y + room.h - 10} />;
      })}
      <path d={`M${x + 8} ${room.y + room.h / 2} H${x + sw - 12} m-6 -5 l6 5 l-6 5`} />
    </g>
  );
}

/** Names short enough to sit inside a room when the plan is phone-sized. */
const SHORT: Record<string, string> = {
  "Master bedroom": "Master",
  "Guest bedroom": "Guest",
  "Drawing room": "Drawing",
  "Family lounge": "Lounge",
  "Car porch": "Porch",
  "Open office": "Office",
  "Meeting room": "Meeting",
  "Boardroom": "Board",
  "Kitchenette": "Kitchen",
  "Hall & stairs": "Hall",
};
const shortName = (name: string) => SHORT[name] ?? name.replace("Bedroom ", "Bed ");

export function FloorPlan({ type, bedrooms, areaSqft }: { type: string; bedrooms: number; areaSqft: number }) {
  const kind: Kind = type === "COMMERCIAL" ? "office" : type === "APARTMENT" || type === "PENTHOUSE" ? "flat" : "house";
  const plan = useMemo(() => floors(kind, bedrooms), [kind, bedrooms]);
  const [floorIndex, setFloorIndex] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const floor = plan[Math.min(floorIndex, plan.length - 1)];
  const svgRef = useRef<SVGSVGElement>(null);
  const drawn = useRef(false);
  // Phone-sized plan: names get bigger and shorter, sizes move to the list below
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const ro = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 560));
    ro.observe(svg);
    return () => ro.disconnect();
  }, [floor]);

  // Feet per drawing unit: the covered area is split across floors, and the footprint keeps the plan's 8:5 shape
  const footprint = areaSqft / plan.length;
  const widthFt = Math.sqrt(footprint * (W / H));
  const depthFt = footprint / widthFt;
  const ftX = widthFt / W;
  const ftY = depthFt / H;
  const size = (r: Room) => ({ w: Math.round(r.w * ftX), d: Math.round(r.h * ftY) });
  const roomArea = (r: Room) => {
    const bath = floor.rooms.find((b) => b.partOf === r.id);
    const units = r.w * r.h - (bath ? bath.w * bath.h : 0);
    return Math.round((units * ftX * ftY) / 10) * 10;
  };
  const scaleUnits = 10 / ftX; // drawing units for 10 ft

  useGSAP(
    () => {
      const svg = svgRef.current;
      if (!svg || prefersReducedMotion()) return;
      const walls = svg.querySelectorAll("[data-wall]");
      const details = svg.querySelectorAll("[data-detail]");
      const tl = gsap.timeline(drawn.current ? {} : { scrollTrigger: { trigger: svg, start: "top 75%", once: true } });
      tl.fromTo(walls, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: drawn.current ? 1.2 : 2, ease: "power2.inOut", stagger: 0.04 }).fromTo(
        details,
        { opacity: 0 },
        { opacity: 1, duration: 0.6, stagger: 0.03 },
        "-=0.8",
      );
      drawn.current = true;
    },
    { scope: svgRef, dependencies: [floor] },
  );

  const listed = floor.rooms.filter((r) => !r.partOf && !r.name.startsWith("Hall"));

  return (
    <div>
      {plan.length > 1 && (
        <div className="mb-6 inline-flex rounded-full border border-border p-1" role="tablist" aria-label="Floor">
          {plan.map((f, i) => (
            <button
              key={f.name}
              type="button"
              role="tab"
              aria-selected={i === floorIndex}
              onClick={() => {
                setFloorIndex(i);
                setActive(null);
              }}
              className={cn(
                "rounded-full px-5 py-1.5 text-sm transition-colors",
                i === floorIndex ? "bg-contrast text-canvas" : "text-subtle hover:text-foreground",
              )}
            >
              {f.name}
            </button>
          ))}
        </div>
      )}

      <svg
        key={floor.name}
        ref={svgRef}
        viewBox={`-12 -12 ${W + 24} ${H + 56}`}
        className="w-full"
        role="img"
        aria-label={`Indicative ${floor.name.toLowerCase()} plan`}
      >
        {floor.rooms.map((r) => {
          const on = active === r.id || active === r.partOf;
          return (
            <g
              key={r.id}
              onPointerEnter={() => setActive(r.partOf ?? r.id)}
              onPointerLeave={() => setActive(null)}
              onClick={() => setActive(r.partOf ?? r.id)}
            >
              <rect x={r.x} y={r.y} width={r.w} height={r.h} className={cn("transition-[fill] duration-500", on ? "fill-brand/15" : "fill-transparent")} />
            </g>
          );
        })}

        {/* Furniture, doors and stairs under the walls */}
        <g data-detail className="pointer-events-none">
          {floor.rooms.map((r) => (
            <g key={r.id}>
              <FurnitureShape room={r} bath={floor.rooms.find((b) => b.partOf === r.id)} />
              <Door room={r} />
              {r.name === "Hall & stairs" && <Stairs room={r} />}
            </g>
          ))}
        </g>

        {/* Walls */}
        <g className="pointer-events-none">
          {floor.rooms.map((r) => {
            const on = active === r.id || active === r.partOf;
            return (
              <rect
                key={r.id}
                data-wall
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                pathLength={1}
                strokeDasharray={r.open ? "0.012 0.012" : "1"}
                className={cn("fill-none transition-[stroke] duration-500", on ? "stroke-brand" : "stroke-contrast/60")}
                strokeWidth={on ? 2.5 : 1.5}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
          {/* Heavier outer wall */}
          <rect data-wall x={0} y={0} width={W} height={H} pathLength={1} strokeDasharray="1" className="fill-none stroke-contrast/80" strokeWidth={3} vectorEffect="non-scaling-stroke" />
        </g>

        {/* Labels: on the hall side of each room */}
        <g data-detail className="pointer-events-none">
          {floor.rooms.map((r) => {
            const on = active === r.id || active === r.partOf;
            const { w, d } = size(r);
            const small = r.w < 110;
            const ly = r.partOf || !r.hallSide ? r.y + 24 : r.hallSide === "bottom" ? r.y + r.h - 30 : r.y + 26;
            // Clear of the door swing, which sits in the hall-side left corner
            const lx = r.hallSide ? r.x + 60 : r.x + 12;
            if (r.name.startsWith("Hall")) {
              return (
                <text key={r.id} x={r.x + 14} y={r.y + r.h / 2 + (compact ? 9 : 5)} className={cn("fill-subtle", compact ? "text-[26px]" : "text-[12px]")}>
                  {compact ? shortName(r.name) : r.name}
                </text>
              );
            }
            if (compact) {
              if (r.partOf) return null;
              // Centred, clear of the door in the corner; the list below carries the sizes
              const own = floor.rooms.find((b) => b.partOf === r.id);
              const cx = r.x + ((own ? own.x - r.x : r.w) / 2);
              const cy = r.hallSide === "bottom" ? r.y + r.h - 34 : r.hallSide === "top" ? r.y + 52 : r.y + 40;
              return (
                <text key={r.id} x={cx} y={cy} textAnchor="middle" className={cn("text-[30px] font-medium transition-[fill]", on ? "fill-brand" : "fill-contrast/90")}>
                  {shortName(r.name)}
                </text>
              );
            }
            return (
              <g key={r.id}>
                <text x={small ? r.x + 10 : lx} y={ly} className={cn("text-[13px] font-medium transition-[fill]", on ? "fill-brand" : "fill-contrast/85", r.partOf && "text-[11px]")}>
                  {r.name}
                </text>
                {!r.partOf && !small && (
                  <text x={lx} y={ly + 17} className="fill-subtle text-[11.5px] tabular-nums">
                    {w}&prime; × {d}&prime;
                  </text>
                )}
              </g>
            );
          })}

          {/* Scale bar */}
          <g className="fill-subtle stroke-subtle" transform={`translate(0 ${H + 26})`}>
            <line x1={0} x2={scaleUnits} y1={0} y2={0} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            <line x1={0} x2={0} y1={-5} y2={5} vectorEffect="non-scaling-stroke" />
            <line x1={scaleUnits} x2={scaleUnits} y1={-5} y2={5} vectorEffect="non-scaling-stroke" />
            <text x={scaleUnits + 10} y={compact ? 9 : 4} className={cn("stroke-none", compact ? "text-[26px]" : "text-[11.5px]")}>
              10 ft
            </text>
          </g>
        </g>
      </svg>

      {/* Room list: mirrors the drawing, with sizes */}
      <ul className="mt-6 grid gap-x-8 sm:grid-cols-2">
        {listed.map((r) => {
          const on = active === r.id;
          const { w, d } = size(r);
          const hasBath = floor.rooms.some((b) => b.partOf === r.id);
          return (
            <li key={r.id}>
              <button
                type="button"
                onPointerEnter={() => setActive(r.id)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(r.id)}
                onBlur={() => setActive(null)}
                className="flex w-full items-baseline justify-between gap-4 border-b border-border py-2.5 text-left text-sm"
              >
                <span className={cn("transition-colors", on ? "text-brand" : "text-contrast/90")}>
                  {r.name}
                  {hasBath && <span className="text-subtle"> · attached bath</span>}
                  {r.open && <span className="text-subtle"> · open</span>}
                </span>
                <span className="shrink-0 tabular-nums text-subtle">
                  {w}&prime; × {d}&prime; · ~{roomArea(r).toLocaleString("en-US")} sq ft
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-subtle">
        Indicative layout generated from the listing&apos;s rooms and covered area. Sizes are approximate; ask your advisor for the
        architect&apos;s plan.
      </p>
    </div>
  );
}
