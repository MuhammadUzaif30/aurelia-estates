import { describe, expect, it } from "vitest";
import { signSession, verifySession } from "@/lib/session-token";

const SECRET = "x".repeat(40);
const NOW = 1_800_000_000_000;
const payload = { adminId: "cadmin123", version: 3, expiresAt: NOW + 60_000 };

describe("session token", () => {
  it("round-trips a valid token", () => {
    expect(verifySession(signSession(payload, SECRET), SECRET, NOW)).toEqual(payload);
  });

  it("rejects a token signed with another secret", () => {
    expect(verifySession(signSession(payload, "y".repeat(40)), SECRET, NOW)).toBeNull();
  });

  it("rejects a tampered body", () => {
    const [, sig] = signSession(payload, SECRET).split(".");
    const forged = Buffer.from("cother.3." + payload.expiresAt).toString("base64url");
    expect(verifySession(`${forged}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it("rejects a raised version", () => {
    const [, sig] = signSession(payload, SECRET).split(".");
    const forged = Buffer.from(`${payload.adminId}.4.${payload.expiresAt}`).toString("base64url");
    expect(verifySession(`${forged}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it("rejects an expired token", () => {
    expect(verifySession(signSession(payload, SECRET), SECRET, payload.expiresAt)).toBeNull();
  });

  it("rejects signatures of the wrong length without throwing", () => {
    const [body] = signSession(payload, SECRET).split(".");
    expect(verifySession(`${body}.abc`, SECRET, NOW)).toBeNull();
    expect(verifySession(`${body}.`, SECRET, NOW)).toBeNull();
  });

  it("rejects malformed input", () => {
    for (const bad of [undefined, "", "a", "a.b.c", "x".repeat(600)]) {
      expect(verifySession(bad, SECRET, NOW)).toBeNull();
    }
  });
});
