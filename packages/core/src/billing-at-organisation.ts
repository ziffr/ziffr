// The Installation switch of spec 0114a (GLOSSARY: Billing Owner, Organisation): whether billing is at the Organisation. Off: each
// Workspace's own Billing Owner pays, as before. On: the Organisation's Billing Owner does. The one place the setting is read.
import { settingsInEffectFresh } from "./settings-in-effect";

/** Whether the Organisation's Billing Owner (not each Workspace's) pays for Feature Access on this Installation. */
export async function billingAtOrganisationOn(): Promise<boolean> {
  return String((await settingsInEffectFresh()).ZIFFR_BILLING_AT_ORGANISATION ?? "").trim().toLowerCase() === "true";
}
