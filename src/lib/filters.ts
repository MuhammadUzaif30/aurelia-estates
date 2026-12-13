import { z } from "zod";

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
  sort: z.enum(["newest", "price-asc", "price-desc", "size"]).optional().catch(undefined),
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
