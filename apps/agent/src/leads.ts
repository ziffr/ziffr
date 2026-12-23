// Lead storage (spec 0099 ticket 5 and "Purposes and consent"): rate-limits and writes one row. The address was already checked
// (email-check.ts) and, for "stay_in_touch", the consent already matched the server's sentence (lead-route.ts). It sends no mail: a
// person writes one-to-one. Everything the visitor typed is untrusted text, so it is bounded here, not in the prompt.
import type { DatabaseSync } from "node:sqlite";
import { isValidEmailFormat } from "./email-check.ts";
import type { Consent } from "./consent.ts";
import { hit } from "./limits.ts";

/** The most characters of a lead's note. */
export const MAX_NOTE_CHARS = 500;
/** Leads one address group may leave per day, and per session and purpose. */
const LEAD_LIMITS = { perIpPerDay: 3, perSession: 1 } as const;

/** Contacts one address group may leave per day through the pricing page's contact form, counted apart from chat leads. */
const CONTACTS_PER_IP_PER_DAY = 3;

/** The plan a visitor asks about; empty when they are not sure. */
export type ContactPlan = "" | "Team" | "Business";

/** One message of the contact form. Every text arrives already checked and cut to one line (contact-route.ts). */
export interface ContactInput { email: string; name: string; company: string; people: string; plan: ContactPlan; message: string; emailKind: "business" | "free_mail"; mxChecked: 0 | 1 }

/** Stores one contact-form message as a lead with purpose "business", or says the address group is over its daily limit. */
export function storeContact(db: DatabaseSync, ctx: { ipHash: string; nowMs: number }, c: ContactInput): LeadResult {
  if (!hit(db, `contact-ip:${ctx.ipHash}`, CONTACTS_PER_IP_PER_DAY, 86_400, ctx.nowMs)) return { ok: false, reason: "rate_limited" };
  db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note, purpose, email_kind, mx_checked, name, company, people, plan) VALUES (?,?,?,?,?,'business',?,?,?,?,?,?)")
    .run(ctx.nowMs, "contact-form", ctx.ipHash, c.email.toLowerCase(), c.message, c.emailKind, c.mxChecked, c.name, c.company, c.people, c.plan);
  return { ok: true };
}

/** True for a plain single address (a "+" is fine); the same format check the email rules start with. */
export const validEmail = isValidEmailFormat;

/** Why a lead was left: asking a person to follow up, or agreeing to hear from Ziffr now and then. */
export type LeadPurpose = "followup" | "stay_in_touch" | "business";

/** What to store for one lead; `consent` and `language` only for "stay_in_touch". */
export interface LeadInput {
  email: string; note: string; purpose: LeadPurpose; emailKind: "business" | "free_mail"; mxChecked: 0 | 1;
  consent?: Consent; language?: string | null;
}

/** The answer after a store attempt. */
export type LeadResult = { ok: true } | { ok: false; reason: "rate_limited" };

/** Stores one lead, or says it is over a limit. Writes rows only; there is no mail, webhook or other side effect. */
export function storeLead(db: DatabaseSync, ctx: { session: string; ipGroup: string; ipHash: string; nowMs: number }, input: LeadInput): LeadResult {
  const note = input.purpose === "followup" ? input.note.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_NOTE_CHARS) : "";
  if (!hit(db, `lead-session:${input.purpose}:${ctx.session}`, LEAD_LIMITS.perSession, 1800, ctx.nowMs) || !hit(db, `lead-ip:${ctx.ipGroup}`, LEAD_LIMITS.perIpPerDay, 86_400, ctx.nowMs)) {
    return { ok: false, reason: "rate_limited" };
  }
  const stay = input.purpose === "stay_in_touch" && input.consent;
  db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note, purpose, email_kind, mx_checked, consent_id, consent_text, consent_ts, language) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(ctx.nowMs, ctx.session, ctx.ipHash, input.email.toLowerCase(), note, input.purpose, input.emailKind, input.mxChecked,
      stay ? input.consent!.id : null, stay ? input.consent!.text : null, stay ? ctx.nowMs : null, input.language ?? null);
  return { ok: true };
}
