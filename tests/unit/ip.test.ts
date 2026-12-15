import { describe, expect, it } from "vitest";
import { clientIp, saltedHash } from "@/lib/ip";

const h = (init: Record<string, string>) => new Headers(init);

describe("clientIp", () => {
  it("ignores forwarding headers when no proxy is trusted", () => {
    expect(clientIp(h({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "2.2.2.2" }), 0)).toBe("direct");
  });

  it("takes the entry added by the trusted proxy (rightmost for one hop)", () => {
    // A client can prepend anything; the ALB appends the address it actually saw
    expect(clientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }), 1)).toBe("203.0.113.9");
  });

  it("counts hops from the right", () => {
    expect(clientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.9, 10.0.0.5" }), 2)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip, then direct", () => {
    expect(clientIp(h({ "x-real-ip": "198.51.100.4" }), 1)).toBe("198.51.100.4");
    expect(clientIp(h({}), 1)).toBe("direct");
    expect(clientIp(h({ "x-forwarded-for": "1.1.1.1" }), 3)).toBe("direct");
  });
});

describe("saltedHash", () => {
  it("is stable per salt and differs across salts", () => {
    expect(saltedHash("1.2.3.4", "a")).toBe(saltedHash("1.2.3.4", "a"));
    expect(saltedHash("1.2.3.4", "a")).not.toBe(saltedHash("1.2.3.4", "b"));
    expect(saltedHash("1.2.3.4", "a")).toHaveLength(32);
  });
});
