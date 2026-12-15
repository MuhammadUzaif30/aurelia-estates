import "server-only";
import { env } from "@/lib/env";
import { log } from "@/lib/logger";

/** Object keys for URLs we host (under S3_PUBLIC_URL); third-party URLs (seed photos) are ignored. */
export function ownedKeys(urls: (string | null | undefined)[], publicBase = env.S3_PUBLIC_URL): string[] {
  if (!publicBase) return [];
  const base = publicBase.replace(/\/+$/, "") + "/";
  return urls.filter((u): u is string => !!u && u.startsWith(base)).map((u) => decodeURIComponent(u.slice(base.length)));
}

/**
 * Deletes our stored objects for the given URLs. Call after the DB change commits;
 * failures are logged, never thrown (an orphan is cleaned up later by the reconcile script).
 * S3 deletion is wired up with the upload flow (phase 5b).
 */
export async function deleteMedia(urls: (string | null | undefined)[]) {
  const keys = ownedKeys(urls);
  if (keys.length) log.info("media.delete_pending", { count: keys.length });
}
