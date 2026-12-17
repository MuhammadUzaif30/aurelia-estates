// Amenity choices for the listing form. Pure, so it is unit-tested directly.

/** Offered on every listing, first. Everything already used elsewhere is offered too. */
export const COMMON_AMENITIES = [
  "Servant quarter",
  "Lawn",
  "Basement",
  "Covered parking",
  "Standby generator",
  "Solar panels",
  "Security system",
  "Gym",
  "Pool",
  "Rooftop terrace",
  "Margalla views",
  "Pet friendly",
] as const;

const key = (s: string) => s.trim().toLowerCase();

/** Splits typed text on commas and new lines, as the stored field always has. */
export function splitAmenities(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Adds without duplicates (ignoring case), keeping the existing order. */
export function addAmenities(current: string[], more: string[]): string[] {
  const seen = new Set(current.map(key));
  const out = [...current];
  for (const m of more) {
    if (!seen.has(key(m))) {
      seen.add(key(m));
      out.push(m.trim());
    }
  }
  return out;
}

/**
 * The checkboxes: the common ones, then this listing's own (even unusual ones, so nothing
 * stored is ever dropped), then the rest used on other listings. No case-insensitive repeats.
 */
export function amenityChoices(selected: string[], used: string[]): { common: string[]; more: string[] } {
  const common = addAmenities([...COMMON_AMENITIES], selected);
  const seen = new Set(common.map(key));
  const more = used.filter((u) => !seen.has(key(u)));
  return { common, more: addAmenities([], more) };
}
