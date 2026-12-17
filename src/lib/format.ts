const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const full = new Intl.NumberFormat("en-US");
const short = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

const LAKH = 100_000;
const CRORE = 10_000_000;

/** Whole rupees in Pakistani notation: 85_000_000 → "8.5 Crore", 350_000 → "3.5 Lakh", 85_000 → "85,000". */
function pakistani(amount: number) {
  if (amount >= CRORE) return `${short.format(amount / CRORE)} Crore`;
  if (amount >= LAKH) return `${short.format(amount / LAKH)} Lakh`;
  return full.format(amount);
}

/**
 * Price in the smallest unit (paisa, cents) → display string.
 * PKR: 850_000_000_00n → "PKR 85 Crore", rentals "PKR 4.5 Lakh / mo".
 * USD: "$12.5M"; any other currency: "EUR 1.2M".
 */
export function formatPrice(priceCents: bigint, currency = "PKR", purpose: "SALE" | "RENT" = "SALE") {
  const amount = Number(priceCents / 100n);
  const value =
    currency === "PKR" ? `PKR ${pakistani(amount)}` : currency === "USD" ? `$${compact.format(amount)}` : `${currency} ${compact.format(amount)}`;
  return `${value}${purpose === "RENT" ? " / mo" : ""}`;
}

/**
 * Short price for tight spots (map pins, big stats): PKR 850_000_000_00n → "85 Cr",
 * rentals "4.5 Lakh/mo". Other currencies fall back to formatPrice.
 */
export function formatPriceShort(priceCents: bigint, currency = "PKR", purpose: "SALE" | "RENT" = "SALE") {
  if (currency !== "PKR") return formatPrice(priceCents, currency, purpose);
  const amount = Number(priceCents / 100n);
  const value =
    amount >= CRORE ? `${short.format(amount / CRORE)} Cr` : amount >= LAKH ? `${short.format(amount / LAKH)} Lakh` : compact.format(amount);
  return `${value}${purpose === "RENT" ? "/mo" : ""}`;
}

/** A PKR amount split for big display: number and unit set at different sizes ("168.5" + "Crore"). */
export function pkrParts(priceCents: bigint): { value: string; unit: string } {
  const amount = Number(priceCents / 100n);
  if (amount >= CRORE) return { value: short.format(amount / CRORE), unit: "Crore" };
  if (amount >= LAKH) return { value: short.format(amount / LAKH), unit: "Lakh" };
  return { value: full.format(amount), unit: "" };
}

/** Square feet per marla. Islamabad societies (DHA, Bahria) and Zameen.com use 225; CDA sectors officially use 272.25. */
export const SQFT_PER_MARLA = 225;

/** Plot size in sq ft, e.g. 40 marla → "9,000 sq ft". */
export function formatLandSqft(marla: number) {
  return formatArea(marla * SQFT_PER_MARLA);
}

/** Plot size in marla (20 marla = 1 kanal) → "2 Kanal", "1 Kanal 10 Marla", "10 Marla". */
export function formatLand(marla: number) {
  const kanal = Math.floor(marla / 20);
  const rest = marla % 20;
  return [kanal > 0 && `${kanal} Kanal`, rest > 0 && `${rest} Marla`].filter(Boolean).join(" ") || "0 Marla";
}

export function formatArea(sqft: number) {
  return `${full.format(sqft)} sq ft`;
}

export const propertyTypeLabel: Record<string, string> = {
  HOUSE: "House",
  APARTMENT: "Apartment",
  VILLA: "Villa",
  PENTHOUSE: "Penthouse",
  PLOT: "Plot",
  COMMERCIAL: "Commercial",
};

/**
 * Every date and time the team sees is Pakistan time, whatever zone the server runs in
 * (UTC in Docker and on AWS). Never format a date with a bare Intl.DateTimeFormat.
 */
export const BUSINESS_TIME_ZONE = "Asia/Karachi";

const dateTimeShort = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: BUSINESS_TIME_ZONE,
});
const dateTimeMedium = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: BUSINESS_TIME_ZONE });

/** "16 Dec, 23:37" in Pakistan time, for lists. */
export function formatDateTimeShort(date: Date): string {
  return dateTimeShort.format(date);
}

/** "16 Dec 2026, 23:37" in Pakistan time, for detail views and emails. */
export function formatDateTime(date: Date): string {
  return dateTimeMedium.format(date);
}

const dayKey = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: BUSINESS_TIME_ZONE });
const dateMedium = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: BUSINESS_TIME_ZONE });

/** The Pakistan calendar day of an instant, "2026-12-17": for date inputs and day comparisons. */
export function karachiDay(date: Date): string {
  return dayKey.format(date);
}

/** "Thu, 17 Dec 2026" in Pakistan time, for dates without a time (follow-ups). */
export function formatDate(date: Date): string {
  return dateMedium.format(date);
}
