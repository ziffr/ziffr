// Installation Overview, "Needs you" (spec 0084 ticket B13; GLOSSARY: Installation Admin, Installation Health): four
// counts of account facts that want an Installation Admin's eye. Counts only: no person, Workspace, Metric or value
// is returned, so the Overview cannot show more than a number.
import { db } from "./db";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";

/** What waits for the operator: trials ending within 7 days, sign-ups over a day old that never signed in, account deletions
 * waiting for their day, and deletion runs that were refused or failed. */
export type InstallationNeeds = { trialsEnding: number; neverSignedIn: number; deletionsWaiting: number; deletionsFailed: number };

/** The counts for the Overview. Installation Admins only. */
export async function installationNeeds(actor: InstallationActor): Promise<InstallationNeeds> {
  await assertInstallationAdmin(actor);
  const { data, error } = await db().rpc("installation_needs");
  const r = Array.isArray(data) ? data[0] : data;
  if (error || !r) throw new Error("What needs you could not be read.");
  const k = (x: unknown) => Math.max(0, Math.floor(Number(x) || 0));
  return { trialsEnding: k(r.trials_ending), neverSignedIn: k(r.never_signed_in), deletionsWaiting: k(r.deletions_waiting), deletionsFailed: k(r.deletions_failed) };
}
