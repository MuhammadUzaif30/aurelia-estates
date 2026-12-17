/**
 * Whether a public listing or advisor slug exists, decided in Proxy before anything
 * renders. With Cache Components a page streams its shell (status 200) before its own
 * notFound() runs, so only a check in front of the page can return a real 404 on the
 * first request. It also stops random slugs from writing 404 pages into the ISR cache.
 *
 * Answers are kept in a small in-process LRU: hits for 60 s, misses for 10 s. Admin
 * writes in this process clear it (clearSlugPresence). Another task's cache can lag by
 * at most those TTLs (see docs/ROADMAP.md, phase 8). Any database error or timeout
 * fails open: the request goes through and the page's own notFound() is the backstop.
 */

export type SlugKind = "property" | "agent";
export type Presence = "exists" | "missing" | "unknown" | { redirectTo: string };
/** true: live here; false: not found; redirectTo: an old address of a live listing */
export type LookupResult = boolean | { redirectTo: string };

/** Same shape the admin enforces for slugs (lowercase words joined by single hyphens). */
const SLUG_SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 120;

export function isPlausibleSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= MAX_SLUG_LENGTH && SLUG_SHAPE.test(slug);
}

type Entry = { value: LookupResult; expiresAt: number };

export type PresenceCacheOptions = {
  max?: number;
  hitTtlMs?: number;
  missTtlMs?: number;
  now?: () => number;
};

/** Bounded LRU with separate TTLs for hits and misses. */
export class PresenceCache {
  readonly max: number;
  readonly hitTtlMs: number;
  readonly missTtlMs: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry>();

  constructor({ max = 1000, hitTtlMs = 60_000, missTtlMs = 10_000, now = Date.now }: PresenceCacheOptions = {}) {
    this.max = max;
    this.hitTtlMs = hitTtlMs;
    this.missTtlMs = missTtlMs;
    this.now = now;
  }

  get(key: string): LookupResult | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Refresh recency: Map keeps insertion order, so re-insert to mark as most recent
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: LookupResult): void {
    this.entries.delete(key);
    // A redirect is a hit: it came from a live listing
    this.entries.set(key, { value, expiresAt: this.now() + (value === false ? this.missTtlMs : this.hitTtlMs) });
    while (this.entries.size > this.max) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

// One cache per process, shared by the Proxy bundle and server actions (which clear it).
const globalForPresence = globalThis as unknown as { slugPresence?: PresenceCache };
export const slugPresence = (globalForPresence.slugPresence ??= new PresenceCache());

/** Called by admin writes that can create, rename, publish, unpublish or delete a slug. */
export function clearSlugPresence(): void {
  slugPresence.clear();
}

export type Lookup = (kind: SlugKind, slug: string) => Promise<LookupResult>;

/** Rejects after `ms`; the underlying query is left to finish on its own. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`slug lookup timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * "missing" only when the database positively says so (or the slug can't be valid);
 * "unknown" on any error or timeout, so callers fail open.
 */
export async function checkSlug(
  kind: SlugKind,
  slug: string,
  lookup: Lookup,
  { cache = slugPresence, timeoutMs = 1500, onError }: { cache?: PresenceCache; timeoutMs?: number; onError?: (e: unknown) => void } = {},
): Promise<Presence> {
  if (!isPlausibleSlug(slug)) return "missing";
  const key = `${kind}:${slug}`;
  const cached = cache.get(key);
  if (cached !== undefined) return toPresence(cached);
  try {
    const found = await withTimeout(lookup(kind, slug), timeoutMs);
    cache.set(key, found);
    return toPresence(found);
  } catch (e) {
    onError?.(e);
    return "unknown";
  }
}

function toPresence(v: LookupResult): Presence {
  if (typeof v === "object") return { redirectTo: v.redirectTo };
  return v ? "exists" : "missing";
}
