// The limits of an Admin session (spec 0084 ticket B2b, Security 4; GLOSSARY: Admin Address, Installation Admin). Pure: no
// database, no framework. The database function `admin_session_check` applies the same numbers; this file names them for the
// web app, the tests and the guide, and decides what the answer means.

/** Hours an Admin session lasts at most, from its sign-in. */
export const ADMIN_SESSION_MAX_HOURS = 8;
/** Minutes without a request after which an Admin session asks for sign-in again. */
export const ADMIN_SESSION_IDLE_MINUTES = 30;

/** Where a request reached: the Admin Address or the app's own address. */
export type SessionSide = "admin" | "app";

/** What the database answers about a session on one side. */
export type SessionVerdict = "ok" | "unknown" | "expired" | "ended" | "other_side";

/** Whether an answer lets the request count as signed in: only "ok". Anything else, and anything unreadable, does not (fail closed). */
export function sessionVerdictAllows(verdict: unknown): boolean {
  return verdict === "ok";
}

/** The claim `session_id` of an access token as a session id, or null when it is not one. A token without it is no Admin session. */
export function sessionIdOf(claim: unknown): string | null {
  return typeof claim === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claim) ? claim.toLowerCase() : null;
}
