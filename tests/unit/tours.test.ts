import { describe, expect, it } from "vitest";
import { isSampleTour } from "@/lib/tours";

describe("isSampleTour", () => {
  it("is true only for the bundled sample panoramas", () => {
    expect(isSampleTour("/tours/lebombo.jpg")).toBe(true);
    expect(isSampleTour("http://localhost:4566/aurelia-media/tours/cmabc/0123.jpg")).toBe(false);
    expect(isSampleTour("https://cdn.example.com/tours/cmabc/0123.jpg")).toBe(false);
  });
});
