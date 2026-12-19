// Recovery codes and the reset of a lost Second Factor (spec 0084 ticket B4; GLOSSARY: Second Factor, Installation Admin).
// An Installation Admin is shown 10 one-time codes once, at enrolment; Ziffr keeps only slow salted hashes of them. A valid
// code ends the old authenticator app so the person can set up a new one and get new codes. Another Installation Admin may
// reset a person's factor with a fresh code of their own. Every step is a line of the Installation's audit (ids and the
// connecting address, never a code). Functions take the acting person first and refuse anyone who may not use the page.
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { RECOVERY_CODE_COUNT, hashRecoveryCode, newRecoveryCode, recoveryCodeMatches, recoveryCodeShape } from "./admin-recovery-code-rules";
import { adminMfaSetting, codeIsFresh } from "./admin-second-factor-rules";
import { beginSecondFactorAttempt, mayUsePage } from "./admin-second-factor";
import { assertFreshInstallationAdmin, isInstallationAdmin, recordInstallationEvent, recordInstallationEventStrict, type InstallationActor } from "./installation-admins";
import { ziffrEmailHtml } from "./branded-email";
import { mailOn, sendMail, type MailTransport } from "./mail";

const WORDS_FRESH = "Give a new code from your authenticator app first, then ask for new recovery codes.";

/** Makes 10 new recovery codes for the person asking and returns them, the only time they are ever readable. The person's
 * earlier codes stop working in the same step. Needs a session that gave a code from the authenticator app a moment ago. */
export async function makeRecoveryCodes(actor: InstallationActor): Promise<string[]> {
  if (!(await mayUsePage(actor))) throw new Forbidden("Not found.");
  if (actor.assurance?.level !== "aal2" || !actor.assurance.hasFactor) throw new Refused("Set up your authenticator app first.");
  if (!codeIsFresh(actor.assurance, adminMfaSetting())) throw new Refused(WORDS_FRESH);
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
  const { error } = await db().rpc("replace_second_factor_recovery_codes", { p_person: actor.personId, p_hashes: codes.map((c) => hashRecoveryCode(c.replace(/-/g, ""))) });
  if (error) throw new Error("The codes could not be made. Try again.");
  await recordInstallationEvent(actor.personId, "second_factor.recovery_codes_made", null);
  return codes;
}

/** How many recovery codes of the person are still unused, for the page; their own count only. */
export async function recoveryCodesLeft(actor: InstallationActor): Promise<number> {
  if (!(await mayUsePage(actor))) throw new Forbidden("Not found.");
  const { count, error } = await db().from("second_factor_recovery_codes").select("id", { count: "exact", head: true }).eq("person_id", actor.personId).is("used_at", null);
  if (error) throw new Error("That did not work. Try again.");
  return count ?? 0;
}

/** A failed end of the factors, saying whether anything was already changed (an app deleted, sessions ended). */
class EndFactorsFailed extends Error {
  constructor(readonly changed: boolean) {
    super("That did not work. Try again.");
  }
}

/** Removes every authenticator app of the person at the authentication service and every recovery code of theirs. Acts for
 * no person: callers check who may ask. Without a sign-in account there is nothing to end. */
async function endFactorsOf(personId: string): Promise<void> {
  let changed = false;
  const { data: p } = await db().from("profiles").select("auth_user_id").eq("id", personId).maybeSingle();
  const userId = (p?.auth_user_id as string | null) ?? null;
  if (userId) {
    const { data, error } = await db().auth.admin.mfa.listFactors({ userId });
    if (error) throw new EndFactorsFailed(false);
    for (const f of data?.factors ?? []) {
      const gone = await db().auth.admin.mfa.deleteFactor({ id: f.id, userId });
      if (gone.error) throw new EndFactorsFailed(changed);
      changed = true;
    }
    // Every session of the account ends too (both addresses, with an audit line), so a session someone else holds does not
    // outlive the factor; the person signs in again. A failure here fails the whole step: the caller must not report success.
    const out = await db().rpc("admin_sign_out_everywhere", { p_user: userId });
    if (out.error) throw new EndFactorsFailed(changed);
    changed = true;
  }
  const { error } = await db().from("second_factor_recovery_codes").delete().eq("person_id", personId);
  if (error) throw new EndFactorsFailed(changed);
}

/** Uses a recovery code at the code page: it counts as an attempt like any code (5 wrong in 10 minutes lock, 20 an hour per
 * address; each is an audit line before the code is looked at). A valid unused code is spent, ends the old authenticator
 * app and all other codes; the person then sets up a new app and gets new codes. Answers what to tell the person. */
export async function useRecoveryCode(actor: InstallationActor, address: string | null, typed: string): Promise<"ok" | "wrong" | "locked" | "address" | "sign-in"> {
  if (!(await mayUsePage(actor))) throw new Forbidden("Not found.");
  const plain = recoveryCodeShape(typed);
  if (!plain) return "wrong";
  const may = await beginSecondFactorAttempt(actor, address);
  if (may !== "ok") return may;
  const { data, error } = await db().from("second_factor_recovery_codes").select("id, code_hash").eq("person_id", actor.personId).is("used_at", null);
  if (error) throw new Error("That did not work. Try again.");
  // Every stored code is checked, so the time taken does not say which one matched.
  let hit: number | null = null;
  for (const row of (data ?? []) as { id: number; code_hash: string }[]) if (recoveryCodeMatches(plain, row.code_hash) && hit === null) hit = row.id;
  if (hit === null) return "wrong";
  // Spent in one step, so two parallel tries with the same code cannot both pass.
  const { data: spent, error: failed } = await db().from("second_factor_recovery_codes").update({ used_at: new Date().toISOString() }).eq("id", hit).is("used_at", null).select("id");
  if (failed) throw new Error("That did not work. Try again.");
  if (!spent?.length) return "wrong";
  try {
    await endFactorsOf(actor.personId);
  } catch (e) {
    if (e instanceof EndFactorsFailed && !e.changed) {
      // Nothing was changed, so the person has not recovered and nothing was lost: give the code back.
      await db().from("second_factor_recovery_codes").update({ used_at: null }).eq("id", hit);
      throw new Error("That did not work. Try again.");
    }
    // Something was already changed (an app deleted, sessions ended): the code stays spent, or a half-done step could be redone
    // with the same code. The audit line is best effort; the person signs in again and starts over.
    await recordInstallationEvent(actor.personId, "second_factor.recovery_failed", actor.personId, address);
    throw new Error("The recovery did not finish: some of it may be done. Sign in again.");
  }
  // Ends the count of wrong codes, as a verified code does. Best effort: the sign-out has happened, so a failed audit write
  // must not report failure for a recovery that worked (the failure is logged).
  await recordInstallationEvent(actor.personId, "second_factor.verified", "recovery_code", address);
  await recordInstallationEvent(actor.personId, "second_factor.recovered", actor.personId, address);
  return "ok";
}

/** Resets another Installation Admin's second factor, which they lost with no recovery code: needs the acting admin's own
 * fresh code. Writes one audit line holding both ids and emails the person. `transport` is for tests. */
export async function resetSecondFactorOf(actor: InstallationActor, personId: string, transport?: MailTransport): Promise<void> {
  await assertFreshInstallationAdmin(actor);
  const target = String(personId ?? "").slice(0, 64);
  if (!target || target === actor.personId) throw new Refused("Use your recovery code to reset your own second factor.");
  // Only people who run this Installation have one to reset here.
  if (!(await isInstallationAdmin({ personId: target }))) throw new Refused("They are not an Installation Admin.");
  const { data: person } = await db().from("profiles").select("name, email").eq("id", target).maybeSingle();
  const { data: me } = await db().from("profiles").select("name").eq("id", actor.personId).maybeSingle();
  // Both ids, no names or addresses: the line says who did it to whom. Written first and strictly: no audit line, no reset.
  await recordInstallationEventStrict(actor.personId, "second_factor.reset", target);
  try {
    await endFactorsOf(target);
  } catch {
    // The line above says a reset was asked for; this one says it did not finish, so the audit does not claim more than happened.
    await recordInstallationEvent(actor.personId, "second_factor.reset_failed", target);
    throw new Error("The reset did not finish: some of it may be done. Run it again.");
  }
  await mailReset((person?.email as string | null) ?? null, String(me?.name ?? "An Installation Admin"), transport);
}

/** Tells the person their second factor was reset and what happens at their next sign-in. Never throws: the reset has happened. */
async function mailReset(to: string | null, by: string, transport?: MailTransport): Promise<void> {
  try {
    if (!to || !(await mailOn())) return;
    const paragraphs = [
      `${by}, an Installation Admin of this Ziffr, reset your second factor. Your authenticator app and your recovery codes no longer work.`,
      "The next time you open the Installation pages you set up a new authenticator app and get new recovery codes.",
      "If you did not expect this, tell whoever runs this Ziffr.",
    ];
    const text = paragraphs.join("\n\n");
    // Goes even to an address under a Mail Block: the person has to learn what happened to their sign-in.
    await sendMail({ to, subject: "Your Ziffr second factor was reset", text, html: ziffrEmailHtml({ text, preheader: paragraphs[0].slice(0, 120), sentBy: "Sent by Ziffr because of your account." }), evenIfBlocked: true }, null, transport);
  } catch {
    console.error("Installation: the second factor reset email did not go");
  }
}
