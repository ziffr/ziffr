// Renaming and merging Tags for a program's key (GLOSSARY: Tag, Access Key; spec 0082, ticket #1734): only with the scope
// tags:write, only a program's key of an Owner or Admin, only Tags the creator sees (a Tag seen nowhere is not found), and
// an answer that says nothing about Metrics they do not see.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { mergeTagsWithKey, renameTagWithKey } from "./api-tags";
import { db } from "./db";
import { visibleTags } from "./tag-sight";
import { addMetricTags } from "./tags";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 39).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Sara (Owner) has a private Metric Adam (Admin) cannot see; Adam has two Metrics of his own. */
async function setup() {
  const w = await workspace("Tag keys"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner");
  const adam = await w.person("admin");
  const mia = await w.person("member");
  const privateM = await w.metric(sara, { name: "Private" });
  const adams1 = await w.metric(adam, { name: "Adam one" });
  const adams2 = await w.metric(adam, { name: "Adam two" });
  const as = { sara: w.actor(sara, "owner"), adam: w.actor(adam, "admin"), mia: w.actor(mia, "member") };
  await addMetricTags(as.adam, adams1.id, ["Alpha", "Beta"]);
  await addMetricTags(as.adam, adams2.id, ["Alpha"]);
  await addMetricTags(as.sara, privateM.id, ["Alpha", "Secret"]);
  const keyFor = async (person: string, role: "owner" | "admin", scopes: Scope[] = ["metrics:read", "tags:write"]) =>
    (await actorForSecret((await createAccessKey(w.actor(person, role), { name: "Program", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  const namesOf = async (a: typeof as.sara) => (await visibleTags(a)).map((t) => t.name).sort();
  return { w, sara, adam, mia, as, privateM, adams1, adams2, keyFor, namesOf };
}

describe("renameTagWithKey", () => {
  it("renames a Tag the creator sees, for the whole Workspace, whatever the capitals typed", async () => {
    const { as, adam, keyFor, namesOf } = await setup();
    const key = await keyFor(adam, "admin");
    expect(await renameTagWithKey(key, "  alpha ", "Gamma")).toEqual({ name: "Gamma" });
    expect(await namesOf(as.adam)).toEqual(["Beta", "Gamma"]);
    // Sara's private Metric carries the renamed Tag too.
    expect(await namesOf(as.sara)).toEqual(["Gamma", "Secret"]);
  });

  it("is refused for a key without the scope, a revoked key, a creator who is no longer an Owner or Admin, and a Member's request", async () => {
    const { w, adam, mia, sara, keyFor } = await setup();
    await expect(renameTagWithKey(await keyFor(adam, "admin", ["metrics:read"]), "Alpha", "Gamma")).rejects.toThrow(/tags:write/);
    await expect(createAccessKey(w.actor(mia, "member"), { name: "x", scopes: ["tags:write"], expiresOn: inDays(30) })).rejects.toThrow(/Owners and Admins/);
    const key = await keyFor(sara, "owner");
    await expect(renameTagWithKey({ ...key, role: "member" }, "Alpha", "Gamma")).rejects.toThrow(Forbidden);
    // A key the database does not know as a live program key reads nothing.
    await expect(renameTagWithKey({ ...key, key: { ...key.key, id: "999999999" } }, "Alpha", "Gamma")).rejects.toThrow(Forbidden);
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(key.key.id));
    await expect(renameTagWithKey(key, "Alpha", "Gamma")).rejects.toThrow(Forbidden);
  });

  it("does not find a Tag the creator does not see, or one that does not exist, and says the same of both", async () => {
    const { adam, keyFor } = await setup();
    const key = await keyFor(adam, "admin");
    const hidden = await renameTagWithKey(key, "Secret", "Open").catch((e) => e);
    const missing = await renameTagWithKey(key, "Nothing", "Open").catch((e) => e);
    expect(hidden).toBeInstanceOf(Forbidden);
    expect(missing).toBeInstanceOf(Forbidden);
    expect(hidden.message).toBe(missing.message);
  });

  it("refuses words that are no Tag's, and a word another Tag the creator sees has, in words", async () => {
    const { adam, keyFor } = await setup();
    const key = await keyFor(adam, "admin");
    await expect(renameTagWithKey(key, "Alpha", "Beta")).rejects.toThrow(/Merge the two instead/);
    await expect(renameTagWithKey(key, "Alpha", "a,b")).rejects.toThrow(Refused);
    await expect(renameTagWithKey(key, "Alpha", "x".repeat(101))).rejects.toThrow(Refused);
    await expect(renameTagWithKey(key, "x".repeat(101), "Fine")).rejects.toThrow(Refused);
    await expect(renameTagWithKey(key, 7, "Fine")).rejects.toThrow(Refused);
    await expect(renameTagWithKey(key, "Alpha", null)).rejects.toThrow(Refused);
  });
});

describe("tags:write", () => {
  it("is never an assistant's: the database refuses the scope in an assistant's row", async () => {
    const { w, sara } = await setup();
    // A registered client, so the only thing that can refuse the row is the scope.
    const client = `zc_${"b".repeat(22)}`;
    await db().from("oauth_clients").upsert({ id: client, name: "Test", redirect_uris: ["https://example.com/cb"] });
    const insert = async (scopes: string[], prefix: string) => (await db().from("access_keys").insert({ workspace_id: w.id, created_by: sara, name: "Assistant", kind: "assistant", oauth_client_id: client, scopes, expires_on: inDays(30), prefix, secret_hash: prefix.padEnd(64, "0") }).select("id")).error?.message ?? null;
    expect(await insert(["metrics:read"], "bb0000000001")).toBeNull();
    expect(await insert(["tags:write"], "bb0000000002")).toMatch(/access_keys_assistant_never_approves/);
    cleanups.push(async () => { await db().from("access_keys").delete().eq("workspace_id", w.id); await db().from("oauth_clients").delete().eq("id", client); });
  });
});

describe("mergeTagsWithKey", () => {
  it("merges two Tags the creator sees, moves Metrics they cannot see too, and counts only those they see", async () => {
    const { as, adam, keyFor, namesOf, privateM } = await setup();
    await addMetricTags(as.sara, privateM.id, ["Beta"]);
    const key = await keyFor(adam, "admin");
    expect(await mergeTagsWithKey(key, "alpha", "Beta")).toEqual({ from: "Alpha", into: "Beta", metrics: 2 });
    expect(await namesOf(as.adam)).toEqual(["Beta"]);
    expect(await namesOf(as.sara)).toEqual(["Beta", "Secret"]);
  });

  it("is refused without the scope or the role, for the same Tag twice, and for a Tag that is not seen", async () => {
    const { adam, keyFor } = await setup();
    await expect(mergeTagsWithKey(await keyFor(adam, "admin", ["metrics:read"]), "Alpha", "Beta")).rejects.toThrow(/tags:write/);
    const key = await keyFor(adam, "admin");
    await expect(mergeTagsWithKey({ ...key, role: "member" }, "Alpha", "Beta")).rejects.toThrow(Forbidden);
    await expect(mergeTagsWithKey(key, "Alpha", " alpha")).rejects.toThrow(/two different Tags/);
    const hidden = await mergeTagsWithKey(key, "Alpha", "Secret").catch((e) => e);
    const missing = await mergeTagsWithKey(key, "Alpha", "Nothing").catch((e) => e);
    expect(hidden).toBeInstanceOf(Forbidden);
    expect(hidden.message).toBe(missing.message);
    await expect(mergeTagsWithKey(key, "Nothing", "Alpha")).rejects.toThrow(Forbidden);
    await expect(mergeTagsWithKey(key, "Alpha", 3)).rejects.toThrow(Refused);
  });
});
