// Contact links for the enquiry inbox.

export function mailtoHref(email: string, subject?: string): string {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/**
 * wa.me link in international format. Local Pakistani numbers ("0300 1234567") get
 * the 92 country code; "+92…" and "0092…" are kept. Returns null if too short to be real.
 */
export function whatsappHref(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  const international = phone.trim().startsWith("+");
  if (!international) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  }
  return digits.length >= 10 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}
