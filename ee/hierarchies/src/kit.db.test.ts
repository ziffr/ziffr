// Hierarchies in a Starter Kit against the database (spec 0131; GLOSSARY: Hierarchy, Pack): names and settings go into an
// exported kit and a draft, Set up makes them for the acting person alone, and a server without ee/ leaves them out.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createDashboard, placeWidget } from "@ziffr/core/dashboards";
import { db } from "@ziffr/core/db";
import { registerHierarchyKit, unregisterHierarchyKit } from "@ziffr/core/hierarchy-kit-hook";
import { addToPackDraft, createPackDraftFromWorkspace, packDraftItems } from "@ziffr/core/pack-draft-items";
import { previewPackDraftRemoval, removePackDraftItem } from "@ziffr/core/pack-draft-remove";
import { exportOptions, exportPack } from "@ziffr/core/pack-export";
import { setUpFromPack } from "@ziffr/core/pack-setup";
import { setUpPackHierarchies, startOptions, startPackStep } from "@ziffr/core/pack-start";
import { installPackFile } from "@ziffr/core/packs";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { saveDashboardTemplate } from "@ziffr/core/templates";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { addItem, createHierarchy, getHierarchy, listHierarchies, moveItem, previewHierarchy } from "./hierarchies";
import { hierarchyKitFunctions, registerStarterKitHierarchies } from "./kit";
import { attachNumber, giveItemAccess } from "./numbers";

const cleanups: (() => Promise<void>)[] = [];
beforeAll(registerStarterKitHierarchies);
afterEach(async () => {
  registerStarterKitHierarchies();
  for (const c of cleanups.splice(0)) await c();
});
const MANIFEST = { id: "northwind/trees", name: "Trees", version: "1.0.0", summary: "A tree.", author: "Northwind", license: "CC-BY-4.0" };

async function ws(name: string) {
  const w = await workspace(name);
  cleanups.push(w.cleanup);
  const person = await w.person("owner");
  return { w, person, actor: w.actor(person, "owner") };
}

async function withTree() {
  const a = await ws("kit-tree");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\n" };
  const id = (await createHierarchy(a.actor, { ...tree, previewKey: (await previewHierarchy(a.actor, tree)).previewKey })).id;
  await attachNumber(a.actor, { hierarchyId: id, name: "Revenue", rule: "added_up", period: "month" });
  return { ...a, id };
}

const savedKey = process.env.ZIFFR_SECRETS_KEY;
const savedSwitch = process.env.ZIFFR_PACK_DRAFTS;
beforeAll(() => {
  process.env.ZIFFR_PACK_DRAFTS = "1";
  process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 73).toString("base64");
});
afterAll(() => {
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
  if (savedSwitch === undefined) delete process.env.ZIFFR_PACK_DRAFTS; else process.env.ZIFFR_PACK_DRAFTS = savedSwitch;
});

describe("a Hierarchy in a Starter Kit", () => {
  it("goes in as names and settings, is made on Set up, and an existing one of the name stays", async () => {
    const a = await withTree();
    await giveItemAccess(a.actor, { itemId: (await db().from("hierarchy_items").select("id").eq("hierarchy_id", a.id).limit(1).single().throwOnError()).data.id, personId: a.person });
    expect((await exportOptions(a.actor)).hierarchies.map((h) => h.name)).toEqual(["Sales"]);
    const { text, leftOut } = await exportPack(a.actor, MANIFEST, { hierarchies: [a.id] });
    expect(leftOut).toEqual([]);
    expect(text).not.toContain("@");
    expect(JSON.parse(text).hierarchies).toMatchObject([{ name: "Sales", items: [{ name: "Group" }, { name: "DACH", parent: "Group" }], numbers: [{ name: "Revenue", rule: "added_up" }] }]);

    const b = await ws("kit-tree-to");
    const install = await installPackFile(b.actor, text, { unsigned: true, assistantTexts: true });
    expect((await setUpFromPack(b.actor, install, { metrics: [], hierarchies: ["hierarchy-1"] })).hierarchies).toEqual(["Sales"]);
    expect((await setUpFromPack(b.actor, install, { metrics: [], hierarchies: ["hierarchy-1"] })).hierarchies).toEqual([]);
    expect((await listHierarchies(b.actor)).map((h) => h.name)).toEqual(["Sales"]);
  });

  it("is offered and made by the guided start where the kit holds nothing else", async () => {
    const a = await withTree();
    const { text } = await exportPack(a.actor, MANIFEST, { hierarchies: [a.id] });
    const b = await ws("kit-tree-only");
    const install = await installPackFile(b.actor, text, { unsigned: true, assistantTexts: true });
    expect((await startOptions(b.actor, { install })).hierarchies).toEqual({ names: ["Sales"], missing: 1, refusal: null });
    expect(await setUpPackHierarchies(b.actor, install)).toEqual({ made: ["Sales"], byHand: [] });
    expect((await startOptions(b.actor, { install })).hierarchies).toEqual({ names: ["Sales"], missing: 0, refusal: null });
    // The success is no warning: nothing blocks the page.
    expect((await startOptions(b.actor, { install })).hierarchies).toEqual({ names: ["Sales"], missing: 0, refusal: null });
    expect((await startOptions(b.actor, { install })).blocked).toBeNull();
    await expect(setUpPackHierarchies(a.actor, install)).rejects.toThrow();
  });

  it("stays offered after a run that left Hierarchies missing", async () => {
    const a = await withTree();
    const { text } = await exportPack(a.actor, MANIFEST, { hierarchies: [a.id] });
    const b = await ws("kit-tree-half");
    const install = await installPackFile(b.actor, text, { unsigned: true, assistantTexts: true });
    registerHierarchyKit({ ...hierarchyKitFunctions, create: async () => { throw new Error("The server was busy."); } });
    expect((await setUpPackHierarchies(b.actor, install)).made).toEqual([]);
    registerStarterKitHierarchies();
    const after = await startOptions(b.actor, { install });
    expect([after.hierarchies?.missing, after.blocked]).toEqual([1, null]);
    expect((await setUpPackHierarchies(b.actor, install)).made).toEqual(["Sales"]);
  });

  it("refuses an ended trial", async () => {
    const a = await withTree();
    const { text } = await exportPack(a.actor, MANIFEST, { hierarchies: [a.id] });
    const b = await ws("kit-tree-over");
    const install = await installPackFile(b.actor, text, { unsigned: true, assistantTexts: true });
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", b.w.id).throwOnError();
    await expect(setUpPackHierarchies(b.actor, install)).rejects.toThrow("This trial has ended");
    expect(await listHierarchies(b.actor)).toEqual([]);
  });

  it("is made by the guided set-up of a kit that brings a Dashboard too", async () => {
    const a = await withTree();
    await a.w.metric(a.person, { name: "Orders", aggregation: "sum" });
    const metric = (await exportOptions(a.actor)).metrics.find((m) => m.name === "Orders")!.id;
    const dashboard = await createDashboard(a.actor, "Board");
    await placeWidget(a.actor, dashboard, { type: "metric", id: metric });
    await saveDashboardTemplate(a.actor, { dashboardId: dashboard, name: "Board", description: "One number", labels: ["Orders"] });
    const template = (await db().from("team_templates").select("id").eq("workspace_id", a.w.id).eq("kind", "dashboard").single().throwOnError()).data.id as number;
    const { text } = await exportPack(a.actor, MANIFEST, { metrics: [metric], dashboards: [template], hierarchies: [a.id] });
    const b = await ws("kit-tree-board");
    const install = await installPackFile(b.actor, text, { unsigned: true, assistantTexts: true });
    expect((await startOptions(b.actor, { install })).hierarchies).toEqual({ names: ["Sales"], missing: 1, refusal: null });
    const step = await startPackStep(b.actor, { install }, { providers: [{ who: "me" }] });
    expect(step.done && step.result.notes).toContain("Made the Hierarchy “Sales”.");
    expect((await listHierarchies(b.actor)).map((h) => h.name)).toEqual(["Sales"]);
  });

  it("keeps planned changes of later months out", async () => {
    const a = await withTree();
    const now = () => getHierarchy(a.actor, a.id);
    const root = (await now()).items.find((i) => i.name === "Group")!.id;
    await addItem(a.actor, { hierarchyId: a.id, version: (await now()).version, from: "2099-01", name: "Later", parentId: root });
    const dach = (await now()).items.find((i) => i.name === "DACH")!.id;
    const later = (await now()).items.find((i) => i.name === "Later")!.id;
    await moveItem(a.actor, { hierarchyId: a.id, version: (await now()).version, from: "2099-02", itemId: dach, parentId: later });
    const { text } = await exportPack(a.actor, MANIFEST, { hierarchies: [a.id] });
    expect(JSON.parse(text).hierarchies[0].items).toEqual([{ name: "Group" }, { name: "DACH", parent: "Group" }]);
  });

  it("is left out, and said, while its structure has not started", async () => {
    const a = await ws("kit-tree-ahead");
    const tree = { name: "Sales", from: "2099-01", file: "Item,Parent,Owner email\nGroup,,\n" };
    const id = (await createHierarchy(a.actor, { ...tree, previewKey: (await previewHierarchy(a.actor, tree)).previewKey })).id;
    await a.w.metric(a.person, { name: "Orders", aggregation: "sum" });
    const metric = (await exportOptions(a.actor)).metrics.find((m) => m.name === "Orders")!.id;
    const { text, leftOut } = await exportPack(a.actor, MANIFEST, { metrics: [metric], hierarchies: [id] });
    expect(JSON.parse(text).hierarchies ?? []).toEqual([]);
    expect(JSON.stringify(leftOut)).toContain("Its structure starts in a later month.");
  });

  it("offers none in the demo, and the export options still open", async () => {
    const a = await ws("kit-tree-demo");
    expect((await exportOptions({ ...a.actor, workspaceId: DEMO_WORKSPACE_ID })).hierarchies).toEqual([]);
  });

  it("goes into a draft and out of it again", async () => {
    const a = await withTree();
    await a.w.metric(a.person, { name: "Orders", aggregation: "sum" });
    const { id } = await createPackDraftFromWorkspace(a.actor, { name: "Mine", pick: { hierarchies: [a.id] } });
    const items = async () => (await packDraftItems(a.actor, id)).items;
    expect((await items()).map((i) => [i.kind, i.name])).toEqual([["hierarchies", "Sales"]]);
    await expect(addToPackDraft(a.actor, id, { hierarchies: [a.id] })).rejects.toThrow();
    const only = (await items())[0].key;
    await expect(previewPackDraftRemoval(a.actor, id, only)).rejects.toThrow(/at least one/);
    const orders = (await db().from("metrics").select("id").eq("workspace_id", a.w.id).eq("name", "Orders").maybeSingle()).data;
    const metric = orders?.id ?? (await exportOptions(a.actor)).metrics.find((m) => m.name === "Orders")!.id;
    await addToPackDraft(a.actor, id, { metrics: [metric] });
    const { stamp } = await previewPackDraftRemoval(a.actor, id, only);
    await removePackDraftItem(a.actor, id, only, stamp);
    expect((await items()).map((i) => i.name)).toEqual(["Orders"]);
  });

  it("is left out, and said, on a server without Hierarchies", async () => {
    const a = await withTree();
    await a.w.metric(a.person, { name: "Orders", aggregation: "sum" });
    const metric = (await exportOptions(a.actor)).metrics.find((m) => m.name === "Orders")!.id;
    const whole = await exportPack(a.actor, MANIFEST, { metrics: [metric], hierarchies: [a.id] });
    unregisterHierarchyKit();
    const without = await exportPack(a.actor, MANIFEST, { metrics: [metric], hierarchies: [a.id] });
    expect(without.text).not.toContain("Sales");
    expect(without.leftOut.map((l) => l.name)).toContain("Hierarchies");
    const b = await ws("kit-tree-free");
    const install = await installPackFile(b.actor, whole.text, { unsigned: true, assistantTexts: true });
    expect((await setUpFromPack(b.actor, install, { metrics: ["orders"], hierarchies: ["hierarchy-1"] })).hierarchies).toEqual([]);
  });
});
