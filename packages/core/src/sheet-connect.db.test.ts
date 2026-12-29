// The "Connect your Google Sheet" and "Connect your Excel workbook" operations (spec 0145; GLOSSARY: Starter Kit, Feed,
// Feed Key) against the local database: what is made, what is taken from the browser and who may do it.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { addFeedToMetric } from "./feeds";
import { installIncludedPack } from "./included-packs";
import { installedForSetup } from "./pack-setup-install";
import type { Actor } from "./actor";
import { connectSheet, saveSheetNumbers, sheetConnectState, type SheetTool } from "./sheet-connect";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function owner() {
  const w = await workspace(); cleanups.push(w.cleanup);
  return { w, actor: w.actor(await w.person("owner")) };
}
const LINKS: Record<SheetTool, string> = {
  google: "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit",
  excel: "https://contoso.sharepoint.com/:x:/s/Finance/EaBcDeFg?e=1",
};
const download = (actor: Actor, tool: SheetTool, numbers: unknown, install: number | null = null, link: string = LINKS[tool]) =>
  connectSheet(actor, tool, install, numbers, link, "https://ziffr.example.com");
const own = (name: string, cells: Record<string, string>) => ({ id: "new", name, period: "month", cells });
const count = async (workspaceId: string) => (await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId)).count;

describe("connecting a spreadsheet", () => {
  it("makes numbers of one's own and the Feed, keeps their places", async () => {
    const { actor } = await owner();
    expect((await sheetConnectState(actor, "google")).connected).toBeNull();
    await saveSheetNumbers(actor, "google", null, [own("Revenue", { cell: "'P&L 2026'!c4" }), own("New customers", { dates: "Plan!B3:M3", values: "Plan!B7:M7" })]);
    const state = await sheetConnectState(actor, "google");
    expect(state.numbers.map((n) => [n.name, n.sending, n.cells])).toEqual([
      ["Revenue", true, { cell: "'P&L 2026'!C4" }],
      ["New customers", true, { dates: "Plan!B3:M3", values: "Plan!B7:M7" }],
    ]);
    expect(state.connected).toMatchObject({ arrived: false, refused: false });
    const file = await download(actor, "google", state.numbers.map((n) => ({ id: n.id, cells: n.cells })));
    expect(file.workflow).toContain("'P&L 2026'!C4");
    expect(file.fileName).toBe("ziffr-google-sheet.json");
    expect(file.workflow).toContain("1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789");

    // Saving again: the same Metrics and Feed; an unticked number is no longer sent.
    await saveSheetNumbers(actor, "google", null, [{ id: state.numbers[0].id, cells: { cell: "Summary!F17" } }]);
    const again = await sheetConnectState(actor, "google");
    expect(again.numbers.map((n) => n.name)).toEqual(["Revenue"]);
    expect(again.connected!.feedId).toBe(state.connected!.feedId);
    expect(await count(actor.workspaceId)).toBe(2);
    // The unticked number's Token is gone, so the key can no longer write it.
    const { data: tokens } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", again.connected!.feedId);
    expect(tokens!.map((x) => `m:${x.metric_id}`)).toEqual([state.numbers[0].id]);
  });

  it("neither names nor hands out another person's unshared Metric", async () => {
    const { w, actor } = await owner();
    const admin = w.actor(await w.person("admin"), "admin");
    const install = await installIncludedPack(actor, "ziffr/finance");
    await saveSheetNumbers(actor, "google", null, [own("Private figure", { cell: "S!A1" })]);
    const first = (await sheetConnectState(actor, "google")).numbers.find((n) => n.id.startsWith("k:"))!;
    await w.metric(actor.personId, { name: "Hidden kit figure", from_catalog_id: (await installedForSetup(actor, install)).entries.get(first.id.slice(2))!.id });

    const theirs = await sheetConnectState(admin, "google");
    expect(JSON.stringify(theirs)).not.toContain("Private figure");
    expect(JSON.stringify(theirs)).not.toContain("Hidden kit figure");
    expect(theirs.connected).toBeNull();
    await expect(download(admin, "google", [own("Mine", { cell: "S!A2" })])).rejects.toThrow(/may not change/);
    await expect(saveSheetNumbers(admin, "google", null, [own("Mine", { cell: "S!A2" })])).rejects.toThrow(/may not change/);
  });

  it("hands no key to someone who may not change a Metric added to the Feed by hand", async () => {
    const { w, actor } = await owner();
    await saveSheetNumbers(actor, "google", null, [own("Revenue", { cell: "S!A1" })]);
    const feedId = (await sheetConnectState(actor, "google")).connected!.feedId;
    const admin = w.actor(await w.person("admin"), "admin");
    await addFeedToMetric(admin, (await w.metric(admin.personId, { name: "Theirs" })).id, feedId);
    const revenue = (await sheetConnectState(actor, "google")).numbers[0];
    await expect(download(actor, "google", [{ id: revenue.id, cells: revenue.cells }])).rejects.toThrow(/may not change/);
  });

  it("offers a Starter Kit's numbers, makes the ticked ones and writes the Excel workflow with their cells", async () => {
    const { actor } = await owner();
    const install = await installIncludedPack(actor, "ziffr/finance");
    const state = await sheetConnectState(actor, "excel");
    expect(state.kit).toMatchObject({ install });
    const first = state.numbers[0];
    expect(first.id.startsWith("k:")).toBe(true);
    const file = await download(actor, "excel", [{ id: first.id, cells: { cell: "Summary!F17" } }], install);
    expect(await count(actor.workspaceId)).toBeGreaterThanOrEqual(1);
    expect(file.workflow).toContain("Summary");
    expect(file.workflow).toContain("F17");
    expect(file.workflow).toMatch(/zk_[0-9a-f]{12}_/);
    expect(file.workflow).toContain(`u!${Buffer.from(LINKS.excel).toString("base64url")}`);
    // The number is now a Metric, and is not offered a second time.
    const after = await sheetConnectState(actor, "excel");
    expect(after.numbers.filter((n) => n.name === first.name)).toHaveLength(1);
    expect(after.numbers[0]).toMatchObject({ sending: true });
  });

  it("refuses what is not a place, a number that is not on the page, members and keys, and makes nothing", async () => {
    const { w, actor } = await owner();
    const other = await owner();
    await saveSheetNumbers(other.actor, "google", null, [own("Secret", { cell: "S!A1" })]);
    const theirs = (await sheetConnectState(other.actor, "google")).numbers[0].id;
    for (const bad of [
      [own("x", { cell: '"); UrlFetchApp.fetch("https://evil.example' })],
      [own("x", {})],
      [{ id: theirs, cells: { cell: "S!A1" } }],
      [{ id: "k:nope", cells: { cell: "S!A1" } }],
      [{ id: "new", name: "x", period: "hour", cells: { cell: "S!A1" } }],
      [own("fine", { cell: "S!A1" }), own("bad", { dates: "S!A1:A3", values: "S!B1:B2" })],
      "nothing",
    ]) await expect(saveSheetNumbers(actor, "google", null, bad)).rejects.toThrow();
    expect(await count(actor.workspaceId)).toBe(0);
    // A link that is not the spreadsheet's makes nothing.
    await expect(download(actor, "google", [own("x", { cell: "S!A1" })], null, "https://evil.example/d/1")).rejects.toThrow();
    await expect(download(actor, "excel", [own("x", { cell: "S!A1" })], null, "http://contoso.sharepoint.com/x")).rejects.toThrow();
    expect(await count(actor.workspaceId)).toBe(0);

    const member = w.actor(await w.person("member"), "member");
    await expect(sheetConnectState(member, "google")).rejects.toThrow();
    await expect(saveSheetNumbers(member, "google", null, [own("x", { cell: "S!A1" })])).rejects.toThrow();
    await expect(saveSheetNumbers({ ...actor, key: { id: 1 } as never }, "google", null, [own("x", { cell: "S!A1" })])).rejects.toThrow();
    const install = await installIncludedPack(other.actor, "ziffr/sales");
    await expect(sheetConnectState(actor, "google", install)).rejects.toThrow();
  });
});
