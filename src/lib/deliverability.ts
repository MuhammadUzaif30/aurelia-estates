// Addresses and hosts that can never receive mail or serve the public site: reserved
// names (RFC 2606 / RFC 6761) and loopback. The local stack and the seed use them on
// purpose; production must not. Pure, so it is unit-tested.

const RESERVED_TLDS = ["example", "local", "localhost", "test", "invalid", "internal"];
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org"];

/** The bare address from "Name <user@host>" or "user@host". */
export function addressOf(value: string): string {
  const angle = value.match(/<([^<>]+)>\s*$/);
  return (angle ? angle[1] : value).trim().toLowerCase();
}

/** True for hosts that only exist locally or are reserved for documentation. */
export function isPlaceholderHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/\.$/, "");
  if (!h || h === "localhost" || /^127\.|^0\.0\.0\.0$|^\[?::1\]?$/.test(h)) return true;
  if (RESERVED_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`))) return true;
  const tld = h.split(".").pop() ?? "";
  return RESERVED_TLDS.includes(tld) || !h.includes(".");
}

/** True when mail to this address can never be delivered (placeholder or malformed). */
export function isPlaceholderEmail(value: string): boolean {
  const address = addressOf(value);
  const at = address.lastIndexOf("@");
  if (at < 1) return true;
  return isPlaceholderHost(address.slice(at + 1));
}
