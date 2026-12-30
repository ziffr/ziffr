// "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Feed, Feed Key, Metric), against
// the database: what is offered, what the file holds and who gets none.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, deleteFeed } from "./feeds";
import type { Actor } from "./actor";
import { connectSheet, sheetConnectState, type SheetTool } from "./sheet-connect";
import { workspace } from "./test/db-fixtures";
import { workspaceToday } from "./workspace-clock";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

const LINKS = { excel: "https://contoso.sharepoint.com/:x:/s/finance/abc", google: "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit" };
const setUp = async () => {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  return { ...w, owner, me: w.actor(owner) };
};
const download = (actor: Actor, tool: SheetTool, numbers: unknown, link: string = LINKS[tool]) => connectSheet(actor, tool, numbers, link, "https://ziffr.example.com");
/** Who sends what, the keys and the Workspace's connections. */
const stored = async (actor: Actor) => {
  const [tokens, keys, connections] = await Promise.all([
    db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", actor.workspaceId).order("metric_id").throwOnError(),
    db().from("access_keys").select("id, revoked_at").eq("workspace_id", actor.workspaceId).order("id").throwOnError(),
    db().from("sheet_connections").select("tool, feed_id").eq("workspace_id", actor.workspaceId).order("tool").throwOnError(),
  ]);
  return { tokens: tokens.data!, keys: keys.data!, connections: connections.data! };
};
const feeds = async (actor: Actor) => (await db().from("feeds").select("person_id").eq("workspace_id", actor.workspaceId)).data ?? [];

describe("connecting a spreadsheet", () => {
  it("offers the Metrics, makes one Feed for the ticked ones and puts its key into the file", async () => {
    const w = await setUp();
    const revenue = await w.metric(w.owner, { name: "Revenue" });
    const orders = await w.metric(w.owner, { name: "Open orders" });
    expect((await sheetConnectState(w.me, "google")).numbers.map((n) => [n.name, n.ticked])).toEqual([["Open orders", false], ["Revenue", false]]);
    const file = await download(w.me, "google", [Number(revenue.id)]);
    expect(file.fileName).toBe("ziffr-google-sheet.json");
    expect(file.workflow).toContain("Bearer ");
    const state = await sheetConnectState(w.me, "google");
    expect(state.numbers[0]).toMatchObject({ name: "Revenue", ticked: true });
    expect(state.connected).toMatchObject({ feedId: file.feedId, arrived: false });
    // A second download keeps the Feed and drops what is no longer ticked.
    expect((await download(w.me, "google", [Number(orders.id)])).feedId).toBe(file.feedId);
    expect((await sheetConnectState(w.me, "google")).numbers.filter((n) => n.ticked).map((n) => n.name)).toEqual(["Open orders"]);
  });

  it("neither names nor sends another person's unshared Metric", async () => {
    const w = await setUp();
    const hidden = await w.metric(w.owner, { name: "Hidden figure" });
    const adminId = await w.person("admin");
    const admin = w.actor(adminId, "admin");
    expect(JSON.stringify(await sheetConnectState(admin, "google"))).not.toContain("Hidden figure");
    await expect(download(admin, "google", [Number(hidden.id)])).rejects.toThrow();
  });

  it("hands no key to someone who may not change a Metric added to the Feed by hand", async () => {
    const w = await setUp();
    const revenue = await w.metric(w.owner, { name: "Revenue" });
    const feed = await createFeed(w.me, "Google Sheet", "state");
    await db().from("sheet_connections").insert({ workspace_id: w.me.workspaceId, tool: "google", feed_id: feed.id });
    const adminId = await w.person("admin");
    const admin = w.actor(adminId, "admin");
    const theirs = await w.metric(adminId, { name: "Theirs" });
    await addFeedToMetric(admin, Number(theirs.id), feed.id);
    await expect(download(w.me, "google", [Number(revenue.id)])).rejects.toThrow(/may not change/);
  });

  it("ends the key of an earlier download, keeps a key made by hand and names the new one with the day", async () => {
    const w = await setUp();
    const revenue = Number((await w.metric(w.owner, { name: "Revenue" })).id);
    const { feedId } = await download(w.me, "google", [revenue]);
    await createFeedKey(w.me, feedId, { name: "By hand", expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    await download(w.me, "google", [revenue]);
    const { data } = await db().from("access_keys").select("name, revoked_at, sheet_tool").eq("workspace_id", w.me.workspaceId).order("id");
    const name = `Google Sheet page, ${await workspaceToday(w.me.workspaceId)}`;
    expect(data!.map((k) => [k.name, !!k.revoked_at, k.sheet_tool])).toEqual([[name, true, "google"], ["By hand", false, null], [name, false, "google"]]);
  });

  it("changes nothing when the download fails", async () => {
    const w = await setUp();
    const revenue = Number((await w.metric(w.owner, { name: "Revenue" })).id);
    const odd = Number((await w.metric(w.owner, { name: "Odd" })).id);
    const { feedId } = await download(w.me, "google", [revenue]);
    // An address the templates refuse: the download fails after the page's own checks.
    await db().from("metrics").update({ slug: `odd-${"x".repeat(120)}` }).eq("id", odd).throwOnError();
    const before = await stored(w.me);
    await expect(download(w.me, "google", [odd])).rejects.toThrow(/too long or odd/);
    expect(await stored(w.me)).toEqual(before);
    expect((await sheetConnectState(w.me, "google")).connected?.feedId).toBe(feedId);
  });

  it("leaves a key made by hand alone, even one named like the pages' keys", async () => {
    const w = await setUp();
    const revenue = Number((await w.metric(w.owner, { name: "Revenue" })).id);
    const feed = await createFeed(w.me, "My Feed", "state");
    const name = `Google Sheet page, ${await workspaceToday(w.me.workspaceId)}`;
    const hand = await createFeedKey(w.me, feed.id, { name, expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    await connectSheet(w.me, "google", [revenue], LINKS.google, "https://ziffr.example.com", "https://ziffr.example.com", "", feed.id);
    await connectSheet(w.me, "google", [revenue], LINKS.google, "https://ziffr.example.com", "https://ziffr.example.com", "", feed.id);
    const { data } = await db().from("access_keys").select("id, revoked_at").eq("feed_id", feed.id).order("id");
    expect(data!.map((k) => !!k.revoked_at)).toEqual([false, true, false]);
    expect(data![0].id).toBe(hand.id);
  });

  it("counts an archived Metric the person may not change", async () => {
    const w = await setUp();
    const revenue = await w.metric(w.owner, { name: "Revenue" });
    const feed = await createFeed(w.me, "Google Sheet", "state");
    await db().from("sheet_connections").insert({ workspace_id: w.me.workspaceId, tool: "google", feed_id: feed.id });
    const adminId = await w.person("admin");
    const theirs = await w.metric(adminId, { name: "Theirs" });
    await addFeedToMetric(w.actor(adminId, "admin"), Number(theirs.id), feed.id);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", theirs.id);
    await expect(download(w.me, "google", [Number(revenue.id)])).rejects.toThrow(/may not change/);
  });

  it("is refused once the trial has ended", async () => {
    const w = await setUp();
    const mine = Number((await w.metric(w.owner, { name: "Mine" })).id);
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", w.me.workspaceId);
    await expect(download(w.me, "google", [mine])).rejects.toThrow(/trial has ended/);
    expect(await feeds(w.me)).toEqual([]);
  });

  it("refuses a wrong link or number, members and keys, and makes nothing", async () => {
    const w = await setUp();
    const other = await setUp();
    const mine = Number((await w.metric(w.owner, { name: "Mine" })).id);
    const theirs = Number((await other.metric(other.owner, { name: "Secret" })).id);
    const member = w.actor(await w.person("member"), "member");
    for (const bad of [[], [theirs], ["1"], "all"]) await expect(download(w.me, "excel", bad)).rejects.toThrow();
    await expect(download(w.me, "excel", [mine], "https://evil.example/x")).rejects.toThrow();
    await expect(download(member, "excel", [mine])).rejects.toThrow();
    await expect(download({ ...w.me, key: { id: 1 } as never }, "excel", [mine])).rejects.toThrow();
    await expect(sheetConnectState(member, "excel")).rejects.toThrow();
    expect(await feeds(w.me)).toEqual([]);
  });

  describe("opened for a Feed the person made", () => {
    const connect = (actor: Actor, numbers: unknown, feed: unknown) => connectSheet(actor, "google", numbers, LINKS.google, "https://ziffr.example.com", "https://ziffr.example.com", "", feed);
    const fedIds = async (actor: Actor, feedId: string) => ((await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", feedId).is("stands_in_for", null)).data ?? []).map((t) => Number(t.metric_id)).sort((a, b) => a - b);

    it("uses that Feed, ticks what it sends and keeps its other keys", async () => {
      const w = await setUp();
      const revenue = Number((await w.metric(w.owner, { name: "Revenue" })).id);
      const orders = Number((await w.metric(w.owner, { name: "Orders" })).id);
      const archived = Number((await w.metric(w.owner, { name: "Old" })).id);
      const feed = await createFeed(w.me, "My Feed", "state");
      await addFeedToMetric(w.me, revenue, feed.id);
      await addFeedToMetric(w.me, archived, feed.id);
      await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", archived);
      await createFeedKey(w.me, feed.id, { name: "By hand", expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
      const state = await sheetConnectState(w.me, "google", feed.id);
      expect(state.numbers.map((n) => [n.name, n.ticked])).toEqual([["Revenue", true], ["Orders", false]]);
      expect(state.connected).toBeNull();
      expect((await connect(w.me, [orders], feed.id)).feedId).toBe(feed.id);
      expect(await feeds(w.me)).toHaveLength(1);
      expect(await fedIds(w.me, feed.id)).toEqual([orders, archived].sort((a, b) => a - b));
      // The file's key is not used yet, whatever the Feed received before.
      await db().from("feeds").update({ last_call_outcome: "changed" }).eq("person_id", feed.id);
      expect((await sheetConnectState(w.me, "google", feed.id)).connected).toMatchObject({ feedId: feed.id, arrived: false });
      await connect(w.me, [orders], feed.id);
      const { data } = await db().from("access_keys").select("name, revoked_at").eq("feed_id", feed.id).order("id");
      expect(data!.map((k) => [k.name === "By hand", !!k.revoked_at])).toEqual([[true, false], [false, true], [false, false]]);
    });

    it("leaves the Workspace's own connection as it is", async () => {
      const w = await setUp();
      const revenue = Number((await w.metric(w.owner, { name: "Revenue" })).id);
      const orders = Number((await w.metric(w.owner, { name: "Orders" })).id);
      const own = await download(w.me, "google", [revenue]);
      const other = await createFeed(w.me, "Other", "state");
      const before = await stored(w.me);
      expect((await connect(w.me, [orders], other.id)).feedId).toBe(other.id);
      const after = await stored(w.me);
      expect(after.connections).toEqual(before.connections);
      expect(await fedIds(w.me, own.feedId)).toEqual([revenue]);
      expect(after.keys.slice(0, before.keys.length)).toEqual(before.keys);
      expect(before.tokens.every((t) => after.tokens.some((a) => a.metric_id === t.metric_id && a.submitter_id === t.submitter_id))).toBe(true);
      expect((await sheetConnectState(w.me, "google")).connected?.feedId).toBe(own.feedId);
      await db().from("access_keys").update({ last_used_at: new Date().toISOString() }).eq("feed_id", other.id).throwOnError();
      await db().from("feeds").update({ last_call_outcome: "changed" }).eq("person_id", other.id).throwOnError();
      expect((await sheetConnectState(w.me, "google", other.id)).connected).toMatchObject({ feedId: other.id, arrived: true });
    });

    it("refuses another Workspace's, a deleted or a made-up Feed and changes nothing", async () => {
      const w = await setUp();
      const other = await setUp();
      const mine = Number((await w.metric(w.owner, { name: "Mine" })).id);
      const theirs = await createFeed(other.me, "Theirs", "state");
      const gone = await createFeed(w.me, "Gone", "state");
      await deleteFeed(w.me, gone.id);
      for (const bad of [theirs.id, gone.id, "feed-nothing", "", 7, [theirs.id]]) {
        await expect(connect(w.me, [mine], bad)).rejects.toThrow(/Feed/);
        await expect(sheetConnectState(w.me, "google", bad)).rejects.toThrow(/Feed/);
      }
      expect(await fedIds(other.me, theirs.id)).toEqual([]);
      expect((await db().from("sheet_connections").select("tool").eq("workspace_id", w.me.workspaceId)).data).toEqual([]);
      expect((await db().from("access_keys").select("id").eq("workspace_id", w.me.workspaceId)).data).toEqual([]);
    });

    it("refuses a Feed with a Metric the person may not change, and a member", async () => {
      const w = await setUp();
      const revenue = Number((await w.metric(w.owner, { name: "Revenue" })).id);
      const adminId = await w.person("admin");
      const admin = w.actor(adminId, "admin");
      const theirs = Number((await w.metric(adminId, { name: "Theirs" })).id);
      const feed = await createFeed(admin, "Admin's Feed", "state");
      await addFeedToMetric(admin, theirs, feed.id);
      await expect(connect(w.me, [revenue], feed.id)).rejects.toThrow(/may not change/);
      await expect(sheetConnectState(w.me, "google", feed.id)).rejects.toThrow(/may not change/);
      expect(await fedIds(w.me, feed.id)).toEqual([theirs]);
      const member = w.actor(await w.person("member"), "member");
      await expect(connect(member, [revenue], feed.id)).rejects.toThrow();
      await expect(sheetConnectState(member, "google", feed.id)).rejects.toThrow();
    });
  });
});
