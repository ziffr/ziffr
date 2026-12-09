// The widget's lead form (spec 0099): POST /lead, two purposes. "followup" asks a person to write back; "stay_in_touch" is the friendly
// offer to hear from Ziffr now and then and needs the visitor's consent to the server's current sentence. Both go through the same
// layers (per-IP rate, session, body shape, email checks with DNS) and the same `storeLead`. No mail is sent. Without consent nothing
// is stored for "stay_in_touch". The visitor is never told which address rule fired.
import type { DatabaseSync } from "node:sqlite";
import { currentConsent, type Consent } from "./consent.ts";
import { checkEmail, type MxResolver } from "./email-check.ts";
import { filterMessage, stripInvisible } from "./guard.ts";
import { MAX_NOTE_CHARS, storeLead, type LeadPurpose } from "./leads.ts";
import { ipRequestAllowed, sessionState } from "./limits.ts";

/** The error codes the widget can show in plain words. */
export type LeadError = "bad_body" | "invalid_email" | "note_too_long" | "bad_note" | "unknown_session" | "ip_rate" | "rate_limited" | "consent_required" | "consent_outdated";
/** The HTTP answer: `{ ok: true }` or `{ ok: false, error }`; `consent_outdated` also carries the current consent so the form can refresh. */
export type LeadReply = { status: 200; body: { ok: true } } | { status: number; body: { ok: false; error: LeadError; consent?: Consent } };

const fail = (status: number, error: LeadError): LeadReply => ({ status, body: { ok: false, error } });

/** Things tests replace: the DNS resolver, the consent sentence and the disposable list. */
export interface LeadDeps { resolver?: MxResolver; consent?: Consent; disposable?: ReadonlySet<string> }

/** Handles one form post of a verified session. The note and language are untrusted text: size and character rules apply. */
export async function handleLead(db: DatabaseSync, who: { session: string; ipGroup: string; ipHash: string }, body: unknown, nowMs = Date.now(), deps: LeadDeps = {}): Promise<LeadReply> {
  if (!ipRequestAllowed(db, who.ipGroup, nowMs)) return fail(429, "ip_rate");
  if (!sessionState(db, who.session)) return fail(401, "unknown_session");
  const b = body as { email?: unknown; note?: unknown; purpose?: unknown; consent?: unknown; consentTextId?: unknown; language?: unknown } | null;
  if (!b || Array.isArray(b) || (b.note !== undefined && typeof b.note !== "string")) return fail(400, "bad_body");
  if (b.purpose !== undefined && b.purpose !== "followup" && b.purpose !== "stay_in_touch") return fail(400, "bad_body");
  const purpose: LeadPurpose = b.purpose ?? "followup";
  // Consent first, before any address work: without it nothing is looked up or stored.
  const consent = deps.consent ?? currentConsent();
  if (purpose === "stay_in_touch") {
    // Only a visitor the server itself offered "stay in touch" to in THIS session may use it: a forged request gets the generic error.
    const offered = db.prepare("SELECT stay_offered FROM sessions WHERE id = ?").get(who.session) as { stay_offered: number } | undefined;
    if (!offered?.stay_offered) return fail(400, "bad_body");
    if (b.consent !== true) return fail(400, "consent_required");
    if (b.consentTextId !== consent.id) return { status: 409, body: { ok: false, error: "consent_outdated", consent } };
  }
  const email = typeof b.email === "string" ? b.email.trim() : b.email;
  const checked = await checkEmail(email, { resolver: deps.resolver, disposable: deps.disposable });
  if (!checked.ok) {
    // The reason stays in our log (rule and domain only, never the address); the visitor always gets the same invalid_email.
    if (checked.rule === "dns" || checked.rule === "internal_name") console.log(`lead refused: rule=${checked.rule} domain=${String(email).slice(String(email).lastIndexOf("@") + 1).toLowerCase().slice(0, 100)}`);
    return fail(400, checked.error);
  }
  const note = purpose === "followup" ? stripInvisible(b.note ?? "") : "";
  if (note.trim() !== "") {
    if (note.length > MAX_NOTE_CHARS) return fail(400, "note_too_long");
    // A form note may be short ("call me"), so only the character rules of the chat filter apply, plus the size.
    if (filterMessage(note) !== null) return fail(400, "bad_note");
  }
  const language = typeof b.language === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(b.language) ? b.language : null;
  const r = storeLead(db, { ...who, nowMs }, { email: email as string, note, purpose, emailKind: checked.kind, mxChecked: checked.mxChecked, consent: purpose === "stay_in_touch" ? consent : undefined, language });
  return r.ok ? { status: 200, body: { ok: true } } : fail(429, "rate_limited");
}
