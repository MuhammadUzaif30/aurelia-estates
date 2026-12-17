import { describe, expect, it } from "vitest";
import { addAmenities, amenityChoices, COMMON_AMENITIES, splitAmenities } from "@/lib/amenities";

describe("amenities", () => {
  it("splits typed text like the stored field", () => {
    expect(splitAmenities(" Lawn , Solar ,, Gym ,")).toEqual(["Lawn", "Solar", "Gym"]);
    expect(splitAmenities("Lawn, Solar\nGym")).toEqual(["Lawn", "Solar", "Gym"]);
  });

  it("adds without case-insensitive repeats and keeps the order", () => {
    expect(addAmenities(["Lawn", "Gym"], ["gym", "Pool", "POOL"])).toEqual(["Lawn", "Gym", "Pool"]);
  });

  it("a listing's own values are always offered, so saving never drops one", () => {
    const { common, more } = amenityChoices(["test1", "Lawn", "Natural pond"], ["Gym", "Natural pond", "Valet", "lawn"]);
    expect(common.slice(0, COMMON_AMENITIES.length)).toEqual([...COMMON_AMENITIES]);
    expect(common).toEqual(expect.arrayContaining(["test1", "Natural pond"]));
    expect(more).toEqual(["Valet"]); // Gym is common, Natural pond is the listing's, lawn repeats Lawn
  });
});
