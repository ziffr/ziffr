// Visitor addresses: grouped so one person with a whole IPv6 block counts once (/64), and hashed with a salt before anything
// is stored, so the usage log never holds an address (spec 0099).
import { createHmac } from "node:crypto";
import { isIP, isIPv4, isIPv6 } from "node:net";

/** Expands an IPv6 address to its eight 16-bit groups (handles `::` and a trailing IPv4 part). */
function groups(ip: string): number[] {
  let s = ip.toLowerCase().split("%")[0];
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    const p = v4[1].split(".").map(Number);
    s = s.replace(v4[1], `${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`);
  }
  const [head, tail] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail === undefined ? [] : tail ? tail.split(":") : [];
  const fill = tail === undefined ? [] : Array<string>(8 - h.length - t.length).fill("0");
  return [...h, ...fill, ...t].map((x) => parseInt(x, 16));
}

/** The key a visitor is counted under: an IPv4 address as is, an IPv6 address as its /64 block, anything else as "invalid". */
export function ipGroup(ip: string): string {
  if (isIPv4(ip)) return ip;
  if (isIPv6(ip)) {
    const g = groups(ip);
    // An IPv4-mapped address (::ffff:a.b.c.d) is the IPv4 address.
    if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
    return `${g.slice(0, 4).map((x) => x.toString(16)).join(":")}::/64`;
  }
  return "invalid";
}

/** A salted, one-way hash of an address group, for the usage log. */
export function ipHash(group: string, salt: string): string {
  return createHmac("sha256", salt).update(group).digest("hex").slice(0, 24);
}

/** The same address in one spelling (an IPv4-mapped IPv6 address becomes plain IPv4), for comparing with the trusted list. */
const plain = (ip: string): string => ip.toLowerCase().replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/, "$1");

/**
 * The visitor's address. The X-Forwarded-For header is believed only when the connection itself comes from a trusted proxy
 * (an exact address in `trusted`; an empty list trusts nobody); then the right-most entry that is not itself a trusted proxy
 * is the visitor, because every proxy appends the peer it saw and anything left of that was written by the client. Returns null
 * when no valid address results, so the caller refuses the request instead of sharing one bucket.
 */
export function clientAddress(remote: string | undefined, forwardedFor: string | string[] | undefined, trusted: readonly string[]): string | null {
  if (!remote) return null;
  const peer = plain(remote);
  if (!isIP(peer)) return null;
  const trust = new Set(trusted.map(plain));
  const header = (Array.isArray(forwardedFor) ? forwardedFor.join(",") : forwardedFor ?? "").trim();
  if (!trust.has(peer) || header === "") return peer;
  const entries = header.split(",").map((e) => plain(e.trim()));
  for (let i = entries.length - 1; i >= 0; i--) {
    if (trust.has(entries[i])) continue;
    return isIP(entries[i]) ? entries[i] : null;
  }
  return peer;
}
