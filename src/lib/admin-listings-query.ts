// The admin listings search and filters, kept in the URL. Pure, so it is unit-tested.
import { PROPERTY_TYPES } from "@/lib/listing-schema";

const VISIBILITY = ["live", "draft"] as const;
const STATUSES = ["AVAILABLE", "UNDER_OFFER", "SOLD", "RENTED"] as const;
const PURPOSES = ["SALE", "RENT"] as const;

export type ListingsQuery = {
  q: string;
  visibility?: (typeof VISIBILITY)[number];
  status?: (typeof STATUSES)[number];
  type?: (typeof PROPERTY_TYPES)[number];
  purpose?: (typeof PURPOSES)[number];
};

function pick<T extends string>(allowed: readonly T[], v: string): T | undefined {
  return (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

/** URL search params → a safe query; unknown values are ignored. */
export function parseListingsQuery(sp: Record<string, string | string[] | undefined>): ListingsQuery {
  const one = (v: string | string[] | undefined) => ((Array.isArray(v) ? v[0] : v) ?? "").trim();
  return {
    q: one(sp.q).slice(0, 100),
    visibility: pick(VISIBILITY, one(sp.visibility).toLowerCase()),
    status: pick(STATUSES, one(sp.status).toUpperCase()),
    type: pick(PROPERTY_TYPES, one(sp.type).toUpperCase()),
    purpose: pick(PURPOSES, one(sp.purpose).toUpperCase()),
  };
}

export function listingsHref(q: ListingsQuery, patch: Partial<ListingsQuery> = {}): string {
  const next = { ...q, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  for (const key of ["visibility", "status", "type", "purpose"] as const) {
    const v = next[key];
    if (v) params.set(key, v);
  }
  const s = params.toString();
  return `/admin/listings${s ? `?${s}` : ""}`;
}

export function hasFilters(q: ListingsQuery): boolean {
  return Boolean(q.q || q.visibility || q.status || q.type || q.purpose);
}

/** The Prisma where clause (title, sector, city or web address; each filter exact). */
export function listingsWhere(q: ListingsQuery) {
  const and: Record<string, unknown>[] = [];
  if (q.q) {
    and.push({
      OR: [
        { title: { contains: q.q, mode: "insensitive" } },
        { area: { contains: q.q, mode: "insensitive" } },
        { city: { contains: q.q, mode: "insensitive" } },
        { slug: { contains: q.q.toLowerCase() } },
      ],
    });
  }
  if (q.visibility) and.push({ published: q.visibility === "live" });
  if (q.status) and.push({ status: q.status });
  if (q.type) and.push({ type: q.type });
  if (q.purpose) and.push({ purpose: q.purpose });
  return { AND: and };
}
