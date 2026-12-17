// Enquiry follow-ups and repeat contacts. Pure, so it is unit-tested directly.
import { karachiDay } from "@/lib/format";

/** Pakistan has no daylight saving: a fixed +05:00 */
const PKT_OFFSET = "+05:00";

/**
 * A follow-up is a day, not a moment. "2026-12-20" (a date input) is stored as 09:00 that
 * day in Pakistan, so it reads as the same day in any zone the server runs in.
 */
export function followUpFromInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T09:00:00${PKT_OFFSET}`);
  return Number.isNaN(d.getTime()) || karachiDay(d) !== value ? null : d;
}

/** The stored follow-up as a date input value (its Pakistan day). */
export function followUpToInput(date: Date | null | undefined): string {
  return date ? karachiDay(date) : "";
}

export type FollowUpState = "overdue" | "today" | "upcoming";

/** Compared by Pakistan calendar day: due today, past, or later. */
export function followUpState(date: Date | null | undefined, now: Date): FollowUpState | null {
  if (!date) return null;
  const [day, today] = [karachiDay(date), karachiDay(now)];
  return day < today ? "overdue" : day === today ? "today" : "upcoming";
}

/** The end of today in Pakistan: anything at or before it is due. */
export function endOfKarachiDay(now: Date): Date {
  const start = new Date(`${karachiDay(now)}T00:00:00${PKT_OFFSET}`);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}

/**
 * Matching key for "the same person": the last 10 digits of a phone number, so
 * "0300 1234567", "+92 300 1234567" and "0092-300-1234567" match. Too few digits: no key.
 */
export function phoneKey(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

export function emailKey(email: string): string {
  return email.trim().toLowerCase();
}
