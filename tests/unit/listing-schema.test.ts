import { describe, expect, it } from "vitest";
import {
  fromMarla,
  LAND_TYPES,
  listingSchema,
  liveSaveProblems,
  PROBLEM_FIELD,
  PROPERTY_TYPES,
  publishChecklist,
  publishProblems,
  slugify,
  toMarla,
  TYPE_FIELDS,
  typeFields,
} from "@/lib/listing-schema";
import { toCardView } from "@/lib/view-models";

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

describe("TYPE_FIELDS: which details each property type has", () => {
  it.each([
    // type        land   area   beds   baths  park   year   plan
    ["HOUSE", true, true, true, true, true, true, true],
    ["VILLA", true, true, true, true, true, true, true],
    ["APARTMENT", false, true, true, true, true, true, true],
    ["PENTHOUSE", false, true, true, true, true, true, true],
    ["COMMERCIAL", false, true, false, true, true, true, true],
    ["PLOT", true, false, false, false, false, false, false],
  ] as const)("%s", (type, land, coveredArea, bedrooms, bathrooms, parking, yearBuilt, floorPlan) => {
    expect(TYPE_FIELDS[type]).toEqual({ land, coveredArea, bedrooms, bathrooms, parking, yearBuilt, floorPlan });
  });

  it("covers every type, and LAND_TYPES follows it", () => {
    expect(Object.keys(TYPE_FIELDS).sort()).toEqual([...PROPERTY_TYPES].sort());
    expect([...LAND_TYPES].sort()).toEqual(["HOUSE", "PLOT", "VILLA"]);
    expect(typeFields("SOMETHING_NEW").bedrooms).toBe(true); // unknown values behave like a home
  });

  it("a plot saved with stray room details keeps only its plot size", () => {
    const out = listingSchema.parse({ ...valid, type: "PLOT", bedrooms: "5", bathrooms: "6", parking: "2", yearBuilt: "2020", areaSqft: "6500" });
    expect(out).toMatchObject({ landMarla: 30, areaSqft: 0, bedrooms: 0, bathrooms: 0, parking: 0 });
    expect(out.yearBuilt).toBeUndefined();
  });

  it("commercial keeps washrooms and parking but no bedrooms or plot size", () => {
    const out = listingSchema.parse({ ...valid, type: "COMMERCIAL", bedrooms: "3", bathrooms: "4", parking: "10" });
    expect(out).toMatchObject({ bedrooms: 0, bathrooms: 4, parking: 10, landMarla: null, areaSqft: 6500 });
  });

  it("hidden fields aren't submitted, so a plot form without them parses", () => {
    const { bedrooms, bathrooms, parking, yearBuilt, areaSqft, ...plot } = valid;
    void [bedrooms, bathrooms, parking, yearBuilt, areaSqft];
    expect(listingSchema.parse({ ...plot, type: "PLOT" })).toMatchObject({ landMarla: 30, areaSqft: 0, bedrooms: 0 });
  });
});

describe("cards only show what the type has", () => {
  const row = (over: Record<string, unknown>) =>
    ({
      slug: "s", title: "T", tagline: null, priceCents: 100n, currency: "PKR", purpose: "SALE", status: "AVAILABLE",
      type: "HOUSE", area: "F-6", city: "Islamabad", bedrooms: 4, bathrooms: 3, landMarla: 20, areaSqft: 4000,
      latitude: 33.7, longitude: 73, images: [], ...over,
    }) as unknown as Parameters<typeof toCardView>[0];

  it("a plot shows its plot size and no rooms, even if old data has some", () => {
    expect(toCardView(row({ type: "PLOT", bedrooms: 2, bathrooms: 1, areaSqft: 0 }))).toMatchObject({ bedrooms: 0, bathrooms: 0, area: expect.stringContaining("Kanal") });
  });

  it("an apartment shows covered area; nothing is shown as 0 sq ft", () => {
    expect(toCardView(row({ type: "APARTMENT", landMarla: null, areaSqft: 1650 })).area).toMatch(/1,650 sq ft/);
    expect(toCardView(row({ type: "APARTMENT", landMarla: null, areaSqft: 0 })).area).toBe("");
  });
});

describe("status follows purpose", () => {
  it.each([
    ["SALE", "SOLD", true],
    ["SALE", "UNDER_OFFER", true],
    ["SALE", "RENTED", false],
    ["RENT", "RENTED", true],
    ["RENT", "AVAILABLE", true],
    ["RENT", "SOLD", false],
  ] as const)("%s + %s → %s", (purpose, status, ok) => {
    const r = listingSchema.safeParse({ ...valid, purpose, status });
    expect(r.success).toBe(ok);
    if (!r.success) expect(r.error.issues[0]).toMatchObject({ path: ["status"], message: expect.stringMatching(purpose === "RENT" ? /Rented/ : /Sold/) });
  });
});

describe("publishChecklist", () => {
  const ready = { priceCents: 100n, address: "House 1", area: "F-6", city: "Islamabad", latitude: 33.7, longitude: 73.1, imageCount: 1, agentId: "c123" };

  it("its needed items are exactly what publishProblems refuses", () => {
    const cases = [ready, { ...ready, imageCount: 0 }, { ...ready, priceCents: 0n, address: " " }, { ...ready, latitude: 0, longitude: 0 }, { ...ready, area: "", city: "" }];
    for (const c of cases) {
      const missing = publishChecklist(c).filter((i) => i.level === "needed" && !i.ok);
      expect(missing.length).toBe(publishProblems(c).length);
    }
  });

  it("a missing agent is advice only: publishing isn't blocked", () => {
    const noAgent = { ...ready, agentId: null };
    expect(publishProblems(noAgent)).toEqual([]);
    expect(publishChecklist(noAgent).find((i) => !i.ok)).toMatchObject({ level: "advice", label: expect.stringMatching(/agent/i) });
  });
});
