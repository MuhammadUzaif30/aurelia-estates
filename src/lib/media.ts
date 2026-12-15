import "server-only";
import { env } from "@/lib/env";
import { log } from "@/lib/logger";
import { keyFromUrl } from "@/lib/media-orphans";
import { deleteObjects } from "@/lib/s3";

/** Object keys for URLs we host (under S3_PUBLIC_URL); third-party URLs (seed photos) are ignored. */
export function ownedKeys(urls: (string | null | undefined)[], publicBase = env.S3_PUBLIC_URL): string[] {
  if (!publicBase) return [];
  return urls.map((u) => keyFromUrl(u, publicBase)).filter((k): k is string => k !== null);
}

/**
 * Deletes our stored objects for the given URLs. Call after the DB change commits:
 * a failure is logged, never thrown, and leaves an orphan for `npm run media:reconcile`
 * rather than a row pointing at a missing file.
 */
export async function deleteMedia(urls: (string | null | undefined)[]) {
  const keys = ownedKeys(urls);
  if (!keys.length) return;
  try {
    await deleteObjects(keys);
    log.info("media.deleted", { count: keys.length });
  } catch (e) {
    log.error("media.delete_failed", { count: keys.length, keys, error: e });
  }
}
