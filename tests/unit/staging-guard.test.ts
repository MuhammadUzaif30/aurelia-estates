import { describe, expect, it } from "vitest";
import { decide } from "../../infra/scripts/staging-guard.mjs";

const now = new Date("2026-12-17T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();
const facts = { resources: 86, startedAt: hoursAgo(1), now, maxHours: 4, spend: 3.5, spendLimit: 15 };

describe("staging guard", () => {
  it("does nothing while staging is down, whatever else is true", () => {
    expect(decide({ ...facts, resources: 0, startedAt: "None", spend: 99 }).teardown).toBe(false);
  });
  it("leaves a young session alone and ends an old one", () => {
    expect(decide({ ...facts, startedAt: hoursAgo(3.9) }).teardown).toBe(false);
    expect(decide({ ...facts, startedAt: hoursAgo(4) }).teardown).toBe(true);
  });
  it("honours an extension of up to 24 hours", () => {
    const old = { ...facts, startedAt: hoursAgo(9) };
    expect(decide({ ...old, keepUntil: hoursAgo(-2) }).teardown).toBe(false);
    expect(decide({ ...old, keepUntil: hoursAgo(-24) }).teardown).toBe(false);
  });
  it.each([hoursAgo(1), hoursAgo(-25), "tomorrow", ""])("ignores the extension %j", (keepUntil) => {
    expect(decide({ ...facts, startedAt: hoursAgo(5), keepUntil }).teardown).toBe(true);
  });
  it("ends any session once the month is over the limit, extended or not", () => {
    expect(decide({ ...facts, spend: 15, keepUntil: hoursAgo(-2) }).teardown).toBe(true);
    expect(decide({ ...facts, spend: 14.99 }).teardown).toBe(false);
  });
  it("fails loudly instead of guessing", () => {
    expect(() => decide({ ...facts, startedAt: "None" })).toThrow(/start time/);
    expect(() => decide({ ...facts, spend: NaN })).toThrow(/spending/);
  });
});
