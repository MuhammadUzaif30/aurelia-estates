import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env-schema";

const DB = { DATABASE_URL: "postgresql://u:p@localhost:5432/db" };

describe("parseEnv", () => {
  it("fills safe local defaults in development", () => {
    const env = parseEnv({ ...DB, NODE_ENV: "development" });
    expect(env.SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(env.TRUST_PROXY_HOPS).toBe(0);
    expect(env.AWS_ENDPOINT_URL).toBeUndefined();
  });

  it("defaults AWS_REGION to ap-southeast-2 and rejects anything that isn't a region code", () => {
    expect(parseEnv(DB).AWS_REGION).toBe("ap-southeast-2");
    expect(parseEnv({ ...DB, AWS_REGION: " eu-west-1 " }).AWS_REGION).toBe("eu-west-1");
    expect(() => parseEnv({ ...DB, AWS_REGION: "mumbai" })).toThrow(/AWS_REGION/);
  });

  it("requires DATABASE_URL", () => {
    expect(() => parseEnv({ NODE_ENV: "development" })).toThrow(/DATABASE_URL/);
  });

  it("builds DATABASE_URL from the DB_* settings (AWS)", () => {
    const env = parseEnv({
      DB_HOST: "db.example.internal",
      DB_NAME: "aurelia",
      DB_USER: "aurelia_app",
      DB_PASSWORD: "s3cr:t@",
      DB_TLS_CA: "/app/certs/rds-ca-bundle.pem",
    });
    const url = new URL(env.DATABASE_URL);
    expect(url.hostname).toBe("db.example.internal");
    expect(url.searchParams.get("sslmode")).toBe("verify-full");
    expect(() => parseEnv({ DB_HOST: "db.example.internal" })).toThrow(/Invalid environment:[\s\S]*DB_NAME/);
  });

  it("requires strong secrets in production", () => {
    expect(() => parseEnv({ ...DB, NODE_ENV: "production" })).toThrow(/SESSION_SECRET/);
    expect(() => parseEnv({ ...DB, NODE_ENV: "production", SESSION_SECRET: "short", IP_HASH_SALT: "s".repeat(16) })).toThrow(
      /SESSION_SECRET/,
    );
    expect(() => parseEnv({ ...DB, NODE_ENV: "production", SESSION_SECRET: "s".repeat(32) })).toThrow(/IP_HASH_SALT/);
    const ok = parseEnv({ ...DB, NODE_ENV: "production", SESSION_SECRET: "s".repeat(32), IP_HASH_SALT: "t".repeat(16) });
    expect(ok.SESSION_SECRET).toBe("s".repeat(32));
  });

  it("coerces and bounds TRUST_PROXY_HOPS", () => {
    expect(parseEnv({ ...DB, TRUST_PROXY_HOPS: "1" }).TRUST_PROXY_HOPS).toBe(1);
    expect(() => parseEnv({ ...DB, TRUST_PROXY_HOPS: "-1" })).toThrow();
  });

  it("treats blank optional URLs as unset and rejects bad ones", () => {
    expect(parseEnv({ ...DB, AWS_ENDPOINT_URL: "" }).AWS_ENDPOINT_URL).toBeUndefined();
    expect(() => parseEnv({ ...DB, S3_PUBLIC_URL: "not a url" })).toThrow(/S3_PUBLIC_URL/);
  });
});
