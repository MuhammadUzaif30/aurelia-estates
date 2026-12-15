// Orphan detection for the media bucket. Pure, so it is unit-tested; scripts/media-reconcile.ts does the I/O.

export type StoredObject = { key: string; lastModified: Date };

/** Prefixes whose objects must be referenced by a database row. */
export const MANAGED_PREFIXES = ["listings/", "tours/", "agents/"] as const;

/** Key for a URL under the public media base, or null for third-party URLs. */
export function keyFromUrl(url: string | null | undefined, publicBase: string): string | null {
  if (!url) return null;
  const base = publicBase.replace(/\/+$/, "") + "/";
  return url.startsWith(base) ? decodeURIComponent(url.slice(base.length)) : null;
}

/**
 * Objects under managed prefixes that no row references and that are older than
 * `minAgeMs` (younger ones may be uploads still being finalized).
 */
export function findOrphans(objects: StoredObject[], referencedKeys: Set<string>, now: Date, minAgeMs: number): StoredObject[] {
  return objects.filter(
    (o) =>
      MANAGED_PREFIXES.some((p) => o.key.startsWith(p)) &&
      !referencedKeys.has(o.key) &&
      now.getTime() - o.lastModified.getTime() >= minAgeMs,
  );
}
