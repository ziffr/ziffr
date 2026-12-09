// Lead capture (spec 0099 ticket 5): validates an email address, rate-limits, and writes one row. It sends no mail: a person
// follows up. Everything the model passes in is untrusted text, so it is checked and bounded here, not in the prompt.
import type { DatabaseSync } from "node:sqlite";
import { hit } from "./limits.ts";

/** The most characters of a lead's note. */
export const MAX_NOTE_CHARS = 500;
/** Leads one address group may leave per day, and per session. */
export const LEAD_LIMITS = { perIpPerDay: 3, perSession: 1 } as const;

/** True for a plain single address: no spaces, quotes, angle brackets or commas, one @, a dotted domain, at most 254 chars. */
export function validEmail(email: unknown): email is string {
  if (typeof email !== "string" || email.length > 254) return false;
  return /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(email);
}

/** The answer to the model after a capture attempt (it may say this to the visitor). */
export type LeadResult = { ok: true } | { ok: false; reason: "invalid_email" | "rate_limited" };

/** Stores one lead, or says why not. Writes rows only; there is no mail, webhook or other side effect. */
export function captureLead(
  db: DatabaseSync, ctx: { session: string; ipGroup: string; ipHash: string; nowMs: number }, input: { email: unknown; note: unknown },
): LeadResult {
  if (!validEmail(input.email)) return { ok: false, reason: "invalid_email" };
  const note = typeof input.note === "string" ? input.note.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_NOTE_CHARS) : "";
  if (!hit(db, `lead-session:${ctx.session}`, LEAD_LIMITS.perSession, 1800, ctx.nowMs) || !hit(db, `lead-ip:${ctx.ipGroup}`, LEAD_LIMITS.perIpPerDay, 86_400, ctx.nowMs)) {
    return { ok: false, reason: "rate_limited" };
  }
  db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note) VALUES (?,?,?,?,?)").run(ctx.nowMs, ctx.session, ctx.ipHash, input.email.toLowerCase(), note);
  return { ok: true };
}
