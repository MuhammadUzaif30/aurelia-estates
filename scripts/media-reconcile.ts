// Finds (and with --apply deletes) media objects that no database row references:
// uploads that were never finalized, or deletes that failed after the row was removed.
//
//   npm run media:reconcile                    # dry run: list orphans
//   npm run media:reconcile -- --apply         # delete them
//   npm run media:reconcile -- --min-age-hours=6
//
// Objects younger than --min-age-hours (default 24) are skipped: they may be uploads in flight.
// On AWS, the lifecycle rule on the upload=pending tag catches unfinished uploads; run this
// as a scheduled task for the rest.
import "dotenv/config";
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { findOrphans, keyFromUrl, MANAGED_PREFIXES, type StoredObject } from "../src/lib/media-orphans";
import { resolveDatabaseUrl } from "../src/lib/database-url";
import { DEFAULT_AWS_REGION } from "../src/lib/env-schema";

const apply = process.argv.includes("--apply");
const minAgeArg = process.argv.find((a) => a.startsWith("--min-age-hours="));
const minAgeHours = minAgeArg ? Number(minAgeArg.split("=")[1]) : 24;

const bucket = process.env.S3_BUCKET ?? "aurelia-media";
const publicBase = process.env.S3_PUBLIC_URL;
if (!publicBase) throw new Error("S3_PUBLIC_URL is not set");
if (!Number.isFinite(minAgeHours) || minAgeHours < 0) throw new Error("--min-age-hours must be a number ≥ 0");

const s3 = new S3Client({
  region: process.env.AWS_REGION || DEFAULT_AWS_REGION,
  ...(process.env.AWS_ENDPOINT_URL ? { endpoint: process.env.AWS_ENDPOINT_URL, forcePathStyle: true } : {}),
});
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: resolveDatabaseUrl(process.env, "node-pg") }) });

async function listAll(): Promise<StoredObject[]> {
  const out: StoredObject[] = [];
  for (const Prefix of MANAGED_PREFIXES) {
    let ContinuationToken: string | undefined;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix, ContinuationToken }));
      for (const o of page.Contents ?? []) if (o.Key && o.LastModified) out.push({ key: o.Key, lastModified: o.LastModified });
      ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (ContinuationToken);
  }
  return out;
}

async function main() {
  const [objects, images, tours, agents] = await Promise.all([
    listAll(),
    prisma.propertyImage.findMany({ select: { url: true } }),
    prisma.property.findMany({ where: { tourUrl: { not: null } }, select: { tourUrl: true } }),
    prisma.agent.findMany({ select: { photoUrl: true } }),
  ]);
  const referenced = new Set(
    [...images.map((i) => i.url), ...tours.map((t) => t.tourUrl), ...agents.map((a) => a.photoUrl)]
      .map((u) => keyFromUrl(u, publicBase!))
      .filter((k): k is string => k !== null),
  );

  const orphans = findOrphans(objects, referenced, new Date(), minAgeHours * 3600_000);
  console.log(`${objects.length} objects, ${referenced.size} referenced, ${orphans.length} orphaned (older than ${minAgeHours} h).`);
  for (const o of orphans) console.log(`  ${o.key}  (${o.lastModified.toISOString()})`);

  if (!apply) {
    if (orphans.length) console.log("Dry run: re-run with --apply to delete them.");
    return;
  }
  for (let i = 0; i < orphans.length; i += 1000) {
    const chunk = orphans.slice(i, i + 1000);
    await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: chunk.map((o) => ({ Key: o.key })), Quiet: true } }));
  }
  console.log(`Deleted ${orphans.length} object(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
