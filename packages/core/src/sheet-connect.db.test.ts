// "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Feed, Feed Key, Metric), against
// the database: what is offered, what the file holds and who gets none.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { addFeedToMetric, createFeed } from "./feeds";
import type { Actor } from "./actor";
import { connectSheet, sheetConnectState, type SheetTool } from "./sheet-connect";
import { workspace } from "./test/db-fixtures";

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
