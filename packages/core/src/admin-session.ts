// Admin sessions, the part that needs the database (spec 0084 ticket B2b, Security 4; GLOSSARY: Admin Address, Installation
// Admin): which sessions were made at the Admin Address, their 8-hour and 30-minute-idle limits, and "Sign out everywhere".
// The session id comes from the verified access token (its signed claim), never from anything a browser sends on its own.
// A session counts at the Admin Address only if it was registered there, and at the app's address only if it was not, so a token
// copied from one address does not work at the other. Every failure to ask counts as not allowed.
import { Forbidden } from "./actor";
import { db } from "./db";
import { isInstallationAdmin, type InstallationActor } from "./installation-admins";
import { ADMIN_SESSION_IDLE_MINUTES, ADMIN_SESSION_MAX_HOURS, sessionIdOf, sessionVerdictAllows, type SessionSide, type SessionVerdict } from "./admin-session-rules";

/** Registers a session made by signing in at the Admin Address. Call it only with the session of a sign-in just completed
 * there; returns false when it could not be registered, in which case the person must not be let in. */
export async function beginAdminSession(sessionClaim: unknown, authUserId: string): Promise<boolean> {
  const session = sessionIdOf(sessionClaim);
  if (!session || !sessionIdOf(authUserId)) return false;
  const { error } = await db().rpc("admin_session_begin", { p_session: session, p_user: authUserId });
  return !error;
}

/** Whether the session may be used on this side now; on the Admin Address it also counts as activity and ends the session when it
 * is over its limits (one audit line). false for anything but a clear yes. */
export async function adminSessionAllows(sessionClaim: unknown, authUserId: string, side: SessionSide): Promise<boolean> {
  const session = sessionIdOf(sessionClaim);
  if (!session || !sessionIdOf(authUserId)) return false;
  const { data, error } = await db().rpc("admin_session_check", {
    p_session: session, p_user: authUserId, p_side: side, p_idle_min: ADMIN_SESSION_IDLE_MINUTES, p_max_hours: ADMIN_SESSION_MAX_HOURS,
  });
  return !error && sessionVerdictAllows(data as SessionVerdict | null);
}

/** Ends this one session at the Admin Address, with a line in the audit. Best effort: a failure leaves the session to its limits. */
export async function endAdminSession(sessionClaim: unknown, authUserId: string): Promise<void> {
  const session = sessionIdOf(sessionClaim);
  if (!session || !sessionIdOf(authUserId)) return;
  await db().rpc("admin_session_end", { p_session: session, p_user: authUserId });
}

/** Ends every session of the acting Installation Admin on both addresses ("Sign out everywhere"), with a line in the audit.
 * The account is the actor's own, read from their person, never passed in. */
export async function signOutEverywhere(actor: InstallationActor): Promise<void> {
  // Only a signed-in Installation Admin, not the second-factor step: it ends the actor's OWN sessions and nothing else, and
  // someone who cannot pass the second factor (a stolen session) must still be able to do it.
  if (!(await isInstallationAdmin(actor))) throw new Forbidden("Only Installation Admins may do this.");
  const { data } = await db().from("profiles").select("auth_user_id").eq("id", actor.personId).maybeSingle();
  const account = (data?.auth_user_id as string | null | undefined) ?? null;
  if (!account || !sessionIdOf(account)) throw new Forbidden("Not found.");
  const { error } = await db().rpc("admin_sign_out_everywhere", { p_user: account });
  if (error) throw new Error("That did not work. Try again.");
}
