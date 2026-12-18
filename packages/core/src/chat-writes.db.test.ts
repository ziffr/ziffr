// Chat writes (spec 0123, ticket 6; GLOSSARY: Chat writes): off by default, set by an Owner or Admin only, and the real check that stops a
// Chat Proposal from being confirmed. The caps themselves are counted in chat-proposals.db.test.ts.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { setChatWrites, chatWritesRefusal, modelKeyStatus, setModelKeyEnabled } from "./model-key";
import { askUsageLast30Days } from "./ask-usage";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";

const cleanups: (() => Promise<void>)[] = [];
const saved: Record<string, string | undefined> = {};
// Ziffr Cloud on, so the plan counts (without it every feature is on).
beforeEach(() => {
  for (const [k, v] of Object.entries({ ZIFFR_SECRETS_KEY: Buffer.alloc(32, 7).toString("base64"), ZIFFR_CLOUD_KEY: "k".repeat(40) })) { saved[k] = process.env[k]; process.env[k] = v; }
});
afterEach(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  for (const c of cleanups.splice(0)) await c(); });

const CLOUD = { cloud: true } as const;
async function setup(opts: { plan?: boolean; key?: boolean } = {}) {
  const { plan = true, key = true } = opts;
  const w = await workspace("ChatWrites"); cleanups.push(w.cleanup);
  const ownerId = await w.person("owner");
  const size = `cw ${w.id.slice(0, 8)}`;
  cleanups.push(async () => { await db().from("feature_access_sizes").delete().eq("size", size); });
  if (plan) {
    await setCloudFeatureSize(CLOUD, { size, values: { ask_with_own_key: true } });
    await setCloudFeatureAccount(CLOUD, { account: ownerId, size, overrides: [] });
  }
  if (key) await db().from("workspace_model_keys").insert({ workspace_id: w.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd", privacy_ack_at: new Date().toISOString() });
  return { w, owner: w.actor(ownerId), member: w.actor(await w.person("member"), "member"), size };
}

describe("Chat writes", () => {
  it("are off by default even where Ask Ziffr is on, and say so in plain words", async () => {
    const { owner } = await setup();
    expect(await modelKeyStatus(owner)).toMatchObject({ enabled: true, chatWrites: false });
    expect(await chatWritesRefusal(owner)).toMatch(/switched off/);
  });

  it("are switched on and off by an Owner, with the Audit Log, and refused for a Member or an Access Key", async () => {
    const { w, owner, member } = await setup();
    await setChatWrites(owner, true);
    expect(await chatWritesRefusal(owner)).toBeNull();
    await setChatWrites(owner, false);
    expect(await chatWritesRefusal(owner)).not.toBeNull();
    expect((await auditRowsOf(w.id, "ask_ziffr.chat_writes")).map((e) => e.kind)).toEqual(["ask_ziffr.chat_writes_on", "ask_ziffr.chat_writes_off"]);
    await expect(setChatWrites(member, true)).rejects.toThrow();
    await expect(setChatWrites({ ...owner, viaKey: true as const }, true)).rejects.toThrow();
    await expect(setChatWrites(owner, "yes" as unknown as boolean)).rejects.toThrow();
  });

  it("stop where Ask Ziffr is switched off for the Workspace, and cannot be switched on then", async () => {
    const { owner } = await setup();
    await setChatWrites(owner, true);
    await setModelKeyEnabled(owner, false);
    expect(await chatWritesRefusal(owner)).not.toBeNull();
    await expect(setChatWrites(owner, true)).rejects.toThrow(/Ask Ziffr on first/);
  });

  it("need a key and the plan: without a key they cannot be switched on, without the plan they read as off", async () => {
    const noKey = await setup({ key: false });
    await expect(setChatWrites(noKey.owner, true)).rejects.toThrow(/no key/);
    expect(await chatWritesRefusal(noKey.owner)).not.toBeNull();
    const { w, owner, size } = await setup();
    await setChatWrites(owner, true);
    await db().from("feature_access_sizes").delete().eq("size", size);
    expect(await chatWritesRefusal(owner)).not.toBeNull();
    // Switching off always works, also without the plan.
    await setChatWrites(owner, false);
    expect((await db().from("workspace_model_keys").select("chat_writes").eq("workspace_id", w.id).single()).data?.chat_writes).toBe(false);
  });
});

describe("usage of prepared changes", () => {
  it("lists proposals and values by day for an Owner, with the name of a person who left as such", async () => {
    const { w, owner } = await setup();
    const leaver = await w.person("member");
    await db().from("ask_usage_days").insert({ workspace_id: w.id, person_id: leaver, day: new Date().toISOString().slice(0, 10), provider: "anthropic", proposals: 2, writes: 5 });
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", leaver);
    const rows = await askUsageLast30Days(owner);
    expect(rows).toEqual([expect.objectContaining({ person: "A person who left", proposals: 2, writes: 5 })]);
  });
});
