import { z } from "zod";
import { typeFields } from "@/lib/listing-schema";

// Parses URL search params into a typed, validated filter object.
// Shared by the server (query) and the client (filter bar).

const intParam = z.coerce.number().int().positive().optional().catch(undefined);

export const filtersSchema = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  purpose: z.enum(["SALE", "RENT"]).optional().catch(undefined),
  type: z.enum(["HOUSE", "APARTMENT", "VILLA", "PENTHOUSE", "PLOT", "COMMERCIAL"]).optional().catch(undefined),
  area: z.string().trim().max(80).optional().catch(undefined),
  beds: intParam,
  minPrice: intParam,
  maxPrice: intParam,
  // "size" is the old single "Largest" (covered area); kept so existing links still work
  sort: z
    .enum(["newest", "price-asc", "price-desc", "plot", "covered", "size"])
    .transform((s) => (s === "size" ? "covered" : s))
    .optional()
    .catch(undefined),
  view: z.enum(["grid", "map"]).optional().catch(undefined),
});

export type PropertyFilters = z.infer<typeof filtersSchema>;

export function parseFilters(raw: Record<string, string | string[] | undefined>): PropertyFilters {
  const flat = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v || undefined]),
  );
  return filtersSchema.parse(flat);
}

/** Filters minus presentation-only keys, with stable key order (good cache keys). */
export function queryFilters(f: PropertyFilters): PropertyFilters {
  return Object.fromEntries(
    Object.entries(f)
      .filter(([k]) => k !== "view")
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  ) as PropertyFilters;
}

export type SortKey = "newest" | "price-asc" | "price-desc" | "plot" | "covered";

/**
 * Size sorts that make sense for a type filter. Plot size (marla) and covered area (sq ft)
 * are different measures, so they are two sorts and are never compared with each other.
 */
export function sizeSorts(type: string | undefined): ("plot" | "covered")[] {
  if (!type) return ["plot", "covered"];
  const tf = typeFields(type);
  return [...(tf.land ? (["plot"] as const) : []), ...(tf.coveredArea ? (["covered"] as const) : [])];
}

/** The sort actually applied: a size sort that doesn't fit the type falls back to newest. */
export function effectiveSort(f: Pick<PropertyFilters, "sort" | "type">): SortKey {
  const s = f.sort ?? "newest";
  if ((s === "plot" || s === "covered") && !sizeSorts(f.type).includes(s)) return "newest";
  return s;
}

type Order = Record<string, "asc" | "desc" | { sort: "asc" | "desc"; nulls: "first" | "last" }>;

/**
 * Prisma orderBy for a sort. Listings without the measure go last, ordered by their other
 * size; ties go to the newest.
 */
export function orderByFor(sort: SortKey): Order[] {
  const newest: Order = { createdAt: "desc" };
  switch (sort) {
    case "price-asc":
      return [{ priceCents: "asc" }, newest];
    case "price-desc":
      return [{ priceCents: "desc" }, newest];
    case "plot":
      return [{ landMarla: { sort: "desc", nulls: "last" } }, { areaSqft: "desc" }, newest];
    case "covered":
      // Empty plots have 0 sq ft, so they sort last, then by plot size
      return [{ areaSqft: "desc" }, { landMarla: { sort: "desc", nulls: "last" } }, newest];
    default:
      return [newest];
  }
}

// Price steps in whole PKR. Monthly rents and sale prices live in different ranges.
export const RENT_PRICES = [
  [25_000, "25,000"],
  [50_000, "50,000"],
  [100_000, "1 Lakh"],
  [200_000, "2 Lakh"],
  [500_000, "5 Lakh"],
  [1_000_000, "10 Lakh"],
] as const;
export const SALE_PRICES = [
  [5_000_000, "50 Lakh"],
  [10_000_000, "1 Crore"],
  [20_000_000, "2 Crore"],
  [50_000_000, "5 Crore"],
  [100_000_000, "10 Crore"],
  [250_000_000, "25 Crore"],
  [500_000_000, "50 Crore"],
  [1_000_000_000, "100 Crore"],
] as const;

/** Price steps for the purpose filter; with no purpose, both ranges. */
export function priceSteps(purpose: string | undefined): readonly (readonly [number, string])[] {
  if (purpose === "RENT") return RENT_PRICES;
  if (purpose === "SALE") return SALE_PRICES;
  return [...RENT_PRICES, ...SALE_PRICES];
}
