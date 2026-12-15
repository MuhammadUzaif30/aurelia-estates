// Geometry of the hero render, in source pixels (2688×1512). The crops must
// match scripts/build-hero-assets.mjs; positions are converted to percentages
// of the stage so every layer scales and zooms together.

export const IMG = { w: 2688, h: 1512 } as const;

type Rect = { left: number; top: number; width: number; height: number };

const pct = (r: Rect) => ({
  left: `${(r.left / IMG.w) * 100}%`,
  top: `${(r.top / IMG.h) * 100}%`,
  width: `${(r.width / IMG.w) * 100}%`,
  height: `${(r.height / IMG.h) * 100}%`,
});

export const UPPER: Rect = { left: 505, top: 307, width: 1679, height: 473 };
export const GROUND: Rect = { left: 440, top: 800, width: 1980, height: 380 };

export const UPPER_STYLE = pct(UPPER);
export const GROUND_STYLE = pct(GROUND);

/**
 * How far the upper floor drops to sit on the ground floor. Its front face
 * ends at y=721 and the wing roof sits at y=846: 127px puts the face 1px
 * behind the roof edge, so there is no gap and no seam.
 */
export const CLOSED_OFFSET = 127;
export const CLOSED_Y_PERCENT = (CLOSED_OFFSET / UPPER.height) * 100;

/** Zoom pivot: the centre of the house, so it stays framed as the camera eases in. */
export const ZOOM_ORIGIN = `${(1385 / IMG.w) * 100}% ${(733 / IMG.h) * 100}%`;
export const ZOOM_MAX = 1.06;

export type RoomLabel = { name: string; x: number; y: number; dir: "up" | "down" };

/** Anchor points sit on each room in the fully lifted position. */
export const LABELS: RoomLabel[] = [
  { name: "Bedrooms", x: 1440, y: 590, dir: "up" },
  { name: "Living Room", x: 770, y: 1040, dir: "down" },
  { name: "Kitchen", x: 1275, y: 1035, dir: "up" },
  { name: "Garage", x: 1940, y: 1035, dir: "up" },
];

export const SRC = {
  bg: { srcSet: "/hero/villa-bg-1344.webp 1344w, /hero/villa-bg-2688.webp 2688w", fallback: "/hero/villa-bg-2688.webp" },
  upper: { srcSet: "/hero/villa-upper-840.webp 840w, /hero/villa-upper-1679.webp 1679w", fallback: "/hero/villa-upper-1679.webp" },
  ground: { srcSet: "/hero/villa-ground-990.webp 990w, /hero/villa-ground-1980.webp 1980w", fallback: "/hero/villa-ground-1980.webp" },
} as const;

/** Night renders for the Noir theme: same geometry, built with the "night" variant. */
export const SRC_NIGHT = {
  bg: { srcSet: "/hero/villa-bg-night-1344.webp 1344w, /hero/villa-bg-night-2688.webp 2688w", fallback: "/hero/villa-bg-night-2688.webp" },
  upper: {
    srcSet: "/hero/villa-upper-night-840.webp 840w, /hero/villa-upper-night-1679.webp 1679w",
    fallback: "/hero/villa-upper-night-1679.webp",
  },
  ground: {
    srcSet: "/hero/villa-ground-night-990.webp 990w, /hero/villa-ground-night-1980.webp 1980w",
    fallback: "/hero/villa-ground-night-1980.webp",
  },
} as const;

// Rendered width of each layer (see .villa-frame in globals.css): phones show
// the house at 134vw, other screens cover by height (178vh) or width (100vw).
export const SIZES = {
  bg: "(max-aspect-ratio: 3/4) 134vw, (max-aspect-ratio: 16/9) 178vh, 100vw",
  upper: "(max-aspect-ratio: 3/4) 84vw, (max-aspect-ratio: 16/9) 111vh, 63vw",
  ground: "(max-aspect-ratio: 3/4) 99vw, (max-aspect-ratio: 16/9) 131vh, 74vw",
} as const;

/**
 * Screens that get the villa lift: wide enough and landscape. Everything else
 * (phones, portrait tablets) gets the photo hero, since the 16:9 render would
 * be letterboxed there. Mirrored by .hero-wide / .hero-narrow in globals.css.
 */
export const HERO_WIDE = "(min-width: 768px) and (min-aspect-ratio: 1/1)";
export const HERO_NARROW = `not all and ${HERO_WIDE}`;

/** 1×1 transparent GIF: a <picture> source that stops hidden heroes downloading their images. */
export const BLANK_IMG = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
