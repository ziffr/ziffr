// The widget's "leave your email" form (spec 0099): POST /lead. It checks the body like a chat message and then goes through the same
// `captureLead` the model's tool uses, so there is one place that validates, rate-limits and writes. No mail is sent.
import type { DatabaseSync } from "node:sqlite";
import { filterMessage } from "./guard.ts";
import { captureLead, MAX_NOTE_CHARS, validEmail } from "./leads.ts";
import { ipRequestAllowed, sessionState } from "./limits.ts";

/** The error codes the widget can show in plain words. */
export type LeadError = "bad_body" | "invalid_email" | "note_too_long" | "bad_note" | "unknown_session" | "ip_rate" | "rate_limited";
/** The HTTP answer: `{ ok: true }` or `{ ok: false, error }`. */
export type LeadReply = { status: 200; body: { ok: true } } | { status: number; body: { ok: false; error: LeadError } };

const fail = (status: number, error: LeadError): LeadReply => ({ status, body: { ok: false, error } });

/** Handles one form post of a verified session. The note is untrusted text: same size and character rules as a chat message. */
export function handleLead(db: DatabaseSync, who: { session: string; ipGroup: string; ipHash: string }, body: unknown, nowMs = Date.now()): LeadReply {
  if (!ipRequestAllowed(db, who.ipGroup, nowMs)) return fail(429, "ip_rate");
  if (!sessionState(db, who.session)) return fail(401, "unknown_session");
  const b = body as { email?: unknown; note?: unknown } | null;
  if (!b || Array.isArray(b) || (b.note !== undefined && typeof b.note !== "string")) return fail(400, "bad_body");
  if (!validEmail(b.email)) return fail(400, "invalid_email");
  const note = b.note ?? "";
  if (note.trim() !== "") {
    if (note.length > MAX_NOTE_CHARS) return fail(400, "note_too_long");
    // A form note may be short ("call me"), so only the character rules of the chat filter apply, plus the size; a note of
    // nothing but symbols or pasted blobs is refused the same way a chat message is.
    if (filterMessage(note) !== null) return fail(400, "bad_note");
  }
  const r = captureLead(db, { ...who, nowMs }, { email: b.email, note });
  return r.ok ? { status: 200, body: { ok: true } } : fail(r.reason === "rate_limited" ? 429 : 400, r.reason);
}
