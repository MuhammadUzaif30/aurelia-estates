import { describe, expect, it } from "vitest";
import { resolveDatabaseUrl } from "@/lib/database-url";

const CA = "/app/certs/rds-ca-bundle.pem";
const PASSWORD = "p@ss:w/rd?&#% ü+=";
const without = (source: Record<string, string>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(source).filter(([key]) => !keys.includes(key)));

const PARTS = {
  DB_HOST: "aurelia-staging.abc123.ap-southeast-2.rds.amazonaws.com",
  DB_NAME: "aurelia",
  DB_USER: "aurelia_app",
  DB_PASSWORD: PASSWORD,
  DB_TLS_CA: CA,
};

describe("resolveDatabaseUrl", () => {
  it("uses DATABASE_URL unchanged when it is set", () => {
    const url = "postgresql://u:p@localhost:5432/db?schema=public";
    expect(resolveDatabaseUrl({ DATABASE_URL: url }, "node-pg")).toBe(url);
    expect(resolveDatabaseUrl({ DATABASE_URL: ` ${url} ` }, "prisma-engine")).toBe(url);
  });

  it("returns undefined when nothing is configured", () => {
    expect(resolveDatabaseUrl({}, "node-pg")).toBeUndefined();
    // DB_TLS_CA alone (the images set it by default) doesn't switch to parts
    expect(resolveDatabaseUrl({ DB_TLS_CA: CA }, "node-pg")).toBeUndefined();
  });

  it("builds a verify-full URL for node-pg, with the credentials encoded", () => {
    const url = new URL(resolveDatabaseUrl(PARTS, "node-pg")!);
    expect(url.protocol).toBe("postgresql:");
    expect(url.hostname).toBe(PARTS.DB_HOST);
    expect(url.port).toBe("5432");
    expect(url.pathname).toBe("/aurelia");
    expect(decodeURIComponent(url.username)).toBe("aurelia_app");
    expect(decodeURIComponent(url.password)).toBe(PASSWORD);
    expect(Object.fromEntries(url.searchParams)).toEqual({ schema: "public", sslmode: "verify-full", sslrootcert: CA });
  });

  it("builds a strict-TLS URL in the form Prisma's migration engine understands", () => {
    const url = new URL(resolveDatabaseUrl({ ...PARTS, DB_PORT: "6543" }, "prisma-engine")!);
    expect(url.port).toBe("6543");
    expect(decodeURIComponent(url.password)).toBe(PASSWORD);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      schema: "public",
      sslmode: "require",
      sslcert: CA,
      sslaccept: "strict",
    });
  });

  it("names missing settings without revealing the password", () => {
    expect(() => resolveDatabaseUrl(without(PARTS, "DB_TLS_CA", "DB_NAME"), "node-pg")).toThrow("Database settings missing: DB_NAME, DB_TLS_CA");
    try {
      resolveDatabaseUrl({ ...PARTS, DB_PORT: "nope" }, "node-pg");
    } catch (error) {
      expect((error as Error).message).not.toContain(PASSWORD);
    }
  });

  it("never connects without verifying TLS: the CA bundle is required", () => {
    expect(() => resolveDatabaseUrl(without(PARTS, "DB_TLS_CA"), "node-pg")).toThrow(/DB_TLS_CA/);
    expect(() => resolveDatabaseUrl({ ...PARTS, DB_TLS_CA: "certs/ca.pem" }, "node-pg")).toThrow(/absolute path/);
  });

  it("rejects settings that would change the URL's meaning", () => {
    expect(() => resolveDatabaseUrl({ ...PARTS, DB_HOST: "evil.com/x?" }, "node-pg")).toThrow(/DB_HOST/);
    expect(() => resolveDatabaseUrl({ ...PARTS, DB_PORT: "70000" }, "node-pg")).toThrow(/DB_PORT/);
    expect(() => resolveDatabaseUrl({ ...PARTS, DB_NAME: "db?sslmode=disable" }, "node-pg")).toThrow(/DB_NAME/);
  });

  it("refuses both forms at once", () => {
    expect(() => resolveDatabaseUrl({ ...PARTS, DATABASE_URL: "postgresql://u:p@h/db" }, "node-pg")).toThrow(/either/);
  });
});
