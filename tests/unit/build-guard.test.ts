import { describe, expect, it } from "vitest";
import { assertNotBuilding, BUILD_PHASE, BuildTimeDatabaseError } from "@/lib/build-guard";

describe("assertNotBuilding", () => {
  it("throws a clear error during next build", () => {
    expect(() => assertNotBuilding("Property.findMany", BUILD_PHASE)).toThrow(BuildTimeDatabaseError);
    expect(() => assertNotBuilding("Property.findMany", BUILD_PHASE)).toThrow(/connection\(\) inside <Suspense>/);
  });

  it("allows queries at runtime and in other phases", () => {
    expect(() => assertNotBuilding("Property.findMany", undefined)).not.toThrow();
    expect(() => assertNotBuilding("Property.findMany", "phase-production-server")).not.toThrow();
    expect(() => assertNotBuilding("Property.findMany", "phase-development-server")).not.toThrow();
  });
});
