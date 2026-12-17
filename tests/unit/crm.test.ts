import { describe, expect, it } from "vitest";
import { emailKey, endOfKarachiDay, followUpFromInput, followUpState, followUpToInput, phoneKey } from "@/lib/crm";

describe("follow-up dates (Pakistan days)", () => {
  it("stores a date input as 09:00 Pakistan time and reads it back as the same day", () => {
    const d = followUpFromInput("2026-12-20")!;
    expect(d.toISOString()).toBe("2026-12-20T04:00:00.000Z");
    expect(followUpToInput(d)).toBe("2026-12-20");
    expect(followUpToInput(null)).toBe("");
  });

  it("refuses anything but a real calendar date", () => {
    for (const bad of ["", "20/12/2026", "2026-02-30", "2026-13-01", "tomorrow"]) expect(followUpFromInput(bad)).toBeNull();
  });

  it("is due by Pakistan day, not UTC day", () => {
    const followUp = followUpFromInput("2026-12-17")!;
    // 20:00 UTC on the 16th is already 01:00 on the 17th in Pakistan
    expect(followUpState(followUp, new Date("2026-12-16T20:00:00Z"))).toBe("today");
    expect(followUpState(followUp, new Date("2026-12-16T18:00:00Z"))).toBe("upcoming");
    expect(followUpState(followUp, new Date("2026-12-17T19:30:00Z"))).toBe("overdue"); // 00:30 on the 18th
    expect(followUpState(null, new Date())).toBeNull();
  });

  it("end of the Pakistan day", () => {
    expect(endOfKarachiDay(new Date("2026-12-16T20:00:00Z")).toISOString()).toBe("2026-12-17T18:59:59.999Z");
  });
});

describe("repeat-contact keys", () => {
  it("one phone key however the number was typed", () => {
    const keys = ["0300 1234567", "+92 300 1234567", "0092-300-1234567", "(0300)1234567"].map(phoneKey);
    expect(new Set(keys)).toEqual(new Set(["3001234567"]));
    expect(phoneKey("12345")).toBeNull();
  });

  it("emails compare without case or spaces", () => {
    expect(emailKey(" Nadia@Example.com ")).toBe("nadia@example.com");
  });
});
