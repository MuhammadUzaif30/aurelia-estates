import { describe, expect, it } from "vitest";
import { hasFilters, listingsHref, listingsWhere, parseListingsQuery } from "@/lib/admin-listings-query";

describe("admin listings query", () => {
  it("parses known values and ignores the rest", () => {
    expect(parseListingsQuery({ q: "  F-6 ", visibility: "Draft", status: "sold", type: "plot", purpose: "rent" })).toEqual({
      q: "F-6",
      visibility: "draft",
      status: "SOLD",
      type: "PLOT",
      purpose: "RENT",
    });
    expect(parseListingsQuery({ visibility: "hidden", status: "x", type: "castle", purpose: "lease" })).toEqual({ q: "" });
  });

  it("round-trips through the URL", () => {
    const q = parseListingsQuery({ q: "dha", visibility: "live", type: "HOUSE" });
    const href = listingsHref(q);
    expect(href).toBe("/admin/listings?q=dha&visibility=live&type=HOUSE");
    expect(parseListingsQuery(Object.fromEntries(new URL(href, "http://x").searchParams))).toEqual(q);
    expect(listingsHref(q, { type: undefined, q: "" })).toBe("/admin/listings?visibility=live");
    expect(hasFilters(parseListingsQuery({}))).toBe(false);
  });

  it("builds an exact where clause", () => {
    expect(listingsWhere(parseListingsQuery({}))).toEqual({ AND: [] });
    const w = listingsWhere(parseListingsQuery({ q: "Cedar", visibility: "draft", purpose: "SALE" }));
    expect(w.AND).toContainEqual({ published: false });
    expect(w.AND).toContainEqual({ purpose: "SALE" });
    expect(JSON.stringify(w.AND[0])).toContain('"contains":"Cedar"');
  });
});
