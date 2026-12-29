// The limits of an Admin session (spec 0084 ticket B2b, Security 4; GLOSSARY: Admin Address, Installation Admin). Pure: no
// database, no framework. The database function `admin_session_check` applies the same numbers; this file names them for the
// web app, the tests and the guide, and decides what the answer means.

/** Hours an Admin session lasts at most, from its sign-in. */
export const ADMIN_SESSION_MAX_HOURS = 8;
/** Minutes without a request after which an Admin session asks for sign-in again. */
export const ADMIN_SESSION_IDLE_MINUTES = 60;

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

/** What the signed-in session proved, as the authentication service says it (never as a browser says it): when it was signed
 * in. Missing or null counts as not recent. */
export type SignInProof = { signedInAt?: string | null };

// The authentication service's names for the ways a session is signed in. A token refresh is not among them, so it does not
// make an old session look new.
const SIGN_IN_METHODS = new Set(["otp", "magiclink", "email/signup", "invite", "recovery", "oauth", "sso/saml", "password"]);

/** When the session was signed in, from the `amr` claim of its verified token; null when it does not say. */
export function signedInAtOf(amr: unknown): string | null {
  const times = (Array.isArray(amr) ? amr : [])
    .filter((a): a is { method: string; timestamp: number } => !!a && SIGN_IN_METHODS.has(a.method) && Number.isFinite(a.timestamp))
    .map((a) => a.timestamp);
  return times.length ? new Date(Math.max(...times) * 1000).toISOString() : null;
}

/** Whether the session was signed in within the Admin session maximum (8 hours): what a destructive action of an Installation
 * Admin asks for, on any address. A missing, unreadable or future time is not recent (closed, never open). */
export function signInIsRecent(proof: SignInProof | null | undefined, now: number = Date.now()): boolean {
  const at = Date.parse(proof?.signedInAt ?? "");
  // A little slack for clocks that differ by seconds; a time far ahead is not trusted.
  return Number.isFinite(at) && at <= now + 60_000 && now - at <= ADMIN_SESSION_MAX_HOURS * 3_600_000;
}
