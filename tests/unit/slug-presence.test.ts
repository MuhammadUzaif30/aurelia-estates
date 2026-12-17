import { describe, expect, it, vi } from "vitest";
import { checkSlug, isPlausibleSlug, PresenceCache, type Lookup } from "@/lib/slug-presence";

function clock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("PresenceCache", () => {
  it("keeps hits for 60 s and misses for 10 s by default", () => {
    const c = clock();
    const cache = new PresenceCache({ now: c.now });
    cache.set("property:a", true);
    cache.set("property:b", false);

    c.advance(9_999);
    expect(cache.get("property:a")).toBe(true);
    expect(cache.get("property:b")).toBe(false);

    c.advance(1);
    expect(cache.get("property:b")).toBeUndefined();
    expect(cache.get("property:a")).toBe(true);

    c.advance(50_000);
    expect(cache.get("property:a")).toBeUndefined();
  });

  it("evicts the least recently used entry beyond its bound", () => {
    const cache = new PresenceCache({ max: 2 });
    cache.set("a", true);
    cache.set("b", true);
    cache.get("a"); // a is now the most recent
    cache.set("c", true);
    expect(cache.size).toBe(2);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(true);
    expect(cache.get("c")).toBe(true);
  });

  it("clear() forgets everything", () => {
    const cache = new PresenceCache();
    cache.set("a", true);
    cache.clear();
    expect(cache.get("a")).toBeUndefined();
  });
});

describe("isPlausibleSlug", () => {
  it.each(["margalla-edge-villa-e7", "a", "f-6-penthouse"])("accepts %s", (s) => expect(isPlausibleSlug(s)).toBe(true));
  it.each(["", "UPPER", "two--hyphens", "-lead", "trail-", "has space", "../etc", "x".repeat(121)])("rejects %j", (s) =>
    expect(isPlausibleSlug(s)).toBe(false),
  );
});

describe("checkSlug", () => {
  it("looks up once, then answers from the cache", async () => {
    const cache = new PresenceCache();
    const lookup = vi.fn<Lookup>().mockResolvedValue(true);
    expect(await checkSlug("property", "villa", lookup, { cache })).toBe("exists");
    expect(await checkSlug("property", "villa", lookup, { cache })).toBe("exists");
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("keys by kind, so a property and an agent with the same slug are separate", async () => {
    const cache = new PresenceCache();
    const lookup = vi.fn<Lookup>(async (kind) => kind === "agent");
    expect(await checkSlug("property", "sara", lookup, { cache })).toBe("missing");
    expect(await checkSlug("agent", "sara", lookup, { cache })).toBe("exists");
  });

  it("reports missing without querying for slugs that can't exist", async () => {
    const lookup = vi.fn<Lookup>();
    expect(await checkSlug("property", "NOT A SLUG", lookup, { cache: new PresenceCache() })).toBe("missing");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("fails open on a database error and caches nothing", async () => {
    const cache = new PresenceCache();
    const onError = vi.fn();
    const lookup = vi.fn<Lookup>().mockRejectedValue(new Error("connection refused"));
    expect(await checkSlug("property", "villa", lookup, { cache, onError })).toBe("unknown");
    expect(onError).toHaveBeenCalledOnce();
    expect(cache.size).toBe(0);
  });

  it("fails open when the lookup times out", async () => {
    vi.useFakeTimers();
    try {
      const cache = new PresenceCache();
      const lookup: Lookup = () => new Promise(() => {}); // never settles
      const result = checkSlug("property", "villa", lookup, { cache, timeoutMs: 1500 });
      await vi.advanceTimersByTimeAsync(1500);
      expect(await result).toBe("unknown");
      expect(cache.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("old addresses (slug redirects)", () => {
  it("answers a redirect to the current slug, cached like a hit", async () => {
    let now = 0;
    const cache = new PresenceCache({ now: () => now, hitTtlMs: 60_000, missTtlMs: 10_000 });
    let calls = 0;
    const lookup = async () => {
      calls++;
      return { redirectTo: "new-name" };
    };
    expect(await checkSlug("property", "old-name", lookup, { cache })).toEqual({ redirectTo: "new-name" });
    now = 30_000; // past the miss TTL, within the hit TTL
    expect(await checkSlug("property", "old-name", lookup, { cache })).toEqual({ redirectTo: "new-name" });
    expect(calls).toBe(1);
  });

  it("an old address of a draft is missing (the lookup answers false)", async () => {
    const cache = new PresenceCache();
    expect(await checkSlug("property", "old-name", async () => false, { cache })).toBe("missing");
  });
});
