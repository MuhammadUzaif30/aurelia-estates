// Pakistani phone numbers, as typed by an admin: "+92 300 1234567", "0300-1234567",
// "0092 51 1234567", "(051) 111 222 333". Pure, so it is unit-tested directly.

export type PkPhone = { nsn: string; e164: string; mobile: boolean };

/**
 * Parses a Pakistani number into its national significant number (no leading 0 or 92).
 * Mobiles are 3XX XXXXXXX (10 digits); landlines and UAN numbers are 9 to 11 digits
 * starting with an area code (never 0; a leading 3 means a mobile). Returns null otherwise.
 */
export function parsePkPhone(input: string): PkPhone | null {
  const raw = input.trim();
  if (!/^[+(\d][\d\s().-]*$/.test(raw)) return null;
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    if (!digits.startsWith("92")) return null;
    digits = digits.slice(2);
  } else if (digits.startsWith("0092")) {
    digits = digits.slice(4);
  } else if (digits.startsWith("0")) {
    digits = digits.slice(1);
  } else {
    return null; // no country code and no trunk 0: ambiguous
  }

  const mobile = digits.startsWith("3");
  if (mobile ? !/^3\d{9}$/.test(digits) : !/^[1-9]\d{8,10}$/.test(digits)) return null;
  return { nsn: digits, e164: `+92${digits}`, mobile };
}

/** Display form: "+92 300 1234567" for mobiles, "+92 51 1234567"-style for landlines. */
export function formatPkPhone(phone: PkPhone): string {
  if (phone.mobile) return `+92 ${phone.nsn.slice(0, 3)} ${phone.nsn.slice(3)}`;
  // Two-digit area codes for the big cities, three for the rest
  const big = /^(21|22|41|42|51|52|55|61|71|81|91)/.test(phone.nsn);
  const area = big ? 2 : 3;
  return `+92 ${phone.nsn.slice(0, area)} ${phone.nsn.slice(area)}`;
}
