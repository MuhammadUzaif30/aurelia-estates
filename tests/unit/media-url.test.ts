import { describe, expect, it } from "vitest";
import { isOptimizableMedia } from "@/lib/media-url";

describe("isOptimizableMedia", () => {
  it.each(["https://images.unsplash.com/photo-1?w=800", "https://d111.cloudfront.net/listings/a/b.jpg", "/hero/villa.webp"])(
    "optimizes %s",
    (u) => expect(isOptimizableMedia(u)).toBe(true),
  );
  it.each(["http://localhost:4566/aurelia-media/x.jpg", "http://localhost.localstack.cloud:4566/b/x.jpg", "//evil.example/x.jpg", "nonsense"])(
    "serves %s unoptimized",
    (u) => expect(isOptimizableMedia(u)).toBe(false),
  );
});
