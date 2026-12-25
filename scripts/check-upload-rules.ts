// Checks that real S3 enforces the rules in our upload form, and that an upload the app
// hasn't verified can't be read through the media CDN. The local S3 (Moto) ignores both.
//
//   S3_BUCKET=… S3_PUBLIC_URL=… npm run check:upload-rules        (see docs/RUNBOOK.md)
//
// It uses the app's own form, uploads small files under one made-up agent, and deletes them.
// It prints statuses and S3 error codes only: the bucket's name holds the AWS account ID.
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { DeleteObjectsCommand, DeleteObjectTaggingCommand, S3Client } from "@aws-sdk/client-s3";
import { DEFAULT_AWS_REGION } from "../src/lib/env-schema";
import { createUploadForm } from "../src/lib/upload-form";
import { objectKey, UPLOAD_RULES } from "../src/lib/upload-policy";

const bucket = process.env.S3_BUCKET;
const publicBase = process.env.S3_PUBLIC_URL?.replace(/\/+$/, "");
if (!bucket || !publicBase) throw new Error("Set S3_BUCKET and S3_PUBLIC_URL");

const s3 = new S3Client({
  region: process.env.AWS_REGION || DEFAULT_AWS_REGION,
  ...(process.env.AWS_ENDPOINT_URL ? { endpoint: process.env.AWS_ENDPOINT_URL, forcePathStyle: true } : {}),
});

const TYPE = "image/jpeg";
const { maxBytes } = UPLOAD_RULES.agent;
const owner = `uploadrules${randomBytes(6).toString("hex")}`;
const newKey = () => objectKey("agent", owner, randomBytes(12).toString("hex"), TYPE);
const used = new Set<string>();

let failed = 0;
function report(ok: boolean, what: string, detail: string) {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what} (${detail})`);
}

/** Posts a file with the app's form; `send` replaces form fields, as a tampering browser could. */
async function upload(size: number, { send = {}, expiresSeconds, waitMs = 0 }: { send?: Record<string, string>; expiresSeconds?: number; waitMs?: number } = {}) {
  const key = newKey();
  const { url, fields } = await createUploadForm(s3, { bucket: bucket!, key, contentType: TYPE, maxBytes, expiresSeconds });
  await sleep(waitMs);
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...fields, ...send })) body.append(name, value);
  body.append("file", new Blob([new Uint8Array(size)]), "check.jpg");
  used.add(key).add(send.key ?? key);
  const res = await fetch(url, { method: "POST", body });
  const code = /<Code>(\w+)<\/Code>/.exec(await res.text())?.[1];
  return { key, ok: res.ok, status: res.status, code, detail: [res.status, code].filter(Boolean).join(" ") };
}

async function refused(what: string, expected: string, result: ReturnType<typeof upload>) {
  const r = await result;
  report(!r.ok && r.code === expected, `${what} is refused`, r.detail);
}

/** What a visitor gets for this object. */
const read = async (key: string) => (await fetch(`${publicBase}/${key}`)).status;

async function main() {
  const good = await upload(1000);
  report(good.ok, "a correct upload is accepted", good.detail);

  await refused(`a file over ${maxBytes / 1024 / 1024} MB`, "EntityTooLarge", upload(maxBytes + 1));
  await refused("a different file type", "AccessDenied", upload(1000, { send: { "Content-Type": "text/html" } }));
  await refused("an expired form", "AccessDenied", upload(1000, { expiresSeconds: 1, waitMs: 5000 }));
  await refused("a different file name", "AccessDenied", upload(1000, { send: { key: newKey() } }));
  await refused("an upload without the pending tag", "AccessDenied", upload(1000, { send: { tagging: "<Tagging><TagSet></TagSet></Tagging>" } }));

  if (!good.ok) return;
  const pending = await read(good.key);
  report(pending === 403, "a pending upload can't be read through the CDN", String(pending));

  // The same file must become readable once verified, or the 403 above proves nothing
  await s3.send(new DeleteObjectTaggingCommand({ Bucket: bucket, Key: good.key }));
  let kept = await read(good.key);
  for (let i = 0; i < 12 && kept !== 200; i++) {
    await sleep(5000); // CloudFront caches the 403 above for 10 seconds
    kept = await read(good.key);
  }
  report(kept === 200, "it can be read once the tag is removed", String(kept));
}

main()
  .catch((e: Error) => report(false, "the check ran to the end", e.name)) // the message may name the bucket
  .finally(async () => {
    const Objects = [...used].map((Key) => ({ Key }));
    const cleaned = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects, Quiet: true } })).then((r) => !r.Errors?.length, () => false);
    report(cleaned, "the test files are deleted", `${Objects.length} names`);
    process.exitCode = failed ? 1 : 0;
  });
