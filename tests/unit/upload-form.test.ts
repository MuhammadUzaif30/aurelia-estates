import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { objectKey, UPLOAD_RULES, type UploadKind } from "@/lib/upload-policy";

// The local S3 (Moto) accepts any upload, whatever the form says, so no browser test would
// notice a rule going missing. These read the signed policy the browser is given.

const OWNER = "cmabcdefghijklmnopqrstuvw";
const FILE = "0123456789abcdef01234567";
const BUCKET = "media-test-bucket";
const PENDING = "<Tagging><TagSet><Tag><Key>upload</Key><Value>pending</Value></Tag></TagSet></Tagging>";
const NOW = new Date("2027-01-02T03:04:05Z");

type Condition = [string, unknown, unknown] | Record<string, string>;

async function formFor(kind: UploadKind, contentType: string) {
  const { presignUpload } = await import("@/lib/s3");
  const key = objectKey(kind, OWNER, FILE, contentType);
  const { url, fields } = await presignUpload(key, contentType, UPLOAD_RULES[kind].maxBytes);
  const policy = JSON.parse(Buffer.from(fields.Policy, "base64").toString()) as { expiration: string; conditions: Condition[] };
  const about = (name: string) =>
    policy.conditions.filter((c) => (Array.isArray(c) ? c[0] === name || c[1] === `$${name}` : name in c));
  return { key, url, fields, policy, about };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/x");
  vi.stubEnv("AWS_REGION", "ap-southeast-2");
  vi.stubEnv("AWS_ENDPOINT_URL", "");
  vi.stubEnv("AWS_ACCESS_KEY_ID", "test");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test");
  vi.stubEnv("S3_BUCKET", BUCKET);
  delete (globalThis as { s3?: unknown }).s3; // s3.ts keeps its client here outside production
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const MB = 1024 * 1024;
const cases: [UploadKind, string, number][] = [
  ["photo", "image/jpeg", 15 * MB],
  ["photo", "image/png", 15 * MB],
  ["photo", "image/webp", 15 * MB],
  ["tour", "image/jpeg", 25 * MB],
  ["agent", "image/jpeg", 5 * MB],
  ["agent", "image/png", 5 * MB],
  ["agent", "image/webp", 5 * MB],
];

describe.each(cases)("the upload form for a %s (%s)", (kind, contentType, maxBytes) => {
  it("limits the size, and refuses an empty file", async () => {
    const { about } = await formFor(kind, contentType);
    expect(about("content-length-range")).toEqual([["content-length-range", 1, maxBytes]]);
  });

  it("expires after 5 minutes", async () => {
    const { policy } = await formFor(kind, contentType);
    expect(new Date(policy.expiration).getTime() - NOW.getTime()).toBe(5 * 60 * 1000);
  });

  it("allows only the declared file type", async () => {
    const { about, fields } = await formFor(kind, contentType);
    expect(about("Content-Type")).toContainEqual(["eq", "$Content-Type", contentType]);
    expect(about("Content-Type").every((c) => (Array.isArray(c) ? c[0] === "eq" && c[2] === contentType : c["Content-Type"] === contentType))).toBe(true);
    expect(fields["Content-Type"]).toBe(contentType);
  });

  it("allows only the exact key, in our bucket", async () => {
    const { about, fields, key, policy } = await formFor(kind, contentType);
    expect(about("key")).toEqual([{ key }]);
    expect(about("bucket")).toEqual([{ bucket: BUCKET }]);
    expect(fields.key).toBe(key);
    // A prefix match would let the browser choose the rest of the name
    expect(policy.conditions.filter((c) => Array.isArray(c) && c[0] === "starts-with")).toEqual([]);
  });

  it('requires the "pending" tag', async () => {
    const { about, fields } = await formFor(kind, contentType);
    expect(about("tagging")).toContainEqual(["eq", "$tagging", PENDING]);
    expect(about("tagging").every((c) => (Array.isArray(c) ? c[0] === "eq" && c[2] === PENDING : c.tagging === PENDING))).toBe(true);
    expect(fields.tagging).toBe(PENDING);
  });
});
