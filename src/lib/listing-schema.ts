import { z } from "zod";

// Validation for the admin listing form. Pure (no server imports) so it can be unit-tested.

export const PROPERTY_TYPES = ["HOUSE", "APARTMENT", "VILLA", "PENTHOUSE", "PLOT", "COMMERCIAL"] as const;
export const PURPOSES = ["SALE", "RENT"] as const;
export const STATUSES = ["AVAILABLE", "UNDER_OFFER", "SOLD", "RENTED"] as const;

/** A sale ends as Sold and a rental as Rented; the other final state doesn't apply. */
export const STATUSES_FOR: Record<(typeof PURPOSES)[number], readonly (typeof STATUSES)[number][]> = {
  SALE: ["AVAILABLE", "UNDER_OFFER", "SOLD"],
  RENT: ["AVAILABLE", "UNDER_OFFER", "RENTED"],
};

export const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  AVAILABLE: "Available",
  UNDER_OFFER: "Under offer",
  SOLD: "Sold",
  RENTED: "Rented",
};

export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** Which details a property type has. The admin form, the public specs, cards and filters all read this. */
export type TypeFields = {
  /** Plot size in kanal/marla */
  land: boolean;
  coveredArea: boolean;
  bedrooms: boolean;
  bathrooms: boolean;
  parking: boolean;
  yearBuilt: boolean;
  /** The generated floor plan on the public page */
  floorPlan: boolean;
};

const HOME: TypeFields = { land: true, coveredArea: true, bedrooms: true, bathrooms: true, parking: true, yearBuilt: true, floorPlan: true };

export const TYPE_FIELDS: Record<PropertyType, TypeFields> = {
  HOUSE: HOME,
  VILLA: HOME,
  APARTMENT: { ...HOME, land: false },
  PENTHOUSE: { ...HOME, land: false },
  // Offices and shops have washrooms and parking, but no bedrooms
  COMMERCIAL: { ...HOME, land: false, bedrooms: false },
  // Land only: nothing built to describe
  PLOT: { land: true, coveredArea: false, bedrooms: false, bathrooms: false, parking: false, yearBuilt: false, floorPlan: false },
};

/** TYPE_FIELDS for a stored type string; unknown values are treated as a home. */
export function typeFields(type: string): TypeFields {
  return TYPE_FIELDS[type as PropertyType] ?? HOME;
}

/** Types sized by plot (kanal/marla); the rest only have covered area. */
export const LAND_TYPES: ReadonlySet<string> = new Set(PROPERTY_TYPES.filter((t) => TYPE_FIELDS[t].land));

export const MARLA_PER_KANAL = 20;

/** "1 kanal 10 marla" → 30. Returns null when both parts are empty or zero. */
export function toMarla(kanal: number | undefined, marla: number | undefined): number | null {
  const total = (kanal ?? 0) * MARLA_PER_KANAL + (marla ?? 0);
  return total > 0 ? total : null;
}

/** 30 → { kanal: 1, marla: 10 }. */
export function fromMarla(total: number | null | undefined): { kanal: number; marla: number } {
  const t = total ?? 0;
  return { kanal: Math.floor(t / MARLA_PER_KANAL), marla: t % MARLA_PER_KANAL };
}

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

const text = (max: number) => z.string().trim().max(max);
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalInt = (min: number, max: number, msg: string) =>
  z.preprocess(blankToUndefined, z.coerce.number().int(msg).min(min, msg).max(max, msg).optional());
const intWithDefault = (min: number, max: number, msg: string) =>
  z.preprocess((v) => blankToUndefined(v) ?? 0, z.coerce.number().int(msg).min(min, msg).max(max, msg));
const optionalCoord = (min: number, max: number) =>
  z.preprocess(blankToUndefined, z.coerce.number(`Between ${min} and ${max}`).min(min).max(max).optional());

/** Whole rupees, commas and spaces allowed: "8,50,00,000" → 85000000. */
const pkr = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[,\s]/g, "") || "0" : v),
  z
    .string()
    .regex(/^\d{1,13}$/, "Whole rupees, digits only")
    .transform((s) => BigInt(s)),
);

export const listingSchema = z
  .object({
    title: text(120).min(3, "At least 3 characters"),
    slug: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
      z
        .string()
        .max(80)
        .regex(/^$|^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and single hyphens"),
    ),
    tagline: text(160).optional(),
    description: text(5000),
    type: z.enum(PROPERTY_TYPES, "Choose a type"),
    purpose: z.enum(PURPOSES),
    status: z.enum(STATUSES),
    featured: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
    agentId: z.preprocess(blankToUndefined, z.cuid("Choose an agent").optional()),
    pricePkr: pkr,
    kanal: optionalInt(0, 10_000, "Whole kanal, 0 or more"),
    marla: optionalInt(0, 19, "0 to 19 marla (20 marla = 1 kanal)"),
    areaSqft: intWithDefault(0, 1_000_000, "Whole sq ft, 0 or more"),
    bedrooms: intWithDefault(0, 50, "0 to 50"),
    bathrooms: intWithDefault(0, 50, "0 to 50"),
    parking: intWithDefault(0, 50, "0 to 50"),
    yearBuilt: optionalInt(1900, new Date().getFullYear() + 5, "A year between 1900 and 5 years from now"),
    amenities: z.preprocess(
      (v) =>
        typeof v === "string"
          ? v
              .split(/[,\n]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : v,
      z.array(z.string().max(60, "Each amenity up to 60 characters")).max(30, "Up to 30 amenities"),
    ),
    address: text(200),
    area: text(80),
    city: text(80).min(1, "Required"),
    latitude: optionalCoord(-90, 90),
    longitude: optionalCoord(-180, 180),
    videoUrl: z.preprocess(
      blankToUndefined,
      z.url({ protocol: /^https$/, error: "An https:// link" }).max(500).optional(),
    ),
  })
  .superRefine((v, ctx) => {
    if (!STATUSES_FOR[v.purpose].includes(v.status)) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: v.purpose === "RENT" ? "A rental can't be Sold; use Rented" : "A sale can't be Rented; use Sold",
      });
    }
  })
  .transform(({ pricePkr, kanal, marla, ...rest }) => {
    // Details the type doesn't have are cleared, so a plot never keeps stray bedrooms
    const tf = TYPE_FIELDS[rest.type];
    return {
      ...rest,
      slug: rest.slug || slugify(rest.title),
      priceCents: pricePkr * 100n,
      landMarla: tf.land ? toMarla(kanal, marla) : null,
      areaSqft: tf.coveredArea ? rest.areaSqft : 0,
      bedrooms: tf.bedrooms ? rest.bedrooms : 0,
      bathrooms: tf.bathrooms ? rest.bathrooms : 0,
      parking: tf.parking ? rest.parking : 0,
      yearBuilt: tf.yearBuilt ? rest.yearBuilt : undefined,
    };
  });

export type ListingInput = z.output<typeof listingSchema>;
export type ListingField = keyof z.input<typeof listingSchema>;

type PublishFacts = Parameters<typeof publishProblems>[0];

/**
 * Problems that stop a save on a listing that is already live: the same rules as
 * publishing, so a live listing can never lose its price, address or map location.
 * Drafts and unpublishing are never blocked (drafts stay flexible).
 */
export function liveSaveProblems(p: PublishFacts & { published: boolean; intent: "save" | "publish" | "unpublish" }): string[] {
  if (!p.published || p.intent !== "save") return [];
  return publishProblems(p);
}

/** The form field to highlight for each publish problem. */
export const PROBLEM_FIELD: Record<string, "pricePkr" | "address" | "area" | "city" | "latitude" | undefined> = {
  "Set a price": "pricePkr",
  "Add the street address": "address",
  "Add the sector or society": "area",
  "Add the city": "city",
  "Set the map location (latitude and longitude)": "latitude",
};

/** What's still missing before a listing can go live. Empty array means it can be published. */
export function publishProblems(p: {
  priceCents: bigint;
  address: string;
  area: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  imageCount: number;
}): string[] {
  const problems: string[] = [];
  if (p.imageCount < 1) problems.push("Add at least one photo");
  if (p.priceCents <= 0n) problems.push("Set a price");
  if (!p.address.trim()) problems.push("Add the street address");
  if (!p.area.trim()) problems.push("Add the sector or society");
  if (!p.city.trim()) problems.push("Add the city");
  if (!hasMapLocation(p.latitude, p.longitude)) problems.push("Set the map location (latitude and longitude)");
  return problems;
}

/** A real map position: both numbers, and not 0,0 (how a draft without one is stored). */
export function hasMapLocation(latitude: number | null | undefined, longitude: number | null | undefined): boolean {
  return (
    latitude != null && longitude != null && Number.isFinite(latitude) && Number.isFinite(longitude) && !(latitude === 0 && longitude === 0)
  );
}

export type ChecklistItem = {
  label: string;
  ok: boolean;
  /** "needed" blocks publishing (the same rules as publishProblems); "advice" only warns */
  level: "needed" | "advice";
};

/**
 * The publish checklist shown beside the Publish button. The needed items are exactly
 * publishProblems; a missing agent is advice only and never blocks publishing.
 */
export function publishChecklist(p: Parameters<typeof publishProblems>[0] & { agentId: string | null | undefined }): ChecklistItem[] {
  return [
    { label: "A cover photo", ok: p.imageCount > 0, level: "needed" },
    { label: "Price", ok: p.priceCents > 0n, level: "needed" },
    { label: "Street address", ok: Boolean(p.address.trim()), level: "needed" },
    { label: "Sector or society", ok: Boolean(p.area.trim()), level: "needed" },
    { label: "City", ok: Boolean(p.city.trim()), level: "needed" },
    { label: "Map location", ok: hasMapLocation(p.latitude, p.longitude), level: "needed" },
    { label: "An agent (recommended)", ok: Boolean(p.agentId), level: "advice" },
  ];
}
