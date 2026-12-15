import { describe, expect, it } from "vitest";
import { ACCOUNT_LIMIT, IP_LIMIT, isLockedOut, normaliseEmail } from "@/lib/login-throttle";
import { hashPassword, verifyPassword } from "@/lib/password";
import { DEFAULT_LOCAL_ADMIN_PASSWORD, seedAdminPassword } from "@/lib/seed-guard";

describe("login throttle", () => {
  it("locks on either limit", () => {
    expect(isLockedOut({ ip: IP_LIMIT.max - 1, account: ACCOUNT_LIMIT.max - 1 })).toBe(false);
    expect(isLockedOut({ ip: IP_LIMIT.max, account: 0 })).toBe(true);
    expect(isLockedOut({ ip: 0, account: ACCOUNT_LIMIT.max })).toBe(true);
  });

  it("normalises emails", () => {
    expect(normaliseEmail("  Admin@Aurelia.Local ")).toBe("admin@aurelia.local");
  });
});

describe("password hashing", () => {
  it("verifies the right password only", async () => {
    const hash = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
});

describe("seed admin password", () => {
  it("uses the local default outside production", () => {
    expect(seedAdminPassword("development", undefined)).toBe(DEFAULT_LOCAL_ADMIN_PASSWORD);
  });

  it("refuses unset, default or short passwords in production", () => {
    expect(() => seedAdminPassword("production", undefined)).toThrow();
    expect(() => seedAdminPassword("production", DEFAULT_LOCAL_ADMIN_PASSWORD)).toThrow();
    expect(() => seedAdminPassword("production", "short-pw")).toThrow();
    expect(() => seedAdminPassword("production", "aaaaaaaaaaaaaaaa")).toThrow(); // long but weak
    expect(() => seedAdminPassword("production", "Owner-Secret-2026!", "owner@aurelia.example")).toThrow(/email name/);
    expect(seedAdminPassword("production", "a-long-unique-passphrase")).toBe("a-long-unique-passphrase");
    expect(seedAdminPassword("production", "Tr4m-Mango-Pine")).toBe("Tr4m-Mango-Pine");
  });
});
