// What a Recipient may see of a list (spec 0081, decisions 13 and 14; GLOSSARY: Recipient, Release): pure rules, no database.
// An address with a live invitation (pending or active) sees every Release of the list. An address whose access was
// revoked keeps the view it had up to the moment access ended (the cutoff) and nothing newer, but only if it had ever
// signed in (otherwise it never had a view), and nothing at all when the Owner chose to hide everything.
import { createHash, randomBytes } from "node:crypto";
import { mailboxKey } from "@ziffr/core/mail";

/** The statuses of a Recipient's row for one list (the table's check). */
export type RecipientStatus = "pending" | "active" | "revoked" | "erased";

/** What the rules need of one Recipient row. */
export type RecipientRowState = { status: RecipientStatus; activatedAt: string | null; revokedAt: string | null; hiddenAt: string | null };

/** What an address may see of one list: everything, what was published up to a moment, or nothing. */
export type ListAccess = { kind: "all" } | { kind: "until"; at: string } | { kind: "none" };

/** The access of one address to one list from all of its rows for that list (a revoked one may be followed by a new
 * invitation): any live row means everything, else the latest cutoff of a revoked row that had a view and was not hidden. */
export function listAccess(rows: RecipientRowState[]): ListAccess {
  if (rows.some((r) => r.status === "pending" || r.status === "active")) return { kind: "all" };
  let until: string | null = null;
  for (const r of rows) {
    if (r.status !== "revoked" || r.hiddenAt || !r.activatedAt || !r.revokedAt) continue;
    if (until === null || new Date(r.revokedAt).getTime() > new Date(until).getTime()) until = r.revokedAt;
  }
  return until === null ? { kind: "none" } : { kind: "until", at: until };
}

/** Whether a Release published at this moment is inside the access. */
export function mayRead(access: ListAccess, publishedAt: string): boolean {
  if (access.kind === "all") return true;
  if (access.kind === "none") return false;
  return new Date(publishedAt).getTime() <= new Date(access.at).getTime();
}

/** The hash of the mailbox an address reaches (+tags dropped): what erasing a person finds rows by, and what the invitation
 * ledger counts per address. It is not a Recipient's identity: see exactHashOf. */
export const addressHashOf = (address: string): string => createHash("sha256").update(mailboxKey(address)).digest("hex");

/** An address as typed, as one spelling: trimmed, lowercase, the domain in its plain form (no trailing dot, international names
 * as punycode). A +tag is kept: it is part of who the address is. */
export function exactAddress(address: string): string {
  const [local = "", raw = ""] = String(address).toLowerCase().trim().split("@");
  let domain = raw.replace(/\.+$/, "");
  try { domain = new URL(`http://${domain}`).hostname; } catch { /* kept as typed; isAddress refuses most such */ }
  return `${local}@${domain}`;
}

/** The identity of a Recipient: the hash of its exact address. Two mailboxes that differ only by a +tag are two Recipients. */
export const exactHashOf = (address: string): string => createHash("sha256").update(exactAddress(address)).digest("hex");

/** SHA-256 of a secret, hex: only this is stored of a link's code, its one-time value and a session. */
export const secretHash = (secret: string): string => createHash("sha256").update(secret, "utf8").digest("hex");

/** A fresh secret: 32 random bytes, base64url. Made at run time, never written down anywhere. */
export const newSecret = (): string => randomBytes(32).toString("base64url");

/** A secret as a person's browser carries it: 43 characters of base64url. Anything else is refused before the database. */
export const isSecret = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);

/** How long a sign-in link works, in minutes. */
export const LINK_MINUTES = 30;
/** How long a Recipient's session lasts, in days. */
export const SESSION_DAYS = 14;
/** Invitation emails an Owner may cause in an hour (counted in a ledger that erasing a Recipient never touches). */
export const INVITES_PER_HOUR = 20;
/** Invitation emails one mailbox may get in 24 hours, from Recipient invitations and its own ledger (person Invitations count separately). */
export const INVITES_PER_ADDRESS_PER_DAY = 3;
/** Expired sign-in links and sessions are deleted once they are this old, in days. */
export const EXPIRED_KEPT_DAYS = 1;
