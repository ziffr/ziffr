// A Workspace's Model Key for Ask Ziffr (spec 0119, "The key", "Privacy"; GLOSSARY: Ask Ziffr, Model Key, Workspace Key). An Owner or
// Admin adds, replaces, switches off or removes it; it is tested with one minimal call when saved, sealed with the Workspace Key, and
// shown only by its last four characters. Security: no function here returns the key, no error or Audit Log line holds it, and no
// text of the provider's is shown or stored. The paid plan feature `ask_with_own_key` is checked where a key is saved.
import { assertCan, Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertFeature, featureAccess } from "./feature-access";
import { assertNotMadeUp } from "./made-up-person";
import { assertMayLeave } from "./practice";
import { secretsKey } from "./secrets";
import { openOne, sealRow } from "./sealed-columns";
import { settingsInEffect } from "./settings-in-effect";
import { writeOrganisationLog } from "./organisation-log";
import { assertAskZiffrOn, openOrganisationModelKeyOfWorkspace, organisationModelKeyOffer, type OrganisationKeyOffer } from "./organisation-model-key";
import { claimKeyTest, ORGANISATION_KEY_PLACE, WORKSPACE_KEY_PLACE } from "./model-key-test-limit";
import { isModelProvider, keyHasShape, MODEL_KEY_WORDS, testModelKey, type ModelFetch, type ModelProviderId } from "./model-provider";

/** The daily questions a person, and the Workspace, may ask until an Owner or Admin changes it (spec 0119, "Caps"). */
export const ASK_DEFAULT_CAPS = { person: 30, workspace: 300 } as const;

/** What a person types to add or replace a key: the provider, the key, and the tick on the privacy notice. */
export type ModelKeyInput = { provider: string; key: string; privacyAcknowledged: boolean };

/** What a page may know of a key: never the key itself. A Member or Guest learns only whether Ask Ziffr has a key in use. */
export type ModelKeyStatus =
  | { canManage: false; active: boolean }
  | {
      canManage: true; set: false; active: false; organisationKey: OrganisationKeyOffer | null;
    }
  | {
      canManage: true; set: true; active: boolean; provider: ModelProviderId; lastFour: string; enabled: boolean; chatWrites: boolean;
      capPerson: number; capWorkspace: number; setAt: string; setBy: string | null; lastOkAt: string | null; lastError: string | null; privacyAcknowledgedAt: string;
      /** The Organisation's key, if it has one (provider, last four and when set only), and whether this Workspace's key was copied from it
       * and the Organisation's has been set again since ("The Organisation's key is newer"). */
      organisationKey: OrganisationKeyOffer | null; copiedFromOrganisation: boolean; organisationKeyNewer: boolean;
    };

/** Only an Owner or Admin, and never in the demo or as a made-up person. */
async function mayManage(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  // An Access Key acting for its creator never touches a credential.
  if (actor.viaKey) throw new Forbidden("An Access Key cannot change the Model Key.");
  assertCan(actor, "manage-members");
  refuseInDemo(actor);
}

/** The columns a status may read: the sealed key is not among them. */
const STATUS_COLUMNS = "copied_from_organisation_at, provider, last_four, enabled, chat_writes, daily_cap_person, daily_cap_workspace, set_at, set_by, last_ok_at, last_error, privacy_ack_at";

async function store(actor: Actor, input: ModelKeyInput, replacing: boolean, fetchImpl?: ModelFetch): Promise<void> {
  await mayManage(actor);
  await assertFeature(actor, "ask_with_own_key");
  // The key goes to the provider in the test call below, so a Practice or Showcase Workspace is refused first, before anything is sent.
  await assertMayLeave(actor.workspaceId, "ask_ziffr");
  if (!isModelProvider(input?.provider)) throw new Error("Choose one of the providers in the list.");
  if (input.privacyAcknowledged !== true) throw new Error("Tick the box to say you have read where the questions go, then save the key.");
  const key = typeof input.key === "string" ? input.key.trim() : "";
  if (!keyHasShape(input.provider, key)) throw new Error(MODEL_KEY_WORDS.shape);
  await keep(actor, input.provider, key, replacing, null, fetchImpl);
}

/** Tests a key once, then keeps it sealed with the Workspace Key in the Workspace's own row, whatever its source (typed, or copied from the
 * Organisation: `copiedFrom` is then the Organisation key's `set_at`, null for a typed key so a Workspace's own key clears the mark). */
async function keep(actor: Actor, provider: ModelProviderId, key: string, replacing: boolean, copiedFrom: string | null, fetchImpl?: ModelFetch): Promise<void> {
  if (!secretsKey(await settingsInEffect())) throw new Error("Ask Ziffr is not set up on this Installation yet. Ask whoever runs it.");
  const { data: before, error: readError } = await db().from("workspace_model_keys").select("workspace_id").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (readError) throw new Error("The key could not be saved. Try again in a moment.");
  if (replacing && !before) throw new Error("There is no key to replace. Add one instead.");
  if (!replacing && before) throw new Error("A key is already set. Replace it instead.");
  // One minimal call, before anything is kept: a key that is refused, or has no credit, is not saved.
  const test = await testModelKey(provider, key, fetchImpl);
  if (test.result !== "ok") throw new Error(MODEL_KEY_WORDS[test.result]);
  const now = new Date().toISOString();
  const stamp = { set_by: actor.personId, set_at: now, last_ok_at: now, last_error: null, privacy_ack_by: actor.personId, privacy_ack_at: now, copied_from_organisation_at: copiedFrom };
  if (replacing) {
    // An update that leaves `enabled` and the caps alone: replacing never switches Ask Ziffr back on, and a key removed meanwhile is not brought back.
    const sealed = await sealRow("workspace_model_keys", actor.workspaceId, { workspace_id: actor.workspaceId, model_key: key, last_four: key.slice(-4), provider, ...stamp });
    const update = { ...sealed } as Record<string, unknown>;
    delete update.workspace_id;
    const { data, error } = await db().from("workspace_model_keys").update(update).eq("workspace_id", actor.workspaceId).select("workspace_id");
    if (error) throw new Error("The key could not be saved. Try again in a moment.");
    if (!data?.length) throw new Error("There is no key to replace. Add one instead.");
  } else {
    // A plain insert: a key that appeared meanwhile makes it fail instead of being overwritten.
    const sealed = await sealRow("workspace_model_keys", actor.workspaceId, {
      workspace_id: actor.workspaceId, provider, model_key: key, last_four: key.slice(-4), enabled: true,
      daily_cap_person: ASK_DEFAULT_CAPS.person, daily_cap_workspace: ASK_DEFAULT_CAPS.workspace, ...stamp,
    });
    const { error } = await db().from("workspace_model_keys").insert(sealed);
    if (error) throw new Error(error.code === "23505" ? "A key is already set. Replace it instead." : "The key could not be saved. Try again in a moment.");
  }
  // Who accepted the privacy notice, and when, with the provider and where the key came from: never the key.
  await audit(actor, {
    kind: copiedFrom ? "ask_ziffr.key_copied" : replacing ? "ask_ziffr.key_replaced" : "ask_ziffr.key_set",
    object: { type: "workspace", id: actor.workspaceId }, details: { provider, privacy_acknowledged: true },
  });
}

/** Copies the Organisation's Model Key into this Workspace's own row (an Owner or Admin of this Workspace, on a plan with `ask_with_own_key`,
 * after ticking the privacy notice here). The key is opened inside the core, tested with the same one call and sealed again with the Workspace
 * Key, so caps, usage, the switches and removal work as for a key typed here; it replaces a key already there (caps and on/off stay). Later
 * changes of the Organisation key change nothing here. An unchanged key is not copied again, and each copy takes one test from the Organisation key's allowance. No function returns the key. Throws plain words. */
export async function copyOrganisationModelKey(actor: Actor, input: { privacyAcknowledged: boolean }, fetchImpl?: ModelFetch): Promise<void> {
  await mayManage(actor);
  await assertFeature(actor, "ask_with_own_key");
  await assertMayLeave(actor.workspaceId, "ask_ziffr");
  await assertAskZiffrOn();
  if (input?.privacyAcknowledged !== true) throw new Error("Tick the box to say you have read where the questions go, then use the key.");
  const org = await openOrganisationModelKeyOfWorkspace(actor.workspaceId);
  if (!org) throw new Error("Your Organisation has no key to use. Ask an Organisation Admin, or paste your own key.");
  const { data: have, error } = await db().from("workspace_model_keys").select("workspace_id, copied_from_organisation_at").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The key could not be saved. Try again in a moment.");
  // Nothing changed since the last copy: no provider call. Compared as instants, as the database may format the same time differently.
  const copiedAt = have?.copied_from_organisation_at ? new Date(String(have.copied_from_organisation_at)).getTime() : NaN;
  if (Number.isFinite(copiedAt) && copiedAt === new Date(String(org.setAt)).getTime()) return;
  // The test call is made on the Organisation's account at the provider, so it takes one test from that key's allowance (30 s gap, 10 an hour).
  await claimKeyTest(ORGANISATION_KEY_PLACE(org.organisationId));
  await keep(actor, org.provider, org.key, !!have, org.setAt, fetchImpl);
  const { organisationId } = org;
  await writeOrganisationLog({ organisationId, kind: "Model Key copied", actorId: actor.personId, workspaceId: actor.workspaceId, details: { provider: org.provider } });
}

/** Makes the one small test call on the key stored for this Workspace (an Owner or Admin) and keeps the date of the last good test. Returns
 * "ok", or throws our own plain words (never the provider's text). Does not need the plan: a lapsed plan can still see whether the key works. */
export async function testStoredModelKey(actor: Actor, fetchImpl?: ModelFetch): Promise<"ok"> {
  await mayManage(actor);
  await assertMayLeave(actor.workspaceId, "ask_ziffr");
  await assertAskZiffrOn();
  const { data, error } = await db().from("workspace_model_keys").select("workspace_id, provider, model_key").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The key could not be tested. Try again in a moment.");
  if (!data || !isModelProvider(data.provider)) throw new Error("There is no key yet. Add one first.");
  const opened = await openOne("workspace_model_keys", actor.workspaceId, data);
  const key = typeof opened?.model_key === "string" ? opened.model_key : "";
  if (!keyHasShape(data.provider, key)) throw new Error("The stored key could not be opened. Replace it with a new one.");
  // One test per 30 seconds and 10 an hour: each is a real call on the Workspace's account at the provider.
  await claimKeyTest(WORKSPACE_KEY_PLACE(actor.workspaceId));
  const test = await testModelKey(data.provider, key, fetchImpl);
  if (test.result !== "ok") {
    // A slow provider says nothing about the key: only a refusal or no credit is remembered.
    if (test.result !== "unavailable") await noteModelKeyOutcome(actor, test.result);
    throw new Error(MODEL_KEY_WORDS[test.result]);
  }
  await noteModelKeyOutcome(actor, "ok");
  return "ok";
}

/** Adds the Workspace's Model Key: an Owner or Admin, on a plan with `ask_with_own_key`, after ticking the privacy notice. The key is
 * tested with one call and sealed; a refused key is not saved. `fetchImpl` is for tests. Throws plain words. */
export async function saveModelKey(actor: Actor, input: ModelKeyInput, fetchImpl?: ModelFetch): Promise<void> {
  await store(actor, input, false, fetchImpl);
}

/** Replaces the Workspace's Model Key (same rules as saving; the caps and the on/off stay). */
export async function replaceModelKey(actor: Actor, input: ModelKeyInput, fetchImpl?: ModelFetch): Promise<void> {
  await store(actor, input, true, fetchImpl);
}

/** Removes the key: the row, and with it the sealed key, is deleted. Never refused for the plan: a Workspace that lost it may still remove its key. */
export async function removeModelKey(actor: Actor): Promise<void> {
  await mayManage(actor);
  const { data, error } = await db().from("workspace_model_keys").delete().eq("workspace_id", actor.workspaceId).select("workspace_id");
  if (error) throw new Error("The key could not be removed. Try again in a moment.");
  if (data?.length) await audit(actor, { kind: "ask_ziffr.key_removed", object: { type: "workspace", id: actor.workspaceId } });
}

/** The kill switch (spec 0119): switches Ask Ziffr off or on for the Workspace; the key stays. Switching on needs the plan. */
export async function setModelKeyEnabled(actor: Actor, enabled: boolean): Promise<void> {
  await mayManage(actor);
  if (enabled) await assertFeature(actor, "ask_with_own_key");
  const { data, error } = await db().from("workspace_model_keys").update({ enabled }).eq("workspace_id", actor.workspaceId).select("workspace_id");
  if (error) throw new Error("That could not be changed. Try again in a moment.");
  if (!data?.length) throw new Error("There is no key yet. Add one first.");
  await audit(actor, { kind: enabled ? "ask_ziffr.enabled" : "ask_ziffr.disabled", object: { type: "workspace", id: actor.workspaceId } });
}

/** Chat writes (spec 0123): switches the Workspace's permission for Ask Ziffr to prepare changes for people to confirm in chat. Owner or Admin
 * only; switching on needs the plan and Ask Ziffr itself on, switching off always works. OFF is the default. */
export async function setChatWrites(actor: Actor, on: boolean): Promise<void> {
  await mayManage(actor);
  if (typeof on !== "boolean") throw new Error("That could not be changed. Try again in a moment.");
  if (on) await assertFeature(actor, "ask_with_own_key");
  const { data: row, error: readError } = await db().from("workspace_model_keys").select("enabled").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (readError) throw new Error("That could not be changed. Try again in a moment.");
  if (!row) throw new Error("There is no key yet. Add one first.");
  if (on && !row.enabled) throw new Error("Switch Ask Ziffr on first.");
  const { error } = await db().from("workspace_model_keys").update({ chat_writes: on }).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("That could not be changed. Try again in a moment.");
  await audit(actor, { kind: on ? "ask_ziffr.chat_writes_on" : "ask_ziffr.chat_writes_off", object: { type: "workspace", id: actor.workspaceId } });
}

/** Plain words for why Chat writes are off for this Workspace, or null where they are on: Ask Ziffr switched on, the Workspace's Chat writes
 * switch on, a key set and the plan. Any error reads as off (deny by default). The Installation switch is checked by the caller beside it. */
export async function chatWritesRefusal(actor: Actor): Promise<string | null> {
  const off = "Recording in chat is switched off for this Workspace.";
  try {
    const { data, error } = await db().from("workspace_model_keys").select("enabled, chat_writes").eq("workspace_id", actor.workspaceId).maybeSingle();
    if (error || !data || data.enabled !== true || data.chat_writes !== true) return off;
    const plan = (await featureAccess(actor, "ask_with_own_key")).value;
    return plan === false || plan === 0 || plan === null || plan === undefined ? off : null;
  } catch {
    return off;
  }
}

/** What may be shown of the Workspace's key: for an Owner or Admin its last four characters, when it was set, on or off and the caps;
 * for anyone else only whether Ask Ziffr has a key in use. Never the key. */
export async function modelKeyStatus(actor: Actor): Promise<ModelKeyStatus> {
  const manage = (actor.role === "owner" || actor.role === "admin") && !actor.viaKey;
  const { data, error } = await db().from("workspace_model_keys").select(STATUS_COLUMNS).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The key could not be read. Try again in a moment.");
  if (!manage) return { canManage: false, active: !!data?.enabled };
  const organisationKey = await organisationModelKeyOffer(actor.workspaceId);
  if (!data) return { canManage: true, set: false, active: false, organisationKey };
  const copiedAt = (data.copied_from_organisation_at as string | null) ?? null;
  return {
    organisationKey, copiedFromOrganisation: copiedAt !== null, organisationKeyNewer: copiedAt !== null && organisationKey !== null && new Date(organisationKey.setAt).getTime() > new Date(copiedAt).getTime(),
    canManage: true, set: true, active: !!data.enabled, provider: data.provider as ModelProviderId, lastFour: String(data.last_four), enabled: !!data.enabled, chatWrites: data.chat_writes === true,
    capPerson: Number(data.daily_cap_person), capWorkspace: Number(data.daily_cap_workspace), setAt: String(data.set_at), setBy: (data.set_by as string | null) ?? null,
    lastOkAt: (data.last_ok_at as string | null) ?? null, lastError: (data.last_error as string | null) ?? null, privacyAcknowledgedAt: String(data.privacy_ack_at),
  };
}

/** What the model loop gets: the provider, the opened key and the two daily caps. The key lives only in this value, for one question. */
export type OpenedModelKey = { kind: "ready"; provider: ModelProviderId; key: string; capPerson: number; capWorkspace: number } | { kind: "off" };

/** The ONE place the sealed key is opened (spec 0119, "The key"): for the model loop, as the asker, for one question. Returns "off"
 * (no answer, the open-question reply follows) where the plan lacks `ask_with_own_key`, the Workspace is a Practice or Showcase one,
 * there is no key, the switch is off, or the key cannot be opened. The key is never returned by any other function, logged or put in an error. */
export async function openModelKeyForLoop(actor: Actor): Promise<OpenedModelKey> {
  const off: OpenedModelKey = { kind: "off" };
  try {
    const access = await featureAccess(actor, "ask_with_own_key");
    if (access.kind !== "flag" || !access.value) return off;
    await assertMayLeave(actor.workspaceId, "ask_ziffr");
    const { data, error } = await db().from("workspace_model_keys").select("workspace_id, provider, model_key, enabled, daily_cap_person, daily_cap_workspace").eq("workspace_id", actor.workspaceId).maybeSingle();
    if (error || !data || !data.enabled || !isModelProvider(data.provider)) return off;
    const opened = await openOne("workspace_model_keys", actor.workspaceId, data);
    const key = typeof opened?.model_key === "string" ? opened.model_key : "";
    if (!keyHasShape(data.provider, key)) return off;
    return { kind: "ready", provider: data.provider, key, capPerson: Number(data.daily_cap_person), capWorkspace: Number(data.daily_cap_workspace) };
  } catch {
    return off;
  }
}

/** Remembers, in our own words only, that the provider refused the key or has no credit (shown to the Owner on the settings page), or that it worked. */
export async function noteModelKeyOutcome(actor: Actor, outcome: "ok" | "refused" | "no_credit"): Promise<void> {
  const patch = outcome === "ok" ? { last_ok_at: new Date().toISOString(), last_error: null } : { last_error: MODEL_KEY_WORDS[outcome] };
  await db().from("workspace_model_keys").update(patch).eq("workspace_id", actor.workspaceId);
}
