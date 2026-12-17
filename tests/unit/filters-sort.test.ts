import { describe, expect, it } from "vitest";
import { effectiveSort, orderByFor, parseFilters, priceSteps, RENT_PRICES, SALE_PRICES, sizeSorts } from "@/lib/filters";

describe("size sorts", () => {
  it("offers only the sorts that fit the type", () => {
    expect(sizeSorts(undefined)).toEqual(["plot", "covered"]);
    expect(sizeSorts("HOUSE")).toEqual(["plot", "covered"]);
    expect(sizeSorts("VILLA")).toEqual(["plot", "covered"]);
    expect(sizeSorts("PLOT")).toEqual(["plot"]);
    for (const t of ["APARTMENT", "PENTHOUSE", "COMMERCIAL"]) expect(sizeSorts(t)).toEqual(["covered"]);
  });

  it("an old ?sort=size link means largest covered area", () => {
    expect(parseFilters({ sort: "size" }).sort).toBe("covered");
  });

  it("a size sort that doesn't fit the type falls back to newest", () => {
    expect(effectiveSort({ sort: "plot", type: "APARTMENT" })).toBe("newest");
    expect(effectiveSort({ sort: "covered", type: "PLOT" })).toBe("newest");
    expect(effectiveSort({ sort: "plot", type: "PLOT" })).toBe("plot");
    expect(effectiveSort({ sort: "price-asc", type: "PLOT" })).toBe("price-asc");
    expect(effectiveSort({})).toBe("newest");
  });

  it("never compares marla with sq ft: each sort has one measure first, the other only as a tie-break", () => {
    expect(orderByFor("plot")).toEqual([{ landMarla: { sort: "desc", nulls: "last" } }, { areaSqft: "desc" }, { createdAt: "desc" }]);
    expect(orderByFor("covered")).toEqual([{ areaSqft: "desc" }, { landMarla: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]);
  });
});

describe("price steps", () => {
  it("rentals get monthly steps, sales get sale steps, and no purpose gets both in order", () => {
    expect(priceSteps("RENT").map(([, l]) => l)).toEqual(["25,000", "50,000", "1 Lakh", "2 Lakh", "5 Lakh", "10 Lakh"]);
    expect(priceSteps("SALE")[0]).toEqual([5_000_000, "50 Lakh"]);
    const all = priceSteps(undefined).map(([v]) => v);
    expect(all).toEqual([...RENT_PRICES, ...SALE_PRICES].map(([v]) => v));
    expect([...all].sort((a, b) => a - b)).toEqual(all);
  });
});
