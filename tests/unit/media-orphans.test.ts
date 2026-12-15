import { describe, expect, it } from "vitest";
import { findOrphans, keyFromUrl } from "@/lib/media-orphans";

const BASE = "http://localhost:4566/aurelia-media";
const NOW = new Date("2026-12-15T12:00:00Z");
const HOUR = 3600_000;
const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * HOUR);

describe("keyFromUrl", () => {
  it("maps our URLs to keys and ignores others", () => {
    expect(keyFromUrl(`${BASE}/listings/a/b.jpg`, BASE)).toBe("listings/a/b.jpg");
    expect(keyFromUrl(`${BASE}/listings/a/b.jpg`, `${BASE}/`)).toBe("listings/a/b.jpg");
    expect(keyFromUrl("https://images.unsplash.com/photo-1", BASE)).toBeNull();
    expect(keyFromUrl(null, BASE)).toBeNull();
    // A lookalike host must not count as ours
    expect(keyFromUrl("http://localhost:4566/aurelia-media-evil/x.jpg", BASE)).toBeNull();
  });
});

describe("findOrphans", () => {
  it("returns old, unreferenced objects under managed prefixes only", () => {
    const objects = [
      { key: "listings/p/kept.jpg", lastModified: at(48) },
      { key: "listings/p/orphan.jpg", lastModified: at(48) },
      { key: "tours/p/fresh.jpg", lastModified: at(1) }, // may still be finalizing
      { key: "tours/p/old.jpg", lastModified: at(30) },
      { key: "exports/report.csv", lastModified: at(100) }, // not ours to manage
    ];
    const orphans = findOrphans(objects, new Set(["listings/p/kept.jpg"]), NOW, 24 * HOUR);
    expect(orphans.map((o) => o.key)).toEqual(["listings/p/orphan.jpg", "tours/p/old.jpg"]);
  });
});
