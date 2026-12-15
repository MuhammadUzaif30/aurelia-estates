// Builds the homepage hero layers from the two source renders.
//
//   node scripts/build-hero-assets.mjs <villa-background.jpg> <villa-lifted.jpg> [variant]
//
// With a variant (e.g. "night"), outputs are named villa-bg-night-2688.webp etc.
// The day set has no variant; the night set (Noir theme) uses "night".
//
// Both sources must be the same size and pixel-aligned (2688×1512). Outputs go
// to public/hero/ as WebP in two widths (full and half). All geometry below is
// measured in source pixels; the hero component mirrors these numbers in
// src/components/hero/villa-geometry.ts.

import sharp from "sharp";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";

const [bgPath, liftedPath, variant] = process.argv.slice(2);
if (!bgPath || !liftedPath) {
  console.error("usage: node scripts/build-hero-assets.mjs <villa-background> <villa-lifted> [variant]");
  process.exit(1);
}

const W = 2688;
const H = 1512;
const OUT = path.resolve("public/hero");

/** Upper floor: front face (vertical sides) plus the tapered underside. */
const UPPER = {
  crop: { left: 505, top: 307, width: 1679, height: 473 },
  polygon: [
    [505.6, 307.5], // top-left
    [2183.0, 308.6], // top-right (the render has a hair of perspective tilt)
    [2183.0, 719.2], // right side meets the underside
    [1957.0, 779.0], // underside, front-right
    [700.0, 779.0], // underside, front-left
    [505.6, 719.6], // left side meets the underside
  ],
};

/** Ground floor and everything below its roofline (wing roof, garage side wall, garage parapet). */
const GROUND = {
  crop: { left: 440, top: 800, width: 1980, height: 380 },
  roofline: [
    [440, 846.0],
    [1484, 846.0], // living wing roof
    [1534, 815.6], // garage block side wall rises in perspective
    [2420, 815.6], // garage parapet
  ],
  feather: 36, // soft left/right/bottom edges so WebP differences never show a seam
};

async function check() {
  const [a, b] = await Promise.all([sharp(bgPath).metadata(), sharp(liftedPath).metadata()]);
  if (a.width !== W || a.height !== H || b.width !== W || b.height !== H) {
    throw new Error(`expected both ${W}×${H}, got ${a.width}×${a.height} and ${b.width}×${b.height}`);
  }
}

const rel = (pts, { left, top }) => pts.map(([x, y]) => `${(x - left).toFixed(2)},${(y - top).toFixed(2)}`).join(" ");

/** Renders an anti-aliased alpha mask (single channel) from SVG. */
async function mask(svgBody, { width, height }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" shape-rendering="geometricPrecision">${svgBody}</svg>`;
  return sharp(Buffer.from(svg)).extractChannel("alpha").raw().toBuffer();
}

async function writeWebp(input, name, width, { alpha = false, quality = 80 } = {}) {
  const file = path.join(OUT, `${name}${variant ? `-${variant}` : ""}-${width}.webp`);
  await sharp(input.buffer, input.raw ? { raw: input.raw } : undefined)
    .resize({ width, kernel: "lanczos3" })
    .webp({ quality, alphaQuality: 100, effort: 6, smartSubsample: true, ...(alpha ? { exact: false } : {}) })
    .toFile(file);
  const { size } = await stat(file);
  console.log(`${path.relative(process.cwd(), file)}  ${(size / 1024).toFixed(0)} KB`);
}

async function main() {
  await check();
  await mkdir(OUT, { recursive: true });

  // 1. Background: the full scene without the upper floor.
  const bg = { buffer: await sharp(bgPath).toBuffer() };
  for (const w of [2688, 1344]) await writeWebp(bg, "villa-bg", w, { quality: 78 });

  // 2. Upper floor cut out of the lifted render.
  {
    const { crop, polygon } = UPPER;
    const rgb = await sharp(liftedPath).extract(crop).removeAlpha().raw().toBuffer();
    const a = await mask(`<polygon points="${rel(polygon, crop)}" fill="#fff"/>`, crop);
    const rgba = await sharp(rgb, { raw: { width: crop.width, height: crop.height, channels: 3 } })
      .joinChannel(a, { raw: { width: crop.width, height: crop.height, channels: 1 } })
      .raw()
      .toBuffer();
    const input = { buffer: rgba, raw: { width: crop.width, height: crop.height, channels: 4 } };
    for (const w of [crop.width, Math.round(crop.width / 2)]) await writeWebp(input, "villa-upper", w, { alpha: true, quality: 84 });
  }

  // 3. Ground floor occluder, copied from the background.
  {
    const { crop, roofline, feather } = GROUND;
    const pts = [...roofline, [crop.left + crop.width, crop.top + crop.height], [crop.left, crop.top + crop.height]];
    const f = feather;
    const body = `
      <defs>
        <linearGradient id="h" x1="0" x2="1"><stop offset="0" stop-color="#000"/><stop offset="${f / crop.width}" stop-color="#fff"/><stop offset="${1 - f / crop.width}" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
        <linearGradient id="v" x1="0" x2="0" y1="0" y2="1"><stop offset="${1 - f / crop.height}" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
        <mask id="m" maskUnits="userSpaceOnUse"><rect width="${crop.width}" height="${crop.height}" fill="url(#h)"/></mask>
        <mask id="n" maskUnits="userSpaceOnUse"><rect width="${crop.width}" height="${crop.height}" fill="url(#v)"/></mask>
      </defs>
      <g mask="url(#m)"><g mask="url(#n)"><polygon points="${rel(pts, crop)}" fill="#fff"/></g></g>`;
    const a = await mask(body, crop);
    const rgb = await sharp(bgPath).extract(crop).removeAlpha().raw().toBuffer();
    const rgba = await sharp(rgb, { raw: { width: crop.width, height: crop.height, channels: 3 } })
      .joinChannel(a, { raw: { width: crop.width, height: crop.height, channels: 1 } })
      .raw()
      .toBuffer();
    const input = { buffer: rgba, raw: { width: crop.width, height: crop.height, channels: 4 } };
    for (const w of [crop.width, Math.round(crop.width / 2)]) await writeWebp(input, "villa-ground", w, { alpha: true, quality: 84 });
  }

  // Edge colours, used to extend sky and ground beyond the image on tall screens.
  for (const [label, top] of [["sky", 0], ["ground", H - 6]]) {
    const { data } = await sharp(bgPath)
      .extract({ left: 0, top, width: W, height: 6 })
      .resize(12, 1, { kernel: "cubic" })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const stops = [];
    for (let i = 0; i < 12; i++) stops.push(`#${[0, 1, 2].map((c) => data[i * 3 + c].toString(16).padStart(2, "0")).join("")}`);
    console.log(`${label} edge: ${stops.join(", ")}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
