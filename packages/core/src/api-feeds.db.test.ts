// Creating, renaming and deleting Feeds for a program's key (GLOSSARY: Feed, Feed Key, Access Key; spec 0082, ticket #1733):
// only with the scope feeds:write, only a program's key of an Owner or Admin, only Feeds of the key's own Workspace, a Feed
// made without any key, and a delete that stops the Feed's keys and Submitter rows but keeps the values it sent.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type FeedActor, type KeyActor, type Scope } from "./actor";
import { createFeedWithKey, deleteFeedWithKey, FEED_HAS_NO_KEY, renameFeedWithKey } from "./api-feeds";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, listFeeds, submitFeedObservations } from "./feeds";
import { valuesOf, workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 41).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** A Workspace with an Owner, an Admin and a Member, and a key maker for programs' keys. */
async function setup() {
  const w = await workspace("Feed keys"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner");
  const adam = await w.person("admin");
  const mia = await w.person("member");
  const keyFor = async (person: string, role: "owner" | "admin", scopes: Scope[] = ["feeds:write"]) =>
    (await actorForSecret((await createAccessKey(w.actor(person, role), { name: "Program", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  return { w, sara, adam, mia, keyFor };
}

describe("createFeedWithKey", () => {
  it("makes a Feed owned by the key's creator, with no key, and says so", async () => {
    const { w, adam, keyFor } = await setup();
    const creator = await keyFor(adam, "admin");
    const made = await createFeedWithKey(creator, "  Shop   system ");
    // The Audit Log names the key, not the person alone.
    const { data: audit } = await db().from("audit_events").select("access_key_id").eq("workspace_id", w.id).eq("kind", "feed.created");
    expect(audit).toEqual([{ access_key_id: Number(creator.key.id) }]);
    expect(made).toEqual({ id: expect.stringMatching(/^feed-/), name: "Shop system", note: FEED_HAS_NO_KEY });
    const { data: feed } = await db().from("feeds").select("created_by, name, deleted_at").eq("person_id", made.id).single();
    expect(feed).toMatchObject({ created_by: adam, name: "Shop system", deleted_at: null });
    // No Feed Key, whatever the creator's key could do: a key never makes keys.
    const { data: keys } = await db().from("access_keys").select("id").eq("feed_id", made.id);
    expect(keys).toEqual([]);
    expect(await listFeeds(w.actor(adam, "admin"))).toMatchObject([{ id: made.id, name: "Shop system", keys: [] }]);
  });

  it("is refused for a key without the scope, a revoked key, a creator who is no longer an Owner or Admin, and a Member", async () => {
    const { w, adam, mia, keyFor } = await setup();
    await expect(createFeedWithKey(await keyFor(adam, "admin", ["metrics:read"]), "X")).rejects.toThrow(/feeds:write/);
    await expect(createAccessKey(w.actor(mia, "member"), { name: "x", scopes: ["feeds:write"], expiresOn: inDays(30) })).rejects.toThrow(/Owners and Admins/);
    const key = await keyFor(adam, "admin");
    await expect(createFeedWithKey({ ...key, role: "member" }, "X")).rejects.toThrow(Forbidden);
    // A key the database does not know as a live program key makes nothing.
    await expect(createFeedWithKey({ ...key, key: { ...key.key, id: "999999999" } }, "X")).rejects.toThrow(Forbidden);
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(key.key.id));
    await expect(createFeedWithKey(key, "X")).rejects.toThrow(Forbidden);
    expect(await listFeeds(w.actor(adam, "admin"))).toEqual([]);
  });

  it("refuses a missing, empty or oversized name", async () => {
    const { adam, keyFor } = await setup();
    const key = await keyFor(adam, "admin");
    await expect(createFeedWithKey(key, "   ")).rejects.toThrow(/name/);
    await expect(createFeedWithKey(key, undefined)).rejects.toThrow(/name/);
    await expect(createFeedWithKey(key, "x".repeat(201))).rejects.toThrow(/200 characters/);
  });
});

describe("renameFeedWithKey", () => {
  it("renames a Feed of the Workspace, and the person row its values show", async () => {
    const { w, adam, sara, keyFor } = await setup();
    const { id } = await createFeed(w.actor(sara, "owner"), "CRM");
    const key = await keyFor(adam, "admin");
    expect(await renameFeedWithKey(key, id, "HubSpot")).toEqual({ id, name: "HubSpot" });
    const { data: audit } = await db().from("audit_events").select("access_key_id").eq("workspace_id", w.id).eq("kind", "feed.renamed");
    expect(audit).toEqual([{ access_key_id: Number(key.key.id) }]);
    const { data: p } = await db().from("profiles").select("name").eq("id", id).single();
    expect(p!.name).toBe("HubSpot");
  });

  it("is not found for a Feed that is not there, is deleted, is another Workspace's or is no Feed's id; refused without the scope or role", async () => {
    const { w, adam, sara, keyFor } = await setup();
    const other = await workspace("Other feeds"); cleanups.push(async () => { forgetWorkspaceKey(other.id); await other.cleanup(); });
    const olga = await other.person("owner");
    const { id: foreign } = await createFeed(other.actor(olga, "owner"), "Theirs");
    const { id: gone } = await createFeed(w.actor(sara, "owner"), "Gone");
    const { id: mine } = await createFeed(w.actor(sara, "owner"), "Mine");
    const key = await keyFor(adam, "admin");
    await deleteFeedWithKey(key, gone);
    for (const id of [foreign, gone, "feed-00000000-0000-0000-0000-000000000000", sara, "feed-x", 5, null]) {
      await expect(renameFeedWithKey(key, id, "Nope")).rejects.toThrow(Forbidden);
    }
    const { data: theirs } = await db().from("feeds").select("name").eq("person_id", foreign).single();
    expect(theirs!.name).toBe("Theirs");
    await expect(renameFeedWithKey(await keyFor(adam, "admin", ["metrics:read"]), mine, "X")).rejects.toThrow(/feeds:write/);
    await expect(renameFeedWithKey({ ...key, role: "member" }, mine, "X")).rejects.toThrow(Forbidden);
    await expect(renameFeedWithKey(key, mine, "   ")).rejects.toThrow(/name/);
  });
});

describe("deleteFeedWithKey", () => {
  it("stops the Feed's keys at once, ends its Submitter rows and keeps the values it sent", async () => {
    const { w, sara, adam, keyFor } = await setup();
    const m = await w.metric(sara, { name: "Orders" });
    const { id } = await createFeed(w.actor(sara, "owner"), "CRM");
    await addFeedToMetric(w.actor(sara, "owner"), m.id, id);
    const { secret } = await createFeedKey(w.actor(sara, "owner"), id, { name: "Nightly", expiresOn: inDays(30) });
    const feed = (await actorForSecret(secret)) as FeedActor;
    expect(await submitFeedObservations(feed, [{ metric: m.slug, value: 5 }])).toMatchObject([{ status: "recorded" }]);
    const key = await keyFor(adam, "admin");
    expect(await deleteFeedWithKey(key, id)).toEqual({ removed: id });
    const { data: audit } = await db().from("audit_events").select("access_key_id").eq("workspace_id", w.id).eq("kind", "feed.deleted");
    expect(audit).toEqual([{ access_key_id: Number(key.key.id) }]);
    expect(await actorForSecret(secret)).toBeNull();
    const { data: tokens } = await db().from("tokens").select("id").eq("workspace_id", w.id).eq("submitter_id", id);
    expect(tokens).toEqual([]);
    expect(await valuesOf(m.id)).toMatchObject([{ value: 5, submitter_id: id }]);
    expect(await listFeeds(w.actor(sara, "owner"))).toEqual([]);
    // Deleted twice is not found.
    await expect(deleteFeedWithKey(await keyFor(adam, "admin"), id)).rejects.toThrow(Forbidden);
  });

  it("is refused without the scope, for a Member, and for another Workspace's Feed, which stays", async () => {
    const { adam, keyFor } = await setup();
    const other = await workspace("Other feeds 2"); cleanups.push(async () => { forgetWorkspaceKey(other.id); await other.cleanup(); });
    const olga = await other.person("owner");
    const { id: foreign } = await createFeed(other.actor(olga, "owner"), "Theirs");
    const key = await keyFor(adam, "admin");
    await expect(deleteFeedWithKey(await keyFor(adam, "admin", ["metrics:read"]), foreign)).rejects.toThrow(/feeds:write/);
    await expect(deleteFeedWithKey({ ...key, role: "member" }, foreign)).rejects.toThrow(Forbidden);
    await expect(deleteFeedWithKey(key, foreign)).rejects.toThrow(Forbidden);
    expect(await listFeeds(other.actor(olga, "owner"))).toMatchObject([{ id: foreign }]);
  });
});

describe("feeds:write", () => {
  it("is never an assistant's: the database refuses the scope in an assistant's row", async () => {
    const { w, sara } = await setup();
    // A registered client, so the only thing that can refuse the row is the scope.
    const client = `zc_${"c".repeat(22)}`;
    await db().from("oauth_clients").upsert({ id: client, name: "Test", redirect_uris: ["https://example.com/cb"] });
    const insert = async (scopes: string[], prefix: string) => (await db().from("access_keys").insert({ workspace_id: w.id, created_by: sara, name: "Assistant", kind: "assistant", oauth_client_id: client, scopes, expires_on: inDays(30), prefix, secret_hash: prefix.padEnd(64, "0") }).select("id")).error?.message ?? null;
    expect(await insert(["metrics:read"], "cc0000000001")).toBeNull();
    expect(await insert(["feeds:write"], "cc0000000002")).toMatch(/access_keys_assistant_never_approves/);
    cleanups.push(async () => { await db().from("access_keys").delete().eq("workspace_id", w.id); await db().from("oauth_clients").delete().eq("id", client); });
  });
});
