const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const full = new Intl.NumberFormat("en-US");

/** 1_250_000_000n cents → "$12.5M" (or "$45K / mo" for rentals). */
export function formatPrice(priceCents: bigint, currency = "USD", purpose: "SALE" | "RENT" = "SALE") {
  const amount = Number(priceCents / 100n);
  const symbol = currency === "USD" ? "$" : `${currency} `;
  return `${symbol}${compact.format(amount)}${purpose === "RENT" ? " / mo" : ""}`;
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
