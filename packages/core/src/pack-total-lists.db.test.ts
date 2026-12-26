// Totals in a Starter Kit made from a Workspace (spec 0058; GLOSSARY: Total, Pack): a Total goes in as the list of
// what it adds up, only whole; installed elsewhere and set up it is a Total again, and a second version of the kit
// leaves the Metrics already set up as they are.
import { afterEach, describe, expect, it } from "vitest";
import { allSeriesFor } from "./access";
import { db } from "./db";
import { exportPack, totalEntry, type ExportManifest } from "./pack-export";
import { installPackFile } from "./packs";
import { setUpFromPack } from "./pack-setup";
import { updatePackFile } from "./pack-updates";
import { createTotal } from "./total-changes";
import { checkPack } from "./pack";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const MANIFEST: ExportManifest = { id: "northwind/sums", name: "Sums", version: "1.0.0", summary: "Two numbers and their sum.", author: "Northwind", license: "CC-BY-4.0" };
const noEffects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };

async function setUp() {
  const a = await ws("A"); const ann = await a.person("owner"); const actor = a.actor(ann);
  const north = await a.metric(ann, { name: "North", aggregation: "sum" });
  const south = await a.metric(ann, { name: "South", aggregation: "sum" });
  const made = await createTotal(actor, { name: "Both", parts: [north.id, south.id] }, noEffects);
  return { a, ann, actor, north, south, total: made.id };
}

describe("a Total in a Starter Kit", () => {
  it("goes in whole, is made again on set up, and a second version changes nothing already set up", async () => {
    const s = await setUp();
    const { text, leftOut } = await exportPack(s.actor, MANIFEST, { metrics: [s.north.id, s.south.id, s.total] });
    expect(leftOut).toEqual([]);
    const pack = JSON.parse(text);
    expect(pack.format).toBe("ziffr.pack/7");
    expect(pack.contents.metrics.find((m: { key: string }) => m.key === "both").total).toEqual({ parts: ["north", "south"], targets: "own" });
    expect(checkPack(text).ok).toBe(true);

    const b = await ws("B"); const bea = await b.person("owner"); const actor = b.actor(bea);
    const install = await installPackFile(actor, text, { unsigned: true, assistantTexts: true });
    await setUpFromPack(actor, install, { metrics: ["both"] });
    const made = async () => (await allSeriesFor(actor)).metrics.map((m) => ({ id: m.id, name: m.name, description: m.description })).sort((x, y) => x.name.localeCompare(y.name));
    const before = await made();
    expect(before.map((m) => m.name)).toEqual(["Both", "North", "South"]);
    const total = before[0];
    const parts = async () => (await db().from("total_parts").select("part_id").eq("total_id", total.id).order("part_id")).data!.map((p) => p.part_id);
    expect(await parts()).toEqual(before.slice(1).map((m) => m.id).sort((x, y) => x - y));

    pack.version = "2.0.0";
    for (const m of pack.contents.metrics) m.metric.description = "New words.";
    pack.contents.metrics.find((m: { key: string }) => m.key === "both").total.parts = ["north"];
    const had = await parts();
    await updatePackFile(actor, install, JSON.stringify(pack), { unsigned: true, assistantTexts: true });
    expect(await made()).toEqual(before);
    expect(await parts()).toEqual(had);
  });

  it("is left out, naming no other Metric, where not all it adds up is in the kit", async () => {
    const s = await setUp();
    const { text, leftOut } = await exportPack(s.actor, MANIFEST, { metrics: [s.north.id, s.total] });
    expect(leftOut).toEqual([{ name: "Both", why: "It adds up Metrics that are not all in the Starter Kit: add them too." }]);
    expect(text).not.toMatch(/South|"total"/);
  });

  it("is not whole when a part is one the person does not see, whatever else is keyed empty", () => {
    const lists = { 1: [{ part: 2, last: null }, { part: 3, last: null }] };
    const kept = totalEntry({ id: 1, total: {} }, "metric", lists, new Map([[2, "north"]]), new Map([["north", "north"], ["", "other"]]), () => "");
    expect(typeof kept).toBe("string");
  });

  it("refuses a list naming an entry the kit does not hold", async () => {
    const s = await setUp();
    const pack = JSON.parse((await exportPack(s.actor, MANIFEST, { metrics: [s.north.id, s.south.id, s.total] })).text);
    pack.contents.metrics.find((m: { key: string }) => m.key === "both").total.parts = ["north", "elsewhere"];
    expect(checkPack(JSON.stringify(pack)).ok).toBe(false);
  });
});
