// The rules of the Second Factor of Installation Admins (spec 0084 ticket B3; GLOSSARY: Second Factor, Installation Admin).
// Pure: no database, no framework. The web app reads the session's assurance from the authentication service and hands
// it to the core inside the actor; the core asks here whether it is enough, so the rule is one.
import { ADMIN_SESSION_MAX_HOURS } from "./admin-session-rules";
import { hostedByCloud } from "./installation-days";

/** `required`: every Installation page and action needs a session that verified a code. `off`: they do not. */
export type AdminMfaSetting = "required" | "off";

/** What the session proved, as the authentication service says it (never as a browser says it): the assurance level of the
 * session, whether the account has a verified factor, when a code was last verified (null when none was in this session) and
 * when the session was signed in (missing or null counts as not recent). */
export type Assurance = { level: "aal1" | "aal2"; hasFactor: boolean; lastVerifiedAt: string | null; signedInAt?: string | null };

/** Minutes a sign-in counts as fresh for setting up the first second factor. */
export const FRESH_SIGN_IN_MINUTES = 15;

// The authentication service's names for the ways a session is signed in. A code of an authenticator app and a token
// refresh are not among them, so neither makes an old session look new.
const SIGN_IN_METHODS = new Set(["otp", "magiclink", "email/signup", "invite", "recovery", "oauth", "sso/saml", "password"]);

/** When the session was signed in, from the `amr` claim of its verified token; null when it does not say. */
export function signedInAtOf(amr: unknown): string | null {
  const times = (Array.isArray(amr) ? amr : [])
    .filter((a): a is { method: string; timestamp: number } => !!a && SIGN_IN_METHODS.has(a.method) && Number.isFinite(a.timestamp))
    .map((a) => a.timestamp);
  return times.length ? new Date(Math.max(...times) * 1000).toISOString() : null;
}

/** Whether the session was signed in within `FRESH_SIGN_IN_MINUTES`. A missing, unreadable or future time is not fresh. */
export function signInIsFresh(assurance: Assurance | null | undefined, now: number = Date.now()): boolean {
  const at = Date.parse(assurance?.signedInAt ?? "");
  return Number.isFinite(at) && at <= now + 60_000 && now - at <= FRESH_SIGN_IN_MINUTES * 60_000;
}

/** Whether setting up a first second factor has to wait for a new sign-in: the account has none, and the sign-in is not fresh. */
export function enrolmentNeedsSignIn(assurance: Assurance | null | undefined, now: number = Date.now()): boolean {
  return !assurance?.hasFactor && !signInIsFresh(assurance, now);
}

/** Wrong codes one Installation Admin may enter in `SECOND_FACTOR_WINDOW_MINUTES` before their pages are locked. */
export const SECOND_FACTOR_TRIES = 5;
/** The window those tries are counted in. */
export const SECOND_FACTOR_WINDOW_MINUTES = 10;
/** How long the Installation pages stay locked for that person afterwards. */
export const SECOND_FACTOR_LOCK_MINUTES = 15;
/** Codes one network address may try in an hour, over every person. */
export const SECOND_FACTOR_TRIES_PER_ADDRESS_HOUR = 20;
/** Days the audit keeps the network address of a line. Refused attempts can carry anyone's address, so it does not stay. */
export const AUDIT_ADDRESS_KEEP_DAYS = 90;

/** The setting: on hosted Ziffr (a ZIFFR_CLOUD_KEY) always `required`, whatever ZIFFR_ADMIN_MFA says, so it cannot be turned
 * off there; elsewhere `off` until the operator sets `required`, so an upgrade never locks anyone out. */
export function adminMfaSetting(env: Record<string, string | undefined> = process.env): AdminMfaSetting {
  if (hostedByCloud(env)) return "required";
  return env.ZIFFR_ADMIN_MFA?.trim().toLowerCase() === "required" ? "required" : "off";
}

/** What an Installation page must do with a session: `ok` (open), `enrol` (no factor yet: only the enrolment page) or `code`
 * (a factor, but no verified code in this session: only the page that asks for it). Anything not proven counts as not proven. */
export function secondFactorState(assurance: Assurance | null | undefined, setting: AdminMfaSetting): "ok" | "enrol" | "code" {
  if (setting === "off" || assurance?.level === "aal2") return "ok";
  return assurance?.hasFactor ? "code" : "enrol";
}

/** Whether a code was verified in this session, which counts for a destructive action for the whole session, but never older than
 * the session maximum of 8 hours (spec 0084 decision 16, changed 2026-12-15: it was the last 10 minutes). Where the Second Factor is `off` there is nothing to be fresh; where it is
 * required, a missing, unreadable or future time is not fresh (closed, never open). */
export function codeIsFresh(assurance: Assurance | null | undefined, setting: AdminMfaSetting, now: number = Date.now()): boolean {
  if (setting === "off") return true;
  if (assurance?.level !== "aal2" || !assurance.lastVerifiedAt) return false;
  const at = Date.parse(assurance.lastVerifiedAt);
  // A little slack for clocks that differ by seconds; a time far ahead is not trusted.
  // An absolute cap of its own, so the rule does not depend on the Admin Address session limits being active (self-hosters).
  return Number.isFinite(at) && at <= now + 60_000 && now - at <= ADMIN_SESSION_MAX_HOURS * 3_600_000;
}

/** A code as people type it: six digits, spaces allowed between them; null for anything else. */
export function codeShape(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 20) return null;
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}
