import { createHash } from "node:crypto";

/**
 * The client's IP as seen by the app. X-Forwarded-For is spoofable, so it is only
 * read when `trustedHops` reverse proxies sit in front of us: each one appends the
 * address it saw, so the client is `trustedHops` entries from the right.
 * With no trusted proxy every request shares one "direct" bucket.
 */
export function clientIp(headers: Headers, trustedHops: number): string {
  if (trustedHops > 0) {
    const parts = (headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const fromRight = parts[parts.length - trustedHops];
    if (fromRight) return fromRight;
    const real = headers.get("x-real-ip")?.trim();
    if (real) return real;
  }
  return "direct";
}

/** Salted, truncated hash: lets us count requests per client without storing the raw value. */
export function saltedHash(value: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${value}`).digest("hex").slice(0, 32);
}
