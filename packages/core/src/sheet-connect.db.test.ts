// "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Feed, Feed Key, Metric), against
// the database: what is offered, what the file holds and who gets none.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey } from "./feeds";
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
    const { data } = await db().from("access_keys").select("name, revoked_at").eq("workspace_id", w.me.workspaceId).order("id");
    const name = `Google Sheet page, ${await workspaceToday(w.me.workspaceId)}`;
    expect(data!.map((k) => [k.name, !!k.revoked_at])).toEqual([[name, true], ["By hand", false], [name, false]]);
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
});
