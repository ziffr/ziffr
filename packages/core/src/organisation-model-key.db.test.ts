// An Organisation's Model Key for Ask Ziffr (spec 0119; GLOSSARY: Model Key, Organisation Admin), against the database with a fake provider
// that is handed in: one key per Organisation, sealed under the Organisation, tested like a Workspace's, never returned, copied into a Workspace
// by its Owner or Admin after the tick there, and refused for everyone else.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditLog } from "./audit-log";
import { db } from "./db";
import { Forbidden } from "./actor";
import { FeatureUnavailable, setCloudFeatureOrganisation } from "./feature-access";
import { MODEL_KEY_WORDS, type ModelFetch } from "./model-provider";
import { modelKeyStatus, removeModelKey, replaceModelKey, saveModelKey, testStoredModelKey, copyOrganisationModelKey } from "./model-key";
import { organisationModelKeyStatus, removeOrganisationModelKey, resealOrganisationModelKeys, saveOrganisationModelKey, testOrganisationModelKey } from "./organisation-model-key";
import { openRows } from "./sealed-columns";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { isSealed } from "./workspace-keys";

const CLOUD = { cloud: true } as const;
const KEY1 = `sk-ant-api03-${"A1b2C3d4".repeat(5)}wxyz`;
const KEY2 = `sk-ant-api03-${"Z9y8X7w6".repeat(5)}qrst`;
const BODY = "PROVIDER-ERROR-BODY-req_0123456789";
const cleanups: (() => Promise<void>)[] = [];
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const [k, v] of Object.entries({ ZIFFR_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64") })) { saved[k] = process.env[k]; process.env[k] = v; }
});
afterEach(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  for (const c of cleanups.splice(0).reverse()) await c();
});

function fakeProvider(status = 200) {
  const calls: string[] = [];
  const fetchImpl: ModelFetch = async (url) => { calls.push(url); return { status, text: async () => BODY }; };
  return { calls, fetchImpl };
}
/** The plan of a hosted Organisation is the Organisation's own (pushed by Ziffr Cloud), not the person's. */
const planOf = (organisation: string, on: boolean) => setCloudFeatureOrganisation(CLOUD, organisation, { size: null, overrides: [
  { key: "organisation_admin", value: true, reason: "Test", endsAt: null }, { key: "ask_with_own_key", value: on, reason: "Test", endsAt: null }] });
async function setup() {
  const s = await adminSetup(); cleanups.push(s.cleanup);
  await planOf(s.organisation, true);
  return { ...s, admin: { personId: s.owner }, ownerActor: s.w.actor(s.owner) };
}
const orgRow = async (organisation: string) => (await db().from("organisation_model_keys").select("*").eq("organisation_id", organisation).maybeSingle()).data;
/** Lets the next test through the 30-second gap (the limit itself is tried in its own test). */
const noWait = async (table: "organisation_model_keys" | "workspace_model_keys", column: string, id: string) => { await db().from(table).update({ last_test_at: null }).eq(column, id).throwOnError(); };
const wsRow = async (workspaceId: string) => (await db().from("workspace_model_keys").select("*").eq("workspace_id", workspaceId).maybeSingle()).data;

describe("the Organisation's Model Key", () => {
  it("is tested once, sealed under the Organisation and shown only by its last four", async () => {
    const s = await setup();
    const p = fakeProvider();
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, p.fetchImpl);
    expect(p.calls).toHaveLength(1);
    const stored = await orgRow(s.organisation);
    expect(stored).toMatchObject({ provider: "anthropic", last_four: "wxyz", set_by: s.owner });
    expect(String(stored!.model_key).startsWith("v1.")).toBe(true);
    expect(JSON.stringify(stored)).not.toContain(KEY1);
    const status = await organisationModelKeyStatus(s.admin, s.organisation);
    expect(status).toMatchObject({ set: true, lastFour: "wxyz" });
    expect(JSON.stringify(status)).not.toContain(KEY1.slice(8, 30));
    const { data: log } = await db().from("organisation_log").select("*").eq("organisation_id", s.organisation);
    expect(log!.map((l) => l.kind)).toContain("Model Key set");
    expect(JSON.stringify(log)).not.toContain(KEY1.slice(8, 30));
  });

  it("is not kept when the key has the wrong shape or the provider refuses it, and the failure holds no provider text", async () => {
    const s = await setup();
    await expect(saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: "nope" }, fakeProvider().fetchImpl)).rejects.toThrow(MODEL_KEY_WORDS.shape);
    const refused = fakeProvider(401);
    const err = await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, refused.fetchImpl).catch((e: Error) => e);
    expect((err as Error).message).toBe(MODEL_KEY_WORDS.refused);
    expect((err as Error).message).not.toContain(BODY);
    expect(await orgRow(s.organisation)).toBeNull();
  });

  it("is refused for a Member, a stranger and a Workspace Owner who is no Organisation Admin", async () => {
    const s = await setup();
    const member = await s.w.person("member");
    const wsOwnerOnly = await s.w.person("admin");
    const other = await workspace("Elsewhere"); cleanups.push(other.cleanup);
    const stranger = await other.person("owner");
    const p = fakeProvider();
    for (const who of [member, wsOwnerOnly, stranger]) {
      await expect(saveOrganisationModelKey({ personId: who }, s.organisation, { provider: "anthropic", key: KEY1 }, p.fetchImpl)).rejects.toBeInstanceOf(Forbidden);
      await expect(organisationModelKeyStatus({ personId: who }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
      await expect(removeOrganisationModelKey({ personId: who }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    }
    expect(p.calls).toHaveLength(0);
    expect(await orgRow(s.organisation)).toBeNull();
  });

  it("is refused where the Organisation Admin screens are off", async () => {
    const s = await setup();
    await db().from("installation_settings").delete().eq("name", "ZIFFR_ORGANISATION_ADMIN");
    await expect(saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl)).rejects.toBeInstanceOf(Forbidden);
  });

  it("can be tested and removed, and removing writes a line to the Organisation Log", async () => {
    const s = await setup();
    await expect(testOrganisationModelKey(s.admin, s.organisation, fakeProvider().fetchImpl)).rejects.toThrow(/no key yet/);
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    await db().from("organisation_model_keys").update({ last_ok_at: null }).eq("organisation_id", s.organisation);
    expect(await testOrganisationModelKey(s.admin, s.organisation, fakeProvider().fetchImpl)).toBe("ok");
    expect((await orgRow(s.organisation))!.last_ok_at).not.toBeNull();
    await noWait("organisation_model_keys", "organisation_id", s.organisation);
    await expect(testOrganisationModelKey(s.admin, s.organisation, fakeProvider(402).fetchImpl)).rejects.toThrow(MODEL_KEY_WORDS.no_credit);
    expect((await orgRow(s.organisation))!.last_error).toBe(MODEL_KEY_WORDS.no_credit);
    await removeOrganisationModelKey(s.admin, s.organisation);
    expect(await orgRow(s.organisation)).toBeNull();
    const { data: log } = await db().from("organisation_log").select("kind").eq("organisation_id", s.organisation);
    expect(log!.map((l) => l.kind)).toContain("Model Key removed");
  });
});

describe("using the Organisation's key in a Workspace", () => {
  it("copies it sealed with the Workspace Key, after the tick there, and writes the Audit Log line without the key", async () => {
    const s = await setup();
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    expect(await modelKeyStatus(s.ownerActor)).toMatchObject({ canManage: true, set: false, organisationKey: { lastFour: "wxyz" } });
    const p = fakeProvider();
    await expect(copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: false }, p.fetchImpl)).rejects.toThrow(/Tick the box/);
    expect(p.calls).toHaveLength(0);
    await copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl);
    expect(p.calls).toHaveLength(1);
    const stored = await wsRow(s.w.id);
    expect(stored).toMatchObject({ provider: "anthropic", last_four: "wxyz", enabled: true, privacy_ack_by: s.owner });
    expect(stored!.copied_from_organisation_at).not.toBeNull();
    expect(isSealed(stored!.model_key)).toBe(true);
    expect((await openRows("workspace_model_keys", s.w.id, [stored!]))[0].model_key).toBe(KEY1);
    const events = await auditRowsOf(s.w.id, "ask_ziffr.");
    expect(events.map((e) => e.kind)).toEqual(["ask_ziffr.key_copied"]);
    expect(events[0].details).toMatchObject({ privacy_acknowledged: true });
    const { data: all } = await db().from("audit_events").select("*").eq("workspace_id", s.w.id);
    expect(JSON.stringify(all)).not.toContain(KEY1.slice(8, 30));
    expect(JSON.stringify(await auditLog(s.ownerActor))).not.toContain(KEY1.slice(8, 30));
    expect(JSON.stringify(await modelKeyStatus(s.ownerActor))).not.toContain(KEY1.slice(8, 30));
    const { data: log } = await db().from("organisation_log").select("kind, workspace_id").eq("organisation_id", s.organisation);
    expect(log!.find((l) => l.kind === "Model Key copied")?.workspace_id).toBe(s.w.id);
  });

  it("does not copy an unchanged key again, and limits copies of a changed key by the Organisation's allowance", async () => {
    const s = await setup();
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    await noWait("organisation_model_keys", "organisation_id", s.organisation);
    const p = fakeProvider();
    await copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl);
    expect(p.calls).toHaveLength(1);
    // Nothing changed: no provider call, no test taken.
    await copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl);
    expect(p.calls).toHaveLength(1);
    // A changed key is copied, but only within 30 seconds of the last test on the Organisation key.
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY2 }, fakeProvider().fetchImpl);
    await noWait("organisation_model_keys", "organisation_id", s.organisation);
    await copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl);
    expect(p.calls).toHaveLength(2);
    await db().from("organisation_model_keys").update({ set_at: new Date(Date.now() + 1000).toISOString() }).eq("organisation_id", s.organisation).throwOnError();
    await expect(copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl)).rejects.toThrow(/only just tested/);
    expect(p.calls).toHaveLength(2);
  });

  it("keeps the copy when the Organisation key changes or goes, says it is newer, and a Workspace's own key overrides it", async () => {
    const s = await setup();
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    await copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, fakeProvider().fetchImpl);
    expect(await modelKeyStatus(s.ownerActor)).toMatchObject({ set: true, copiedFromOrganisation: true, organisationKeyNewer: false });
    await new Promise((r) => setTimeout(r, 20));
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY2 }, fakeProvider().fetchImpl);
    expect(await modelKeyStatus(s.ownerActor)).toMatchObject({ set: true, copiedFromOrganisation: true, organisationKeyNewer: true, lastFour: "wxyz" });
    expect((await openRows("workspace_model_keys", s.w.id, [(await wsRow(s.w.id))!]))[0].model_key).toBe(KEY1);
    // Copy again: caps and switch stay, the key is the new one.
    await noWait("organisation_model_keys", "organisation_id", s.organisation);
    await db().from("workspace_model_keys").update({ daily_cap_person: 7 }).eq("workspace_id", s.w.id);
    await copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, fakeProvider().fetchImpl);
    const again = await wsRow(s.w.id);
    expect(again).toMatchObject({ last_four: "qrst", daily_cap_person: 7 });
    expect((await openRows("workspace_model_keys", s.w.id, [again!]))[0].model_key).toBe(KEY2);
    // Removing the Organisation's key does not touch the copy; a key typed in the Workspace clears the mark.
    await removeOrganisationModelKey(s.admin, s.organisation);
    expect(await wsRow(s.w.id)).toMatchObject({ last_four: "qrst" });
    await replaceModelKey(s.ownerActor, { provider: "anthropic", key: KEY1, privacyAcknowledged: true }, fakeProvider().fetchImpl);
    expect(await wsRow(s.w.id)).toMatchObject({ last_four: "wxyz", copied_from_organisation_at: null });
    await removeModelKey(s.ownerActor);
    expect(await wsRow(s.w.id)).toBeNull();
  });

  it("is refused for a Member, without a key at the Organisation, for a Workspace of another Organisation and without the plan", async () => {
    const s = await setup();
    await expect(copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, fakeProvider().fetchImpl)).rejects.toThrow(/no key to use/);
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    const member = s.w.actor(await s.w.person("member"), "member");
    await expect(copyOrganisationModelKey(member, { privacyAcknowledged: true }, fakeProvider().fetchImpl)).rejects.toBeInstanceOf(Forbidden);
    // An Organisation Admin who is not an Owner or Admin of a Workspace of the Organisation cannot copy the key into any Workspace.
    // A Workspace of another Organisation has no Organisation key to offer or use, whatever its plan.
    const other = await workspace("Elsewhere"); cleanups.push(other.cleanup);
    const otherOwner = await other.person("owner");
    expect(await modelKeyStatus(other.actor(otherOwner))).toMatchObject({ organisationKey: null });
    await expect(copyOrganisationModelKey(other.actor(otherOwner), { privacyAcknowledged: true }, fakeProvider().fetchImpl)).rejects.toThrow();
    expect(await wsRow(other.id)).toBeNull();
    // Without the plan feature: refused, nothing sent.
    await planOf(s.organisation, false);
    const p = fakeProvider();
    await expect(copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl)).rejects.toBeInstanceOf(FeatureUnavailable);
    expect(p.calls).toHaveLength(0);
  });
});

describe("testing the stored Workspace key", () => {
  it("makes the one call, keeps the date of the last good test, and says only our own words when it fails", async () => {
    const s = await setup();
    await expect(testStoredModelKey(s.ownerActor, fakeProvider().fetchImpl)).rejects.toThrow(/no key yet/);
    await saveModelKey(s.ownerActor, { provider: "anthropic", key: KEY1, privacyAcknowledged: true }, fakeProvider().fetchImpl);
    await db().from("workspace_model_keys").update({ last_ok_at: null }).eq("workspace_id", s.w.id);
    const p = fakeProvider();
    expect(await testStoredModelKey(s.ownerActor, p.fetchImpl)).toBe("ok");
    expect(p.calls).toHaveLength(1);
    expect((await wsRow(s.w.id))!.last_ok_at).not.toBeNull();
    await noWait("workspace_model_keys", "workspace_id", s.w.id);
    const err = await testStoredModelKey(s.ownerActor, fakeProvider(401).fetchImpl).catch((e: Error) => e);
    expect((err as Error).message).toBe(MODEL_KEY_WORDS.refused);
    expect((err as Error).message).not.toContain(BODY);
    expect((await wsRow(s.w.id))!.last_error).toBe(MODEL_KEY_WORDS.refused);
    const member = s.w.actor(await s.w.person("member"), "member");
    await expect(testStoredModelKey(member, fakeProvider().fetchImpl)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("the Organisation's key when the screens or Ask Ziffr are off, after a rotation, and under the test limit", () => {
  it("is neither offered nor copied once the Organisation screens are off, and says so", async () => {
    const s = await setup();
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    expect(await modelKeyStatus(s.ownerActor)).toMatchObject({ organisationKey: { lastFour: "wxyz" } });
    await db().from("installation_settings").delete().eq("name", "ZIFFR_ORGANISATION_ADMIN");
    expect(await modelKeyStatus(s.ownerActor)).toMatchObject({ organisationKey: null });
    const p = fakeProvider();
    await expect(copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl)).rejects.toThrow(/no key to use/);
    expect(p.calls).toHaveLength(0);
    expect(await wsRow(s.w.id)).toBeNull();
  });

  it("is refused to save, test and copy, and the Workspace key to test, while Ask Ziffr is off for the Installation", async () => {
    const s = await setup();
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    await saveModelKey(s.ownerActor, { provider: "anthropic", key: KEY2, privacyAcknowledged: true }, fakeProvider().fetchImpl);
    await db().from("installation_settings").upsert({ name: "ZIFFR_ASK_ZIFFR", value: "false" }).throwOnError();
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_ASK_ZIFFR"); });
    const p = fakeProvider();
    await expect(saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY2 }, p.fetchImpl)).rejects.toThrow("Ask Ziffr is switched off.");
    await expect(testOrganisationModelKey(s.admin, s.organisation, p.fetchImpl)).rejects.toThrow("Ask Ziffr is switched off.");
    await expect(copyOrganisationModelKey(s.ownerActor, { privacyAcknowledged: true }, p.fetchImpl)).rejects.toThrow("Ask Ziffr is switched off.");
    await expect(testStoredModelKey(s.ownerActor, p.fetchImpl)).rejects.toThrow("Ask Ziffr is switched off.");
    expect(p.calls).toHaveLength(0);
  });

  it("is sealed again by the rotation job, and a key that does not open is said so", async () => {
    const s = await setup();
    const old = process.env.ZIFFR_SECRETS_KEY!;
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    const before = (await orgRow(s.organisation))!.model_key;
    // Rotation: a new key, the old one as previous.
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 9).toString("base64");
    process.env.ZIFFR_SECRETS_KEY_PREVIOUS = old;
    saved.ZIFFR_SECRETS_KEY_PREVIOUS = undefined;
    expect(await resealOrganisationModelKeys()).toMatchObject({ unopenable: 0 });
    expect((await orgRow(s.organisation))!.model_key).not.toBe(before);
    // The previous key is gone: the key still opens, and the Admin sees it did.
    delete process.env.ZIFFR_SECRETS_KEY_PREVIOUS;
    expect(await organisationModelKeyStatus(s.admin, s.organisation)).toMatchObject({ set: true, openable: true });
    // A row that no longer opens is reported, not shown as absent.
    await db().from("organisation_model_keys").update({ model_key: "v1.not-a-sealed-key-at-all-0000000000" }).eq("organisation_id", s.organisation);
    expect(await organisationModelKeyStatus(s.admin, s.organisation)).toMatchObject({ set: true, openable: false });
    await noWait("organisation_model_keys", "organisation_id", s.organisation);
    await expect(testOrganisationModelKey(s.admin, s.organisation, fakeProvider().fetchImpl)).rejects.toThrow("The key could not be opened. Replace it.");
  });

  it("allows one test every 30 seconds and 10 an hour for each key", async () => {
    const s = await setup();
    await saveOrganisationModelKey(s.admin, s.organisation, { provider: "anthropic", key: KEY1 }, fakeProvider().fetchImpl);
    await saveModelKey(s.ownerActor, { provider: "anthropic", key: KEY2, privacyAcknowledged: true }, fakeProvider().fetchImpl);
    const p = fakeProvider();
    await testOrganisationModelKey(s.admin, s.organisation, p.fetchImpl);
    await expect(testOrganisationModelKey(s.admin, s.organisation, p.fetchImpl)).rejects.toThrow(/Wait half a minute/);
    await testStoredModelKey(s.ownerActor, p.fetchImpl);
    await expect(testStoredModelKey(s.ownerActor, p.fetchImpl)).rejects.toThrow(/Wait half a minute/);
    expect(p.calls).toHaveLength(2);
    // Ten in the hour, the gap aside: the eleventh is refused with its own words.
    await db().from("organisation_model_keys").update({ last_test_at: null, test_count: 10, test_window_from: new Date().toISOString() }).eq("organisation_id", s.organisation);
    await expect(testOrganisationModelKey(s.admin, s.organisation, p.fetchImpl)).rejects.toThrow(/10 times in the last hour/);
    await db().from("organisation_model_keys").update({ test_window_from: new Date(Date.now() - 3700_000).toISOString() }).eq("organisation_id", s.organisation);
    expect(await testOrganisationModelKey(s.admin, s.organisation, p.fetchImpl)).toBe("ok");
  });
});
