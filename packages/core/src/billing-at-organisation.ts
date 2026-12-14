// The Installation switch of spec 0114a (GLOSSARY: Billing Owner, Organisation): whether billing is at the Organisation. Off: each
// Workspace's own Billing Owner pays, as before. On: the Organisation's Billing Owner does. The one place the setting is read.
import { settingsInEffect, settingsInEffectFresh } from "./settings-in-effect";

const isOn = (s: Record<string, string | undefined>) => String(s.ZIFFR_BILLING_AT_ORGANISATION ?? "").trim().toLowerCase() === "true";

/** Whether the Organisation's Billing Owner (not each Workspace's) pays for Feature Access on this Installation. Reads the few seconds'
 * cache: Feature Access asks on every check, and must not flush the shared settings cache each time. */
export async function billingAtOrganisationOn(): Promise<boolean> {
  return isOn(await settingsInEffect());
}

/** The same, read from the database now: for the mail job, which must not act on a switch turned off a moment ago. */
export async function billingAtOrganisationOnFresh(): Promise<boolean> {
  return isOn(await settingsInEffectFresh());
}
