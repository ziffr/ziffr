// An Organisation's Model Key for Ask Ziffr (spec 0119, "The key"; GLOSSARY: Model Key, Organisation, Organisation Admin). An Organisation Admin
// keeps ONE key for the Organisation (Anthropic only, the same shape check and the same one test call as a Workspace's key). A Workspace's
// Owner or Admin may COPY it into the Workspace's own row (model-key.ts), where it is sealed again with the Workspace Key and everything else
// (caps, usage, switches, removal) works as for a key typed there. Sealing: the Workspace Key does not exist at this level, so the key is sealed
// with ZIFFR_SECRETS_KEY and the Organisation as additional data, exactly as Slack's and WhatsApp's tokens are (spec 0112). An Organisation is a
// roster and rule-setter, never a reader: no function here returns the key; an Admin sees its last four characters, the provider and when it
// was set; the key leaves this file only inside the core (openOrganisationModelKeyOfWorkspace), for the Owner or Admin of a Workspace of the
// Organisation who copies it, never for an Organisation Admin as such.
import { db } from "./db";
import { organisationActor } from "./organisations";
import { assertOrganisationAdminScreens, organisationAdminScreensOn } from "./organisation-gate";
import { askZiffrInstallationOn } from "./ask-ziffr-switch";
import { claimKeyTest, ORGANISATION_KEY_PLACE } from "./model-key-test-limit";
import { writeOrganisationLog } from "./organisation-log";
import { isModelProvider, keyHasShape, MODEL_KEY_WORDS, testModelKey, type ModelFetch, type ModelProviderId } from "./model-provider";
import { modelKeyOrganisationContext, openSecretRotating, sealSecret, secretsKey } from "./secrets";
import { settingsInEffect } from "./settings-in-effect";
import { assertNotMadeUp } from "./made-up-person";

/** What an Organisation Admin may know of the Organisation's key: never the key. */
export type OrganisationModelKeyStatus = { set: false } | { set: true; openable: boolean; provider: ModelProviderId; lastFour: string; setAt: string; setBy: string | null; lastOkAt: string | null; lastError: string | null };

/** What a Workspace's Owner or Admin may know of the Organisation's key to choose it: the provider, last four characters and when it was set. */
export type OrganisationKeyOffer = { provider: ModelProviderId; lastFour: string; setAt: string };

/** What the Organisation's Admin types: the provider and the key. No privacy box here: the key sends no question to anyone; the box is ticked in each Workspace that copies it. */
export type OrganisationModelKeyInput = { provider: string; key: string };

const COLUMNS = "provider, last_four, set_at, set_by, last_ok_at, last_error";

/** The checks every operation here starts with: made-up people, the Admin screens being on, and the person being an Organisation Admin. */
async function admin(person: { personId: string }, organisationId: string): Promise<void> {
  await assertNotMadeUp(person, "do that in a Showcase");
  await assertOrganisationAdminScreens(organisationId);
  await organisationActor(person, organisationId);
}

/** The words for a key that is stored but does not open (the Installation key changed without the old one kept, or the row was damaged). */
export const KEY_UNREADABLE_WORDS = "The key could not be opened. Replace it.";

/** Refuses, in the words Ask Ziffr uses for it, while the Installation's own switch has Ask Ziffr off. */
export async function assertAskZiffrOn(): Promise<void> {
  if (!(await askZiffrInstallationOn())) throw new Error("Ask Ziffr is switched off.");
}

/** What the Organisation Admin may see of the key: the provider, last four characters, when set, the last good test. */
export async function organisationModelKeyStatus(person: { personId: string }, organisationId: string): Promise<OrganisationModelKeyStatus> {
  await admin(person, organisationId);
  const { data, error } = await db().from("organisation_model_keys").select(COLUMNS).eq("organisation_id", organisationId).maybeSingle();
  if (error) throw new Error("The key could not be read. Try again in a moment.");
  if (!data) return { set: false };
  // A key that no longer opens is said so (and a key sealed with the retiring Installation key is sealed again by this read).
  const openable = (await openOrganisationKey(organisationId)) !== null;
  return { set: true, openable, provider: data.provider as ModelProviderId, lastFour: String(data.last_four), setAt: String(data.set_at), setBy: (data.set_by as string | null) ?? null, lastOkAt: (data.last_ok_at as string | null) ?? null, lastError: (data.last_error as string | null) ?? null };
}

/** Sets (or replaces) the Organisation's one key: tested with one small call first, so a refused key is not kept, then sealed under the Organisation. */
export async function saveOrganisationModelKey(person: { personId: string }, organisationId: string, input: OrganisationModelKeyInput, fetchImpl?: ModelFetch): Promise<void> {
  await admin(person, organisationId);
  await assertAskZiffrOn();
  if (!isModelProvider(input?.provider)) throw new Error("Choose one of the providers in the list.");
  const key = typeof input.key === "string" ? input.key.trim() : "";
  if (!keyHasShape(input.provider, key)) throw new Error(MODEL_KEY_WORDS.shape);
  if (!secretsKey(await settingsInEffect())) throw new Error("Ask Ziffr is not set up on this Installation yet. Ask whoever runs it.");
  const test = await testModelKey(input.provider, key, fetchImpl);
  if (test.result !== "ok") throw new Error(MODEL_KEY_WORDS[test.result]);
  const now = new Date().toISOString();
  const { error } = await db().from("organisation_model_keys").upsert({
    organisation_id: organisationId, provider: input.provider, model_key: sealSecret(key, modelKeyOrganisationContext(organisationId)), last_four: key.slice(-4),
    set_by: person.personId, set_at: now, last_ok_at: now, last_error: null,
  });
  if (error) throw new Error("The key could not be saved. Try again in a moment.");
  await writeOrganisationLog({ organisationId, kind: "Model Key set", actorId: person.personId, details: { provider: input.provider } });
}

/** Removes the Organisation's key. Workspaces that copied it keep their own copy: removing is not recalling. */
export async function removeOrganisationModelKey(person: { personId: string }, organisationId: string): Promise<void> {
  await admin(person, organisationId);
  const { data, error } = await db().from("organisation_model_keys").delete().eq("organisation_id", organisationId).select("organisation_id");
  if (error) throw new Error("The key could not be removed. Try again in a moment.");
  if (data?.length) await writeOrganisationLog({ organisationId, kind: "Model Key removed", actorId: person.personId });
}

/** The one small test call on the Organisation's stored key; keeps the date of the last good test. Returns "ok" or throws our own plain words. */
export async function testOrganisationModelKey(person: { personId: string }, organisationId: string, fetchImpl?: ModelFetch): Promise<"ok"> {
  await admin(person, organisationId);
  await assertAskZiffrOn();
  const { data: row } = await db().from("organisation_model_keys").select("organisation_id").eq("organisation_id", organisationId).maybeSingle();
  if (!row) throw new Error("There is no key yet. Add one first.");
  // One test per 30 seconds and 10 an hour: each is a real call on the Organisation's account at the provider.
  await claimKeyTest(ORGANISATION_KEY_PLACE(organisationId));
  const opened = await openOrganisationKey(organisationId);
  if (!opened) throw new Error(KEY_UNREADABLE_WORDS);
  const test = await testModelKey(opened.provider, opened.key, fetchImpl);
  if (test.result === "ok") {
    await db().from("organisation_model_keys").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("organisation_id", organisationId);
    return "ok";
  }
  // A slow provider says nothing about the key: only a refusal or no credit is remembered.
  if (test.result !== "unavailable") await db().from("organisation_model_keys").update({ last_error: MODEL_KEY_WORDS[test.result] }).eq("organisation_id", organisationId);
  throw new Error(MODEL_KEY_WORDS[test.result]);
}

/** The Organisation's key, opened: for this file and the Workspace copy only. Null where there is none or it does not open. */
async function openOrganisationKey(organisationId: string): Promise<{ provider: ModelProviderId; key: string; setAt: string } | null> {
  const { data, error } = await db().from("organisation_model_keys").select("provider, model_key, set_at").eq("organisation_id", organisationId).maybeSingle();
  if (error || !data || !isModelProvider(data.provider)) return null;
  const opened = openSecretRotating(String(data.model_key), modelKeyOrganisationContext(organisationId));
  if (!opened || !keyHasShape(data.provider, opened.plain)) return null;
  // Sealed with the retiring ZIFFR_SECRETS_KEY: sealed again with the current one, only if nobody changed it meanwhile.
  if (opened.stale) await db().from("organisation_model_keys").update({ model_key: sealSecret(opened.plain, modelKeyOrganisationContext(organisationId)) }).eq("organisation_id", organisationId).eq("model_key", data.model_key);
  return { provider: data.provider, key: opened.plain, setAt: String(data.set_at) };
}

/** What a Workspace's Owner or Admin may know of its Organisation's key (the caller, model-key.ts, has checked the role): or null where there is none. */
export async function organisationModelKeyOffer(workspaceId: string): Promise<OrganisationKeyOffer | null> {
  const { data: w } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
  // Where the Organisation screens are off no Org Admin can remove the key, so no Workspace is offered it either.
  if (!w?.organisation_id || !(await organisationAdminScreensOn(String(w.organisation_id)))) return null;
  const { data } = await db().from("organisation_model_keys").select("provider, last_four, set_at").eq("organisation_id", w.organisation_id).maybeSingle();
  return data && isModelProvider(data.provider) ? { provider: data.provider, lastFour: String(data.last_four), setAt: String(data.set_at) } : null;
}

/** The key of the Organisation a Workspace belongs to, opened, for model-key.ts's copy into the Workspace. Only the Workspace named here can
 * receive it: the caller has checked that the actor is an Owner or Admin of that Workspace. Null where there is no key. */
export async function openOrganisationModelKeyOfWorkspace(workspaceId: string): Promise<{ organisationId: string; provider: ModelProviderId; key: string; setAt: string } | null> {
  const { data: w } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
  if (!w?.organisation_id || !(await organisationAdminScreensOn(String(w.organisation_id)))) return null;
  const opened = await openOrganisationKey(String(w.organisation_id));
  return opened ? { organisationId: String(w.organisation_id), ...opened } : null;
}

/** The re-seal turn of the rotation job: every Organisation key still sealed with the retiring ZIFFR_SECRETS_KEY is sealed again with the current
 * one, so an unused key survives removing ZIFFR_SECRETS_KEY_PREVIOUS. Counts only: `unopenable` keys need replacing by their Admin. */
export async function resealOrganisationModelKeys(): Promise<{ checked: number; unopenable: number }> {
  let checked = 0, unopenable = 0;
  if (!secretsKey(await settingsInEffect())) return { checked, unopenable };
  for (let from = 0; ; from += 200) {
    const { data, error } = await db().from("organisation_model_keys").select("organisation_id").order("organisation_id").range(from, from + 199);
    if (error || !data?.length) break;
    for (const row of data) {
      checked++;
      if (!(await openOrganisationKey(String(row.organisation_id)))) unopenable++;
    }
    if (data.length < 200) break;
  }
  return { checked, unopenable };
}
