// The network address of an Installation audit line (spec 0084 ticket B7 and B3; GLOSSARY: Installation Admin): one place
// that says what may be stored as one and where it may come from. The audit is add-only, so a wrong shape could never
// be corrected afterwards; it is checked before it is written, and the column is an `inet`.
import { isIP } from "node:net";
import { networkAddress } from "./sign-in-limits";

/** An address in the shape the audit stores: an IPv4 or IPv6 address, or a network such as `2001:db8::/64`, in the spelling
 * Postgres reads; null for anything else (text, a list, a name, a port, an overlong value). */
export function auditAddress(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 64) return null;
  const [ip, mask, ...rest] = raw.trim().split("/");
  if (rest.length || !ip || isIP(ip) === 0) return null;
  if (mask !== undefined && !(/^\d{1,3}$/.test(mask) && Number(mask) <= (isIP(ip) === 4 ? 32 : 128))) return null;
  return mask === undefined ? ip.toLowerCase() : `${ip.toLowerCase()}/${mask}`;
}

/** The connecting address of a request, for the audit: only what the server's own proxy wrote (ZIFFR_PROXY_HOPS entries from
 * the right of X-Forwarded-For, see sign-in-limits.ts), never the header a browser sends; null when there is no such address. */
export function connectingAddress(headers: { get(name: string): string | null }, env?: Record<string, string | undefined>): string | null {
  return auditAddress(networkAddress(headers, env));
}
