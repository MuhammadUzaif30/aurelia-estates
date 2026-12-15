// Login throttling policy. Counts live in the LoginAttempt table (see the login action).

export const IP_LIMIT = { max: 5, windowMs: 15 * 60 * 1000 };
export const ACCOUNT_LIMIT = { max: 10, windowMs: 60 * 60 * 1000 };
/** Attempts older than this are pruned. */
export const ATTEMPT_RETENTION_MS = 24 * 60 * 60 * 1000;

export function isLockedOut(failures: { ip: number; account: number }): boolean {
  return failures.ip >= IP_LIMIT.max || failures.account >= ACCOUNT_LIMIT.max;
}

/** Emails are compared case-insensitively and never stored in clear in LoginAttempt. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}
