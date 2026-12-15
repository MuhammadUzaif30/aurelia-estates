import { createHmac, timingSafeEqual } from "node:crypto";

// Admin session token: base64url("adminId.sessionVersion.expiryMs") + "." + base64url(HMAC-SHA256).
// Stateless, but revocable: bumping AdminUser.sessionVersion invalidates every token issued before.

export type SessionPayload = { adminId: string; version: number; expiresAt: number };

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function mac(data: string, secret: string) {
  return createHmac("sha256", secret).update(data).digest();
}

export function signSession(payload: SessionPayload, secret: string): string {
  const body = Buffer.from(`${payload.adminId}.${payload.version}.${payload.expiresAt}`).toString("base64url");
  return `${body}.${mac(body, secret).toString("base64url")}`;
}

/** Returns the payload when the signature is valid and the token hasn't expired; otherwise null. */
export function verifySession(token: string | undefined, secret: string, now = Date.now()): SessionPayload | null {
  if (!token || token.length > 512) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;

  const expected = mac(body, secret);
  const given = Buffer.from(sig, "base64url");
  // timingSafeEqual throws on unequal lengths, so check first (length isn't secret)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  const fields = Buffer.from(body, "base64url").toString("utf8").split(".");
  if (fields.length !== 3) return null;
  const [adminId, versionStr, expiresStr] = fields;
  const version = Number(versionStr);
  const expiresAt = Number(expiresStr);
  if (!adminId || !Number.isInteger(version) || !Number.isFinite(expiresAt)) return null;
  if (expiresAt <= now) return null;

  return { adminId, version, expiresAt };
}
