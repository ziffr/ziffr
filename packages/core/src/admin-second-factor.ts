// The Second Factor of Installation Admins, the part that needs the database (spec 0084 ticket B3; GLOSSARY: Second Factor,
// Installation Admin): counting code attempts, the lock after too many, and the audit lines. The code itself is checked by
// the authentication service (an authenticator app, TOTP); this file decides only whether an attempt may be made, and
// remembers that one was. Every function takes the acting person first and refuses anyone who may not use the page.
//
// Time of the last verified code (for the fresh check of ticket B5): the authentication service writes it into the session's
// token (`amr`, signed), so the web app reads it from there into `Assurance.lastVerifiedAt`; nothing of it lives in a
// browser or in a table of ours. The audit's own `second_factor.verified` line is the record.
import { Forbidden } from "./actor";
import { db } from "./db";
import { installationClaimed, isInstallationAdmin, recordInstallationEventStrict, type InstallationActor } from "./installation-admins";
import { auditAddress } from "./installation-address";
import {
  AUDIT_ADDRESS_KEEP_DAYS, SECOND_FACTOR_LOCK_MINUTES, SECOND_FACTOR_TRIES, SECOND_FACTOR_TRIES_PER_ADDRESS_HOUR, SECOND_FACTOR_WINDOW_MINUTES,
  FRESH_SIGN_IN_MINUTES, adminMfaSetting, enrolmentNeedsSignIn, secondFactorState, type AdminMfaSetting,
} from "./admin-second-factor-rules";

/** What the Second Factor page shows: the setting, what the session needs, whether setting up waits for a new
 * sign-in, and until when the person is locked. */
export type SecondFactorStatus = { setting: AdminMfaSetting; state: "ok" | "enrol" | "code"; lockedUntil: string | null; lastVerifiedAt: string | null; needsSignIn: boolean };

/** Who may use the Second Factor page: an Installation Admin, or, on an Installation nobody has claimed yet, any signed-in
 * person (they must enrol before they can claim it). Everyone else gets nothing, as for any Installation page. */
async function mayUsePage(actor: InstallationActor): Promise<boolean> {
  if (!actor?.personId) return false;
  return (await isInstallationAdmin(actor)) || !(await installationClaimed());
}

/** Until when the person's Installation pages are locked, or null. Does not itself check who asks: use it on one's own id. */
export async function secondFactorLockedUntil(personId: string): Promise<string | null> {
  const { data, error } = await db().rpc("second_factor_locked_until", {
    p_person: String(personId).slice(0, 64), p_per_person: SECOND_FACTOR_TRIES, p_window_min: SECOND_FACTOR_WINDOW_MINUTES, p_lock_min: SECOND_FACTOR_LOCK_MINUTES,
  });
  if (error) throw new Error("That did not work. Try again.");
  return data && new Date(data as string).getTime() > Date.now() ? (data as string) : null;
}

/** The state of the Second Factor for the one asking, for the page that enrols or asks for a code. */
export async function secondFactorStatus(actor: InstallationActor): Promise<SecondFactorStatus> {
  if (!(await mayUsePage(actor))) throw new Forbidden("Not found.");
  const setting = adminMfaSetting();
  return { setting, state: secondFactorState(actor.assurance, setting), lockedUntil: await secondFactorLockedUntil(actor.personId), lastVerifiedAt: actor.assurance?.lastVerifiedAt ?? null, needsSignIn: enrolmentNeedsSignIn(actor.assurance) };
}

/** Allows the set-up of the account's first second factor, after the sign-in's age is checked: the authentication service's
 * hook verifies a new factor only for a set-up noted here, for `FRESH_SIGN_IN_MINUTES`. False when it may not be set up:
 * the sign-in is not fresh, the account has a factor, or the factor is not this person's own unverified one.
 * `factorId` is the one the service answered at enrolment. */
export async function allowSecondFactorSetup(actor: InstallationActor, factorId: string): Promise<boolean> {
  if (!(await mayUsePage(actor))) throw new Forbidden("Not found.");
  if (actor.assurance?.hasFactor || enrolmentNeedsSignIn(actor.assurance) || !/^[0-9a-f-]{36}$/i.test(factorId)) return false;
  const { data, error } = await db().rpc("allow_second_factor_setup", { p_person: String(actor.personId).slice(0, 64), p_factor: factorId, p_minutes: FRESH_SIGN_IN_MINUTES });
  if (error) throw new Error("That did not work. Try again.");
  return data === true;
}

/** Lets one attempt with a code (a confirmation at enrolment, or a code at sign-in) begin: the attempt is written to the audit
 * before the code is checked, so parallel guesses each count. Returns what to tell the person when it may not, or "ok".
 * The first code of an account with no second factor yet (its set-up) needs a fresh sign-in ("sign-in").
 * `address` is the connecting address (installation-address.ts); without one only the per-person limit applies. */
export async function beginSecondFactorAttempt(actor: InstallationActor, address: string | null): Promise<"ok" | "locked" | "address" | "sign-in"> {
  if (!(await mayUsePage(actor))) throw new Forbidden("Not found.");
  if (enrolmentNeedsSignIn(actor.assurance)) return "sign-in";
  const { data, error } = await db().rpc("second_factor_attempt", {
    p_person: String(actor.personId).slice(0, 64), p_address: auditAddress(address),
    p_per_person: SECOND_FACTOR_TRIES, p_window_min: SECOND_FACTOR_WINDOW_MINUTES, p_lock_min: SECOND_FACTOR_LOCK_MINUTES, p_per_address: SECOND_FACTOR_TRIES_PER_ADDRESS_HOUR,
  });
  // A database that does not answer lets no attempt through.
  if (error || (data !== "ok" && data !== "locked" && data !== "address")) throw new Error("That did not work. Try again.");
  return data;
}

/** Records that the person's code was verified: it ends the count of wrong codes, and is a line of the audit (ids and the
 * connecting address only). Call it only after the authentication service accepted the code. */
export async function recordSecondFactorVerified(actor: InstallationActor, address: string | null, enrolled: boolean): Promise<void> {
  if (!(await mayUsePage(actor))) throw new Forbidden("Not found.");
  await recordInstallationEventStrict(actor.personId, "second_factor.verified", enrolled ? "enrolled" : "signed_in", address);
}

/** Clears the network address of audit lines older than the keep time (90 days), so the addresses of refused attempts, which
 * can be anyone's, do not stay. Returns how many lines lost it. For the daily job; it acts for no person. */
export async function clearOldAuditAddresses(): Promise<number> {
  const { data, error } = await db().rpc("installation_audit_clear_addresses", { p_days: AUDIT_ADDRESS_KEEP_DAYS });
  if (error) throw new Error("The old addresses of the audit could not be cleared.");
  return Number(data ?? 0);
}
