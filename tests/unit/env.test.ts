import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env-schema";

const DB = { DATABASE_URL: "postgresql://u:p@localhost:5432/db" };
const SECRETS = { SESSION_SECRET: "s".repeat(32), IP_HASH_SALT: "t".repeat(16) };
/** A complete real deployment. */
const PROD = {
  ...DB,
  ...SECRETS,
  NODE_ENV: "production",
  SITE_URL: "https://aurelia-estates.pk",
  SES_FROM: "Aurelia Estates <no-reply@aurelia-estates.pk>",
};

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
    const ok = parseEnv(PROD);
    expect(ok.SESSION_SECRET).toBe("s".repeat(32));
    expect(ok.STRICT_DELIVERY).toBe(true);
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

describe("production delivery checks", () => {
  it("refuse localhost or missing SITE_URL and placeholder mail addresses when APP_ENV is unset (fail closed)", () => {
    expect(() => parseEnv({ ...PROD, SITE_URL: undefined })).toThrow(/SITE_URL/);
    expect(() => parseEnv({ ...PROD, SITE_URL: "http://localhost:3000" })).toThrow(/SITE_URL/);
    expect(() => parseEnv({ ...PROD, SITE_URL: "http://aurelia-estates.pk" })).toThrow(/https/);
    expect(() => parseEnv({ ...PROD, SES_FROM: undefined })).toThrow(/SES_FROM/);
    expect(() => parseEnv({ ...PROD, SES_FROM: "Aurelia <no-reply@aurelia.local>" })).toThrow(/SES_FROM/);
    expect(() => parseEnv({ ...PROD, ENQUIRY_NOTIFY_EMAIL: "hello@aurelia.example" })).toThrow(/ENQUIRY_NOTIFY_EMAIL/);
    expect(parseEnv({ ...PROD, ENQUIRY_NOTIFY_EMAIL: "team@aurelia-estates.pk" }).ENQUIRY_NOTIFY_EMAIL).toBe("team@aurelia-estates.pk");
  });

  it("are reported, not fatal, on staging (it runs before HTTPS and email are set up)", () => {
    const env = parseEnv({ ...PROD, APP_ENV: "staging", SES_FROM: "x@aurelia.local" });
    expect(env.DELIVERY_WARNINGS).toEqual([expect.stringMatching(/^SES_FROM:/)]);
    expect(env.STRICT_DELIVERY).toBe(true); // Settings still refuses placeholder addresses
  });

  it("are skipped for the local stack (APP_ENV=local with LocalStack)", () => {
    const local = parseEnv({
      ...DB,
      ...SECRETS,
      NODE_ENV: "production",
      APP_ENV: "local",
      AWS_ENDPOINT_URL: "http://localhost.localstack.cloud:4566",
      SITE_URL: "http://localhost:3000",
      SES_FROM: "Aurelia Estates <no-reply@aurelia.local>",
      ENQUIRY_NOTIFY_EMAIL: "hello@aurelia.example",
    });
    expect(local.STRICT_DELIVERY).toBe(false);
    expect(local.LOCAL_STACK).toBe(true);
  });

  it("refuse APP_ENV=local without a LocalStack endpoint, so it can't switch them off on AWS", () => {
    expect(() => parseEnv({ ...PROD, APP_ENV: "local" })).toThrow(/APP_ENV/);
    expect(() => parseEnv({ ...DB, APP_ENV: "local" })).toThrow(/APP_ENV/);
  });

  it("never block development or tests", () => {
    for (const NODE_ENV of ["development", "test"]) {
      const env = parseEnv({ ...DB, NODE_ENV, SES_FROM: "x@aurelia.local", ENQUIRY_NOTIFY_EMAIL: "hello@aurelia.example" });
      expect(env.STRICT_DELIVERY).toBe(false);
    }
  });

  it("are skipped while next build runs (placeholder values, no server)", () => {
    expect(parseEnv({ ...DB, ...SECRETS, NODE_ENV: "production", NEXT_PHASE: "phase-production-build" }).STRICT_DELIVERY).toBe(false);
  });

  it("reject unknown APP_ENV values", () => {
    expect(() => parseEnv({ ...PROD, APP_ENV: "prod" })).toThrow(/APP_ENV/);
  });
});

describe("a staging task on AWS (DB_* settings, APP_ENV=staging)", () => {
  // What phase 8c's task definition provides: no DATABASE_URL, no AWS_ENDPOINT_URL
  const task = {
    NODE_ENV: "production",
    APP_ENV: "staging",
    DB_HOST: "aurelia-staging.abc123.ap-southeast-2.rds.amazonaws.com",
    DB_NAME: "aurelia",
    DB_USER: "aurelia_app",
    DB_PASSWORD: "generated-by-terraform",
    DB_TLS_CA: "/app/certs/rds-ca-bundle.pem",
    SESSION_SECRET: "s".repeat(32),
    IP_HASH_SALT: "h".repeat(16),
    TRUST_PROXY_HOPS: "1",
  };

  // Phase 8c runs staging on the load balancer's plain-http address with no SES sender
  // until HTTPS and email arrive (8d). Staging starts and reports; production refuses.
  const alb = "http://aurelia-staging-123456789.ap-southeast-2.elb.amazonaws.com";

  it("staging starts on http without a sender, and reports both", () => {
    const env = parseEnv({ ...task, SITE_URL: alb });
    expect(env.STRICT_DELIVERY).toBe(true);
    expect(env.DELIVERY_WARNINGS).toEqual([expect.stringMatching(/^SITE_URL: must be https/), expect.stringMatching(/^SES_FROM:/)]);
  });

  it("production refuses the same settings", () => {
    expect(() => parseEnv({ ...task, APP_ENV: "production", SITE_URL: alb })).toThrow(/SITE_URL: must be https[\s\S]*SES_FROM/);
    expect(() => parseEnv({ ...task, APP_ENV: undefined, SITE_URL: alb })).toThrow(/SES_FROM/);
  });

  it("staging still needs a real site address", () => {
    expect(() => parseEnv(task)).toThrow(/SITE_URL: required/);
    expect(() => parseEnv({ ...task, SITE_URL: "http://localhost:3000" })).toThrow(/SITE_URL: required/);
  });

  it("starts with the CloudFront URL and a verified sender, strictly checked", () => {
    const env = parseEnv({
      ...task,
      SITE_URL: "https://d111111abcdef8.cloudfront.net",
      SES_FROM: "Aurelia Estates <owner@gmail.com>",
      ENQUIRY_NOTIFY_EMAIL: "owner@gmail.com",
    });
    expect(env).toMatchObject({ STRICT_DELIVERY: true, LOCAL_STACK: false, AWS_REGION: "ap-southeast-2", DELIVERY_WARNINGS: [] });
    expect(new URL(env.DATABASE_URL).searchParams.get("sslmode")).toBe("verify-full");
  });

  it("APP_ENV=local is refused on AWS (no LocalStack endpoint)", () => {
    expect(() => parseEnv({ ...task, APP_ENV: "local" })).toThrow(/APP_ENV/);
  });
});
