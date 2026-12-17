import { describe, expect, it } from "vitest";
import { scramVerifier } from "../../scripts/db-setup";

describe("scramVerifier", () => {
  // Expected value computed independently with Python's hashlib/hmac (RFC 5802 steps)
  it("matches an independently computed SCRAM-SHA-256 verifier", () => {
    const salt = Buffer.from("00112233445566778899aabbccddeeff", "hex");
    expect(scramVerifier("pencil-sharpener-42", salt, 4096)).toBe(EXPECTED);
  });

  it("uses a fresh random salt each time and never contains the password", () => {
    const a = scramVerifier("pencil-sharpener-42");
    const b = scramVerifier("pencil-sharpener-42");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]{24}\$[A-Za-z0-9+/=]{44}:[A-Za-z0-9+/=]{44}$/);
    expect(a).not.toContain("pencil");
  });
});

const EXPECTED = "SCRAM-SHA-256$4096:ABEiM0RVZneImaq7zN3u/w==$6GYPYuZZ0nMf9te5ZlUHkiDyOys52Z+F9c3HeKrC074=:GKlYnMiMpDScWiiDtIJprRsfBzu6hPtANi0DX1CgrjU=";
