// MapLibre resolves its web worker relative to import.meta.url, which breaks once
// the library is bundled into a hashed chunk. We serve the (self-contained)
// worker as a static file instead, copied on install so it always matches the
// installed maplibre-gl version.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const dist = path.dirname(require.resolve("maplibre-gl/package.json")) + "/dist";
mkdirSync("public/vendor", { recursive: true });
copyFileSync(`${dist}/maplibre-gl-worker.mjs`, "public/vendor/maplibre-gl-worker.mjs");
console.log("maplibre worker copied to public/vendor/");
