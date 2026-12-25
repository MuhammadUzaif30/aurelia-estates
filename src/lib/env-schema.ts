import { z } from "zod";
import { resolveDatabaseUrl } from "./database-url";
import { isPlaceholderEmail, isPlaceholderHost } from "@/lib/deliverability";

// Pure schema so it can be unit-tested; src/lib/env.ts applies it to process.env.

const DEV_SECRET = "local-dev-session-secret-not-for-production";

/**
 * The project's AWS region (Sydney): the one region the account's organization policy
 * allows for these services. CloudFront, WAF and ACM-for-CloudFront live in us-east-1.
 * me-central-1 (the original default) isn't enabled for the account. Scripts and tests
 * fall back to this value too.
 */
export const DEFAULT_AWS_REGION = "ap-southeast-2";

const optionalUrl = z
  .string()
  .trim()
  .transform((v) => v || undefined)
  .pipe(z.url().optional())
  .optional();

const optionalEmail = z
  .string()
  .trim()
  .transform((v) => v || undefined)
  .pipe(z.email().optional())
  .optional();

const base = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /**
   * Where a production build runs. "local" is the local stack (npm run stack:up, the e2e
   * server, the Docker smoke test): the production image on localhost with local S3 and email and
   * test addresses. Unset means production, so a forgotten value fails closed.
   */
  APP_ENV: z
    .string()
    .trim()
    .transform((v) => v || undefined)
    .pipe(z.enum(["local", "staging", "production"]).optional())
    .optional(),
  /** Given directly, or built from DB_HOST and the other DB_* settings (see database-url.ts). */
  DATABASE_URL: z.string().min(1, "DATABASE_URL (or DB_HOST and the other DB_* settings) is required"),
  /** Public origin, used for sitemap.xml and robots.txt. */
  SITE_URL: z
    .url()
    .default("http://localhost:3000")
    .transform((u) => u.replace(/\/+$/, "")),
  SESSION_SECRET: z.string().optional(),
  IP_HASH_SALT: z.string().optional(),
  /** Number of trusted reverse proxies in front of the app (e.g. 1 behind an ALB). 0 ignores X-Forwarded-For. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  AWS_REGION: z
    .string()
    .trim()
    .regex(/^[a-z]{2}(-[a-z]+)+-\d$/, "Use a region code such as ap-southeast-2")
    .default(DEFAULT_AWS_REGION),
  /** Set only for local S3 (Moto, http://localhost:4566); unset on AWS. */
  AWS_ENDPOINT_URL: optionalUrl,
  /** Set only for the local email inbox (http://localhost:8005); unset on AWS. The AWS SDK's own name for it. */
  AWS_ENDPOINT_URL_SESV2: optionalUrl,
  S3_BUCKET: z.string().default("aurelia-media"),
  /** Public base URL for uploaded media: the local bucket URL in development, the CloudFront URL on AWS. */
  S3_PUBLIC_URL: optionalUrl,
  SES_FROM: z.string().default("Aurelia Estates <no-reply@aurelia.local>"),
  ENQUIRY_NOTIFY_EMAIL: optionalEmail,
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type Env = Omit<z.infer<typeof base>, "SESSION_SECRET" | "IP_HASH_SALT"> & {
  SESSION_SECRET: string;
  IP_HASH_SALT: string;
  /** Real deployment (production or staging): placeholder addresses and hosts are refused. */
  STRICT_DELIVERY: boolean;
  /** The production image running locally against local S3 and email (APP_ENV=local). */
  LOCAL_STACK: boolean;
  /**
   * Staging only: delivery problems that would stop production, reported instead (logged
   * at startup). Staging runs on plain http and without an SES sender until HTTPS and
   * email are set up; alerts then fail and the dashboard flags them.
   */
  DELIVERY_WARNINGS: string[];
};

const BUILD_PHASE = "phase-production-build";

export function parseEnv(source: Record<string, string | undefined>): Env {
  let databaseUrl: string | undefined;
  try {
    databaseUrl = resolveDatabaseUrl(source, "node-pg");
  } catch (error) {
    throw new Error(`Invalid environment:\n  ${(error as Error).message}`);
  }
  const parsed = base.safeParse({ ...source, DATABASE_URL: databaseUrl });
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment:\n${lines.join("\n")}`);
  }
  const e = parsed.data;
  const prod = e.NODE_ENV === "production";

  const problems: string[] = [];
  if (prod && (!e.SESSION_SECRET || e.SESSION_SECRET.length < 32)) {
    problems.push("  SESSION_SECRET: required in production, at least 32 characters");
  }
  if (prod && (!e.IP_HASH_SALT || e.IP_HASH_SALT.length < 16)) {
    problems.push("  IP_HASH_SALT: required in production, at least 16 characters");
  }

  // APP_ENV=local switches off the delivery checks below, so it is only accepted with a
  // local S3 endpoint: a real AWS task never sets AWS_ENDPOINT_URL, so a copied
  // APP_ENV=local can't quietly disable them there.
  const localRun = e.APP_ENV === "local";
  if (localRun && !e.AWS_ENDPOINT_URL) {
    problems.push("  APP_ENV: \"local\" is only for the local stack and needs AWS_ENDPOINT_URL (local S3); unset it on AWS");
  }

  // `next build` runs with NODE_ENV=production and placeholder values; the running server checks.
  const strict = prod && !localRun && source.NEXT_PHASE !== BUILD_PHASE;
  const staging = e.APP_ENV === "staging";
  // Production refuses to start on these; staging starts and reports them
  const delivery: string[] = [];
  if (strict) {
    const site = new URL(e.SITE_URL);
    if (!source.SITE_URL || isPlaceholderHost(site.hostname)) {
      problems.push(`  SITE_URL: required in production, the public https origin (got ${source.SITE_URL ? site.origin : "nothing"})`);
    } else if (site.protocol !== "https:") {
      delivery.push("  SITE_URL: must be https in production");
    }
    if (!source.SES_FROM || isPlaceholderEmail(e.SES_FROM)) {
      delivery.push("  SES_FROM: required in production, an address on the verified SES domain (placeholder domains can't send)");
    }
    if (e.ENQUIRY_NOTIFY_EMAIL && isPlaceholderEmail(e.ENQUIRY_NOTIFY_EMAIL)) {
      delivery.push("  ENQUIRY_NOTIFY_EMAIL: a placeholder address can never receive enquiry alerts");
    }
  }
  if (!staging) problems.push(...delivery);
  if (problems.length) throw new Error(`Invalid environment:\n${problems.join("\n")}`);

  return {
    ...e,
    SESSION_SECRET: e.SESSION_SECRET || DEV_SECRET,
    IP_HASH_SALT: e.IP_HASH_SALT || "local-dev-salt",
    STRICT_DELIVERY: strict,
    LOCAL_STACK: localRun,
    DELIVERY_WARNINGS: staging ? delivery.map((d) => d.trim()) : [],
  };
}
