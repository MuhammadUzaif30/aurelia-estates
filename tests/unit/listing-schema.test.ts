import { describe, expect, it } from "vitest";
import { fromMarla, listingSchema, liveSaveProblems, PROBLEM_FIELD, publishProblems, slugify, toMarla } from "@/lib/listing-schema";

const valid = {
  title: "Garden Villa, F-6",
  slug: "",
  tagline: "",
  description: "A quiet villa with a large lawn.",
  type: "VILLA",
  purpose: "SALE",
  status: "AVAILABLE",
  featured: "on",
  agentId: "",
  pricePkr: "8,50,00,000",
  kanal: "1",
  marla: "10",
  areaSqft: "6500",
  bedrooms: "5",
  bathrooms: "6",
  parking: "",
  yearBuilt: "",
  amenities: "Lawn, Servant quarter\nSolar",
  address: "House 12, Street 4",
  area: "F-6",
  city: "Islamabad",
  latitude: "33.7290",
  longitude: "73.0753",
  videoUrl: "",
};

describe("kanal / marla", () => {
  it("converts both ways", () => {
    expect(toMarla(1, 10)).toBe(30);
    expect(toMarla(2, 0)).toBe(40);
    expect(toMarla(0, 0)).toBeNull();
    expect(toMarla(undefined, undefined)).toBeNull();
    expect(fromMarla(30)).toEqual({ kanal: 1, marla: 10 });
    expect(fromMarla(null)).toEqual({ kanal: 0, marla: 0 });
  });
});

describe("slugify", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Garden Villa, F-6")).toBe("garden-villa-f-6");
    expect(slugify("  Café  Résidence  ")).toBe("cafe-residence");
    expect(slugify("x".repeat(100))).toHaveLength(80);
  });
});

describe("listingSchema", () => {
  it("parses a full listing into DB fields", () => {
    const out = listingSchema.parse(valid);
    expect(out.slug).toBe("garden-villa-f-6");
    expect(out.priceCents).toBe(85_000_000n * 100n);
    expect(out.landMarla).toBe(30);
    expect(out.featured).toBe(true);
    expect(out.agentId).toBeUndefined();
    expect(out.parking).toBe(0);
    expect(out.amenities).toEqual(["Lawn", "Servant quarter", "Solar"]);
    expect(out.latitude).toBeCloseTo(33.729);
  });

  it("drops plot size for apartments", () => {
    expect(listingSchema.parse({ ...valid, type: "APARTMENT" }).landMarla).toBeNull();
  });

  it("rejects 20 or more marla (that's a kanal)", () => {
    const r = listingSchema.safeParse({ ...valid, marla: "20" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["marla"]);
  });

  it("rejects bad prices, slugs and links", () => {
    expect(listingSchema.safeParse({ ...valid, pricePkr: "12.5" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...valid, slug: "Bad Slug" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...valid, videoUrl: "http://example.com" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...valid, videoUrl: "javascript:alert(1)" }).success).toBe(false);
  });

  it("allows a sparse draft", () => {
    const out = listingSchema.parse({ ...valid, pricePkr: "", address: "", latitude: "", longitude: "" });
    expect(out.priceCents).toBe(0n);
    expect(out.latitude).toBeUndefined();
  });
});

describe("publishProblems", () => {
  const ready = { priceCents: 100n, address: "a", area: "F-6", city: "Islamabad", latitude: 33.7, longitude: 73.0, imageCount: 1 };

  it("passes a complete listing", () => {
    expect(publishProblems(ready)).toEqual([]);
  });

  it("lists each missing piece", () => {
    const problems = publishProblems({ ...ready, imageCount: 0, priceCents: 0n, latitude: 0, longitude: 0 });
    expect(problems).toEqual(["Add at least one photo", "Set a price", "Set the map location (latitude and longitude)"]);
    expect(publishProblems({ ...ready, latitude: null })).toHaveLength(1);
  });
});

describe("liveSaveProblems", () => {
  const blank = { priceCents: 0n, address: "", area: "", city: "Islamabad", latitude: 0, longitude: 0, imageCount: 0 };

  it("never blocks a draft, however empty", () => {
    expect(liveSaveProblems({ ...blank, published: false, intent: "save" })).toEqual([]);
  });

  it("never blocks unpublishing", () => {
    expect(liveSaveProblems({ ...blank, published: true, intent: "unpublish" })).toEqual([]);
  });

  it("blocks saving a live listing that would lose what publishing needs", () => {
    const problems = liveSaveProblems({ ...blank, published: true, intent: "save" });
    expect(problems).toContain("Set a price");
    expect(problems).toContain("Set the map location (latitude and longitude)");
  });

  it("maps every field-level problem to a form field", () => {
    const problems = publishProblems({ ...blank, city: "" });
    for (const p of problems.filter((x) => x !== "Add at least one photo")) expect(PROBLEM_FIELD[p], p).toBeDefined();
  });
});
