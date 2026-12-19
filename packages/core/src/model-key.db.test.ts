// A Workspace's Model Key for Ask Ziffr (spec 0119, ticket 9; GLOSSARY: Ask Ziffr, Model Key), against the database with a fake provider
// that is handed in: no real network call is made. The key is sealed, never read back, tested with one call and refused for
// anyone but an Owner or Admin and for a plan without `ask_with_own_key`.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { auditLog } from "./audit-log";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { MODEL_KEY_WORDS, MODEL_PROVIDERS, providerRequest, testModelKey, type ModelFetch } from "./model-provider";
import { modelKeyStatus, removeModelKey, replaceModelKey, saveModelKey, setModelKeyEnabled } from "./model-key";
import { openRows } from "./sealed-columns";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { isSealed } from "./workspace-keys";

const CLOUD = { cloud: true } as const;
const KEY1 = `sk-ant-api03-${"A1b2C3d4".repeat(5)}wxyz`;
const KEY2 = `sk-ant-api03-${"Z9y8X7w6".repeat(5)}qrst`;
const PROVIDER_BODY = "PROVIDER-ERROR-BODY-req_0123456789";
const cleanups: (() => Promise<void>)[] = [];
const saved: Record<string, string | undefined> = {};
let size: string;
beforeEach(() => {
  size = `ask ${randomUUID().slice(0, 8)}`;
  for (const [k, v] of Object.entries({ ZIFFR_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"), ZIFFR_CLOUD_KEY: "k".repeat(40) })) { saved[k] = process.env[k]; process.env[k] = v; }
});
afterEach(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});

/** A fake provider: answers with the given status and a body that must never reach a person; records every call. */
function fakeProvider(status = 200, body = PROVIDER_BODY) {
  const calls: { url: string; init: Parameters<ModelFetch>[1] }[] = [];
  const fetchImpl: ModelFetch = async (url, init) => { calls.push({ url, init }); return { status, text: async () => body }; };
  return { calls, fetchImpl };
}
async function owned(plan = true) {
  const w = await workspace("Ask"); cleanups.push(w.cleanup);
  const ownerId = await w.person("owner");
  if (plan) {
    await setCloudFeatureSize(CLOUD, { size, values: { ask_with_own_key: true } });
    await setCloudFeatureAccount(CLOUD, { account: ownerId, size, overrides: [] });
  }
  return { w, ownerId, owner: w.actor(ownerId) };
}
const input = (key = KEY1, privacyAcknowledged = true) => ({ provider: "anthropic", key, privacyAcknowledged });
const row = async (workspaceId: string) => (await db().from("workspace_model_keys").select("*").eq("workspace_id", workspaceId).maybeSingle()).data;

describe("saving a Model Key in a Practice Workspace", () => {
  it("is refused before the provider is called", async () => {
    const w = await workspace("Practice", { practice: true }); cleanups.push(w.cleanup);
    const ownerId = await w.person("owner", { id: w.practiceFor! });
    await setCloudFeatureSize(CLOUD, { size, values: { ask_with_own_key: true } });
    await setCloudFeatureAccount(CLOUD, { account: ownerId, size, overrides: [] });
    const p = fakeProvider();
    await expect(saveModelKey(w.actor(ownerId), input(), p.fetchImpl)).rejects.toThrow();
    await expect(replaceModelKey(w.actor(ownerId), input(), p.fetchImpl)).rejects.toThrow();
    expect(p.calls).toHaveLength(0);
    expect(await row(w.id)).toBeNull();
  });
});

describe("saving a Model Key", () => {
  it("tests it with one minimal call to the provider's constant address, seals it and keeps only its last four in the open", async () => {
    const { w, owner } = await owned();
    const p = fakeProvider();
    await saveModelKey(owner, input(), p.fetchImpl);
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].url).toBe(MODEL_PROVIDERS.anthropic.address);
    expect(p.calls[0].init.redirect).toBe("manual");
    expect(JSON.parse(p.calls[0].init.body)).toMatchObject({ max_tokens: 1 });
    const stored = await row(w.id);
    expect(stored).toMatchObject({ provider: "anthropic", last_four: "wxyz", enabled: true, daily_cap_person: 30, daily_cap_workspace: 300, set_by: owner.personId, privacy_ack_by: owner.personId });
    // Sealed: the stored column is not the plaintext, and opens only with the Workspace Key.
    expect(isSealed(stored!.model_key)).toBe(true);
    expect(JSON.stringify(stored)).not.toContain(KEY1);
    expect((await openRows("workspace_model_keys", w.id, [stored!]))[0].model_key).toBe(KEY1);
  });

  it("holds the key in no status, no Audit Log line and no Audit Log page, and writes who accepted the privacy notice", async () => {
    const { w, owner } = await owned();
    await saveModelKey(owner, input(), fakeProvider().fetchImpl);
    const status = await modelKeyStatus(owner);
    expect(status).toMatchObject({ canManage: true, set: true, active: true, provider: "anthropic", lastFour: "wxyz", capPerson: 30, capWorkspace: 300 });
    expect(JSON.stringify(status)).not.toContain(KEY1.slice(8, 30));
    const events = await auditRowsOf(w.id, "ask_ziffr.");
    expect(events.map((e) => e.kind)).toEqual(["ask_ziffr.key_set"]);
    expect(events[0].details).toMatchObject({ privacy_acknowledged: true });
    const { data: all } = await db().from("audit_events").select("*").eq("workspace_id", w.id);
    expect(JSON.stringify(all)).not.toContain(KEY1.slice(8, 30));
    expect(JSON.stringify(await auditLog(owner))).not.toContain(KEY1.slice(8, 30));
  });

  it("is refused without the plan feature and without the privacy tick, and nothing is kept or sent", async () => {
    const off = await owned(false);
    const p = fakeProvider();
    await expect(saveModelKey(off.owner, input(), p.fetchImpl)).rejects.toBeInstanceOf(FeatureUnavailable);
    const on = await owned();
    await expect(saveModelKey(on.owner, input(KEY1, false), p.fetchImpl)).rejects.toThrow(/Tick the box/);
    expect(p.calls).toHaveLength(0);
    expect(await row(off.w.id)).toBeNull();
    expect(await row(on.w.id)).toBeNull();
  });

  it("is refused for a Member, a Guest and an Access Key, who cannot replace, remove or switch off either", async () => {
    const { w, owner } = await owned();
    await saveModelKey(owner, input(), fakeProvider().fetchImpl);
    const member = w.actor(await w.person("member"), "member");
    const guest = w.actor(await w.person("guest"), "guest");
    const viaKey = { ...owner, viaKey: true as const };
    const p = fakeProvider();
    for (const who of [member, guest, viaKey]) {
      await expect(saveModelKey(who, input(), p.fetchImpl)).rejects.toThrow();
      await expect(replaceModelKey(who, input(KEY2), p.fetchImpl)).rejects.toThrow();
      await expect(removeModelKey(who)).rejects.toThrow();
      await expect(setModelKeyEnabled(who, false)).rejects.toThrow();
    }
    expect(p.calls).toHaveLength(0);
    expect(await row(w.id)).toMatchObject({ last_four: "wxyz", enabled: true });
    // A Member learns only that Ask Ziffr has a key in use, not its last four.
    expect(await modelKeyStatus(member)).toEqual({ canManage: false, active: true });
    expect(await modelKeyStatus(guest)).toEqual({ canManage: false, active: true });
  });

  it("does not save a key the provider refuses, says so in our own words and shows nothing of the provider's answer", async () => {
    const { w, owner } = await owned();
    const cases: [number, string][] = [[401, MODEL_KEY_WORDS.refused], [403, MODEL_KEY_WORDS.refused], [402, MODEL_KEY_WORDS.no_credit], [500, MODEL_KEY_WORDS.unavailable], [302, MODEL_KEY_WORDS.unavailable]];
    for (const [status, words] of cases) {
      const err = (await saveModelKey(owner, input(), fakeProvider(status).fetchImpl).catch((e) => e as Error)) as Error;
      expect(err.message).toBe(words);
      expect(err.message).not.toContain(PROVIDER_BODY);
      expect(await row(w.id)).toBeNull();
    }
    expect(MODEL_KEY_WORDS.refused).toBe("Your provider refused this key.");
    expect(MODEL_KEY_WORDS.no_credit).toBe("Your provider says this account is out of credit.");
    const credit = fakeProvider(400, '{"error":{"message":"Your credit balance is too low to access the API."}}');
    await expect(saveModelKey(owner, input(), credit.fetchImpl)).rejects.toThrow(MODEL_KEY_WORDS.no_credit);
    await expect(saveModelKey(owner, input(), fakeProvider(400).fetchImpl)).rejects.toThrow(MODEL_KEY_WORDS.unavailable);
    const down: ModelFetch = async () => { throw new Error(`connect failed with ${KEY1}`); };
    const err = (await saveModelKey(owner, input(), down).catch((e) => e as Error)) as Error;
    expect(err.message).toBe(MODEL_KEY_WORDS.unavailable);
    expect(await row(w.id)).toBeNull();
    expect(await auditRowsOf(w.id, "ask_ziffr.")).toEqual([]);
  });

  it("checks the key's shape before any call", async () => {
    const { owner } = await owned();
    const p = fakeProvider();
    await expect(saveModelKey(owner, input("not a key"), p.fetchImpl)).rejects.toThrow(MODEL_KEY_WORDS.shape);
    await expect(saveModelKey(owner, { provider: "https://evil.example", key: KEY1, privacyAcknowledged: true }, p.fetchImpl)).rejects.toThrow(/providers/);
    expect(p.calls).toHaveLength(0);
  });
});

describe("the call to the provider", () => {
  it("goes only to a provider's constant address: any other address fails and nothing is sent", async () => {
    const p = fakeProvider();
    for (const url of ["https://evil.example/v1/messages", "http://api.anthropic.com/v1/messages", `${MODEL_PROVIDERS.anthropic.address}?x=1`, "https://api.anthropic.com.evil.example/v1/messages"]) {
      await expect(providerRequest(url, { headers: { "x-api-key": KEY1 }, body: "{}" }, p.fetchImpl)).rejects.toThrow();
    }
    expect(p.calls).toHaveLength(0);
    await providerRequest(MODEL_PROVIDERS.anthropic.address, { headers: {}, body: "{}" }, p.fetchImpl);
    expect(p.calls.map((c) => c.url)).toEqual([MODEL_PROVIDERS.anthropic.address]);
    expect(p.calls[0].init.redirect).toBe("manual");
  });
  it("calls nothing for a key of the wrong shape", async () => {
    const p = fakeProvider();
    expect(await testModelKey("anthropic", "sk-wrong", p.fetchImpl)).toEqual({ result: "refused" });
    expect(p.calls).toHaveLength(0);
  });
});

describe("replacing, switching off and removing", () => {
  it("replaces the key, keeps the caps and the switch, and leaves no trace of the old key", async () => {
    const { w, owner } = await owned();
    await expect(replaceModelKey(owner, input(KEY2), fakeProvider().fetchImpl)).rejects.toThrow(/no key to replace/);
    await saveModelKey(owner, input(), fakeProvider().fetchImpl);
    await expect(saveModelKey(owner, input(KEY2), fakeProvider().fetchImpl)).rejects.toThrow(/already set/);
    await db().from("workspace_model_keys").update({ daily_cap_person: 5 }).eq("workspace_id", w.id).throwOnError();
    await replaceModelKey(owner, input(KEY2), fakeProvider().fetchImpl);
    const stored = await row(w.id);
    expect(stored).toMatchObject({ last_four: "qrst", daily_cap_person: 5 });
    expect((await openRows("workspace_model_keys", w.id, [stored!]))[0].model_key).toBe(KEY2);
    expect(JSON.stringify(stored)).not.toContain(KEY1);
    expect((await auditRowsOf(w.id, "ask_ziffr.")).map((e) => e.kind)).toEqual(["ask_ziffr.key_set", "ask_ziffr.key_replaced"]);
  });

  it("keeps Ask Ziffr switched off when the key is replaced, and cannot replace a key that was removed", async () => {
    const { w, owner } = await owned();
    await saveModelKey(owner, input(), fakeProvider().fetchImpl);
    await setModelKeyEnabled(owner, false);
    await replaceModelKey(owner, input(KEY2), fakeProvider().fetchImpl);
    expect(await row(w.id)).toMatchObject({ enabled: false, last_four: "qrst" });
    await removeModelKey(owner);
    await expect(replaceModelKey(owner, input(KEY2), fakeProvider().fetchImpl)).rejects.toThrow(/no key to replace/);
    expect(await row(w.id)).toBeNull();
  });

  it("switches off with one call and on again, and removes the key for good, also after the plan is gone", async () => {
    const { w, owner } = await owned();
    await saveModelKey(owner, input(), fakeProvider().fetchImpl);
    await setModelKeyEnabled(owner, false);
    expect(await modelKeyStatus(owner)).toMatchObject({ set: true, enabled: false, active: false });
    expect(await modelKeyStatus(w.actor(await w.person("member"), "member"))).toEqual({ canManage: false, active: false });
    await setModelKeyEnabled(owner, true);
    expect((await row(w.id))?.enabled).toBe(true);
    // The Workspace loses the plan: switching off and removing still work; switching on does not.
    await db().from("feature_access_sizes").delete().eq("size", size);
    await setModelKeyEnabled(owner, false);
    await expect(setModelKeyEnabled(owner, true)).rejects.toBeInstanceOf(FeatureUnavailable);
    await removeModelKey(owner);
    expect(await row(w.id)).toBeNull();
    expect(await modelKeyStatus(owner)).toEqual({ canManage: true, set: false, active: false, organisationKey: null });
    expect((await auditRowsOf(w.id, "ask_ziffr.")).map((e) => e.kind)).toEqual(["ask_ziffr.key_set", "ask_ziffr.disabled", "ask_ziffr.enabled", "ask_ziffr.disabled", "ask_ziffr.key_removed"]);
  });
});

describe("what goes with a person and with a Workspace", () => {
  it("deletes an erased person's questions, makes their counts anonymous and keeps the key", async () => {
    const { w, owner } = await owned();
    const ben = await w.person("member");
    await saveModelKey(owner, input(), fakeProvider().fetchImpl);
    await db().from("ask_log").insert({ id: randomUUID(), workspace_id: w.id, person_id: ben, words: "sealed-words-placeholder" }).throwOnError();
    await db().from("ask_usage_days").insert({ workspace_id: w.id, person_id: ben, day: "2027-01-05", provider: "anthropic", questions: 3, input_tokens: 900, output_tokens: 40 }).throwOnError();
    await w.dropMember(ben);
    await erasePerson({ personId: ben });
    expect((await db().from("ask_log").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    expect((await db().from("ask_usage_days").select("person_id, questions, input_tokens").eq("workspace_id", w.id)).data).toEqual([{ person_id: null, questions: 3, input_tokens: 900 }]);
    expect(await row(w.id)).toMatchObject({ last_four: "wxyz" });
  });

  it("goes with its Workspace", async () => {
    const { w, owner, ownerId } = await owned();
    await saveModelKey(owner, input(), fakeProvider().fetchImpl);
    await db().from("ask_log").insert({ id: randomUUID(), workspace_id: w.id, person_id: ownerId, words: "x" }).throwOnError();
    await db().from("ask_usage_days").insert({ workspace_id: w.id, person_id: ownerId, day: "2027-01-05", provider: "anthropic" }).throwOnError();
    await w.cleanup();
    for (const t of ["workspace_model_keys", "ask_log", "ask_usage_days"]) expect((await db().from(t).select("workspace_id").eq("workspace_id", w.id)).data).toEqual([]);
  });
});
