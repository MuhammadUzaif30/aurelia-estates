import "server-only";
import { headers } from "next/headers";
import { env } from "@/lib/env";
import { clientIp, saltedHash } from "@/lib/ip";

/** Salted hash of the caller's IP (see clientIp for which header is trusted). */
export async function clientIpHash() {
  return saltedHash(clientIp(await headers(), env.TRUST_PROXY_HOPS), env.IP_HASH_SALT);
}
