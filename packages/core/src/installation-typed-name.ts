// The typed-name check of the Installation's destructive actions (spec 0084 Security 7; GLOSSARY: Installation Admin):
// an action that asks the Installation Admin to type the name of what it ends (a Workspace, an account) goes through
// here. Ten refused names in an hour stop that Installation Admin's tries until the hour is over, so a name cannot be
// guessed. Each refusal is a line in the Installation's audit (who and what kind, never the name typed).
import { db } from "./db";
import { assertInstallationAdmin, recordInstallationEventStrict, type InstallationActor } from "./installation-admins";

/** Refused typed names one Installation Admin may have in an hour. */
export const TYPED_NAME_REFUSALS_PER_HOUR = 10;

/** The kind of audit line a refused name leaves. */
export const TYPED_NAME_REFUSED_KIND = "admin.name_refused";

/** True when the typed name matches (trimmed, case kept) and the Installation Admin is within the hour's cap. Throws when
 * the actor is no Installation Admin or the cap is used up; a wrong name is recorded and returns false. The name typed is
 * never stored. `what` is a fixed word for the audit line such as "workspace". */
export async function typedNameMatches(actor: InstallationActor, expected: string, typed: unknown, what: string): Promise<boolean> {
  await assertInstallationAdmin(actor);
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const ok = typeof typed === "string" && typed.length <= 300 && typed.trim() === expected.trim() && expected.trim() !== "";
  // A wrong name is recorded before the count is read, so parallel guesses each count themselves and cannot all pass the cap;
  // when the line cannot be written the answer is a refusal (closed, never open). A right name leaves no line.
  if (!ok) {
    try { await recordInstallationEventStrict(actor.personId, TYPED_NAME_REFUSED_KIND, what.replace(/[^a-z_ ]/gi, "").slice(0, 40)); } catch { throw new Error("That did not work. Try again."); }
  }
  const { count, error } = await db().from("installation_audit_events").select("id", { count: "exact", head: true }).eq("actor_id", String(actor.personId).slice(0, 64)).eq("kind", TYPED_NAME_REFUSED_KIND).gte("at", since);
  if (error) throw new Error("That did not work. Try again.");
  if ((count ?? 0) > TYPED_NAME_REFUSALS_PER_HOUR - (ok ? 1 : 0)) throw new Error(`Too many names refused. Try again in an hour.`);
  if (ok) return true;
  return false;
}
