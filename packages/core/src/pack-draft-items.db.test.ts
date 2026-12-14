// "What's in it" against the real database (spec 0073, ticket 3; GLOSSARY: Pack Draft): real things of a Workspace go
// into a draft without a team template being saved, nothing goes in that the person may not see, one item can be taken
// again while the rest of the Pack stays, and a result that does not pass saves nothing.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget, removeWidget } from "./dashboards";
import { db } from "./db";
import { createDeck } from "./decks";
import { checkPack } from "./pack";
import { addToPackDraft, createPackDraftFromWorkspace, packDraftItems, packDraftOptions, previewPackDraftRetake, retakePackDraftItem } from "./pack-draft-items";
import { previewPackDraftRemoval, removePackDraftItem } from "./pack-draft-remove";
import { listPackDrafts, readPackDraft, replacePackDraft } from "./pack-drafts";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { STARTER_THEME } from "./standard-themes";
import { forgetWorkspaceKey } from "./workspace-keys";
import { saveWorkflow } from "./workflows";

const savedKey = process.env.ZIFFR_SECRETS_KEY;
const savedSwitch = process.env.ZIFFR_PACK_DRAFTS;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => {
  process.env.ZIFFR_PACK_DRAFTS = "1";
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64");
});
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
  if (savedSwitch === undefined) delete process.env.ZIFFR_PACK_DRAFTS; else process.env.ZIFFR_PACK_DRAFTS = savedSwitch;
}, 120_000);

async function ws(name: string) {
  const w = await workspace(name);
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  return w;
}

/** Ann's Metrics with a value, and a dashboard showing a derived one. Ben is a Member who sees none of it. */
async function setUp() {
  const w = await ws("Pick");
  const ann = await w.person("owner");
  const ben = await w.person("member");
  const actor = w.actor(ann);
  const revenue = await w.metric(ann, { name: "Revenue", aggregation: "sum" });
  const orders = await w.metric(ann, { name: "Orders", aggregation: "sum" });
  const average = await w.metric(ann, { name: "Average order", aggregation: "average", sources: [], formula: `{${revenue.slug}} / {${orders.slug}}` });
  await w.value(revenue.id, "2026-09-01", 987654.32);
  const dash = await createDashboard(actor, "Monthly");
  await placeWidget(actor, dash, { type: "metric", id: average.id });
  return { w, ann, ben, actor, other: w.actor(ben, "member"), revenue, orders, average, dash };
}

const templates = async (workspaceId: string) => (await db().from("team_templates").select("id").eq("workspace_id", workspaceId).throwOnError()).data!;
/** The draft's document, which must pass the checks of a Pack. */
async function packOf(actor: Parameters<typeof readPackDraft>[0], id: string) {
  const { document } = await readPackDraft(actor, id);
  const checked = checkPack(document);
  expect(checked.ok ? [] : checked.problems).toEqual([]);
  return JSON.parse(document);
}
const names = (list: { name: string }[]) => list.map((o) => o.name);

describe("taking real things into a Pack Draft", () => {
  it("takes a dashboard without saving a template, with the Metrics it needs", async () => {
    const { w, actor, revenue, orders, average, dash } = await setUp();
    const taken = await createPackDraftFromWorkspace(actor, { name: "  Board   Pack ", pick: { dashboards: [dash] } });
    expect(taken.added).toEqual(["Monthly"]);
    expect(taken.cameAlong.sort()).toEqual(["Average order", "Orders", "Revenue"]);
    expect(await templates(w.id)).toEqual([]);
    const pack = await packOf(actor, taken.id);
    expect(pack).toMatchObject({ id: "unpublished/board-pack", name: "Board Pack", version: "1.0.0" });
    expect(pack.contents.dashboards[0].template.slots[0].suggests).toBe("average-order");
    expect(JSON.stringify(pack)).not.toMatch(/987654|@/);
    expect(JSON.stringify(pack)).not.toContain(actor.personId);
    const { takenFrom } = await readPackDraft(actor, taken.id);
    expect(Object.values(takenFrom).sort()).toEqual([`dashboard:${dash}`, `metric:${average.id}`, `metric:${orders.id}`, `metric:${revenue.id}`].sort());
  });

  it("leaves out a deck that shows no Metric, saved or not, and says what to do", async () => {
    const { actor, revenue } = await setUp();
    const unsaved = await createDeck(actor, "Never saved");
    const titled = await createDeck(actor, "Title only");
    const frame = { id: "shape:f0", typeName: "shape", type: "frame", parentId: "page:page", index: "a1", x: 0, y: 0, rotation: 0, opacity: 1, props: { w: 1280, h: 720 } };
    const words = { id: "shape:t", typeName: "shape", type: "text", parentId: "shape:f0", index: "a1", x: 64, y: 56, rotation: 0, opacity: 1, props: { richText: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "This quarter" }] }] }, w: 400 } };
    await db().from("decks").update({ document: { store: { "page:page": { id: "page:page", typeName: "page", index: "a1" }, "shape:f0": frame, "shape:t": words }, schema: {} } }).eq("id", titled).throwOnError();
    const taken = await createPackDraftFromWorkspace(actor, { name: "Decks", pick: { decks: [unsaved, titled], metrics: [revenue.id] } });
    expect(taken.added).toEqual(["Revenue"]);
    expect(taken.leftOut.map((l) => l.name).sort()).toEqual(["Never saved", "Title only"]);
    for (const l of taken.leftOut) expect(l.why).toContain("Add a widget to one of its slides");
    expect((await packOf(actor, taken.id)).contents.decks).toBeUndefined();
  });

  it("makes a Pack of one thing, and adds a deck, a Workflow, a Theme and a Metric to it", async () => {
    const { w, ann, actor, revenue } = await setUp();
    const theme = (await db().from("themes").insert({ ...STARTER_THEME, name: "Board", owner_id: ann, workspace_id: w.id }).select("id").single().throwOnError()).data!.id as number;
    const first = await createPackDraftFromWorkspace(actor, { name: "Look", pick: { themes: [theme] } });
    const before = await packOf(actor, first.id);
    const deck = await createDeck(actor, "Board deck");
    const shape = { id: "shape:t", typeName: "shape", type: "text", parentId: "shape:f0", index: "a1", x: 64, y: 56, rotation: 0, opacity: 1, props: { richText: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "This quarter" }] }] }, w: 400 } };
    const frame = { id: "shape:f0", typeName: "shape", type: "frame", parentId: "page:page", index: "a1", x: 0, y: 0, rotation: 0, opacity: 1, props: { w: 1280, h: 720 } };
    // A template needs a Metric slot, so the slide shows one.
    const widget = { id: "shape:w", typeName: "shape", type: "ziffr-widget", parentId: "shape:f0", index: "a2", x: 64, y: 150, rotation: 0, opacity: 1, props: { template: "line", metricIds: [revenue.id], settings: "{}", title: "", w: 700, h: 400 } };
    await db().from("decks").update({ document: { store: { "page:page": { id: "page:page", typeName: "page", index: "a1" }, "shape:f0": frame, "shape:t": shape, "shape:w": widget }, schema: {} } }).eq("id", deck).throwOnError();
    const flow = await saveWorkflow(actor, null, "Close", { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 2 }, { type: "approve", approvers: [ann], values: "every" }, { type: "publish", lock: true }] });
    const more = await addToPackDraft(actor, first.id, { decks: [deck], workflows: [flow], themes: [theme], metrics: [revenue.id] });
    // Revenue was picked and is also what the deck shows.
    expect(more.added.sort()).toEqual(["Board deck", "Close", "Revenue"]);
    expect(more.leftOut.map((l) => l.name)).toEqual(expect.arrayContaining(["Board", "Close"]));
    const pack = await packOf(actor, first.id);
    expect(pack.contents.themes).toEqual(before.contents.themes);
    expect(pack.contents.workflows[0].template.steps[1]).toMatchObject({ type: "approve", approvers: 1 });
    expect(JSON.stringify(pack)).not.toContain(ann);
    expect(await templates(w.id)).toEqual([]);
    expect((await packDraftItems(actor, first.id)).items.every((i) => i.from !== null)).toBe(true);
  });
});

describe("a deck Ziffr makes", () => {
  it("is offered and goes into a Pack as a Deck Template that lists Slide Types", async () => {
    const { w, actor, ann, revenue } = await setUp();
    const document = { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [{ id: "sl_1", type: "chart", metrics: [revenue.id], options: {}, headline: "Revenue is up", hidden: false, answers: [] }] };
    const made = (await db().from("decks").insert({ name: "Made deck", made: true, owner_id: ann, workspace_id: w.id, document }).select("id").single().throwOnError()).data!.id as number;
    expect(names((await packDraftOptions(actor)).decks)).toEqual(["Made deck"]);
    const taken = await createPackDraftFromWorkspace(actor, { name: "Mine", pick: { decks: [made] } });
    const pack = await packOf(actor, taken.id);
    expect(pack.contents.decks[0].template).toMatchObject({ format: "ziffr.deck-template/4", name: "Made deck", about: false, slides: [{ type: "chart", slots: [0] }] });
    expect(JSON.stringify(pack)).not.toContain("is up");
    expect(await templates(w.id)).toEqual([]);
  });
});

describe("what a person cannot see", () => {
  it("is neither offered nor taken: another's dashboard, deck and Metric, and another Workspace's things", async () => {
    const { actor, ben, other, revenue, dash } = await setUp();
    const deck = await createDeck(actor, "Secret deck");
    const away = await ws("Elsewhere");
    const zoe = await away.person("owner");
    const foreign = await away.metric(zoe, { name: "Foreign number" });
    const nothing = await packDraftOptions(other);
    expect([nothing.dashboards, nothing.decks, nothing.metrics]).toEqual([[], [], []]);
    const pick = { dashboards: [dash], decks: [deck], metrics: [revenue.id, foreign.id] };
    const refused = await createPackDraftFromWorkspace(other, { name: "Mine", pick }).catch((e: Error) => e);
    expect(refused).toBeInstanceOf(Refused);
    expect((refused as Error).message).not.toMatch(/Monthly|Secret|Revenue|Foreign/);
    expect(await listPackDrafts(other)).toEqual([]);
    // Looking at a dashboard is not enough: a Pack takes one the person may change.
    await share(actor, "dashboard", dash, ben, "viewer");
    expect(names((await packDraftOptions(other)).dashboards)).toEqual([]);
    await expect(createPackDraftFromWorkspace(other, { name: "Mine", pick: { dashboards: [dash] } })).rejects.toThrow(Refused);
    expect(await listPackDrafts(other)).toEqual([]);
  });

  it("keeps the person's own dashboard in once a Metric on it is no longer shared, as its owner sees every Metric on it (#2949)", async () => {
    const { w, ben, other, revenue } = await setUp();
    await w.share(revenue.id, ben);
    const own = await createDashboard(other, "Ben's");
    const widget = await placeWidget(other, own, { type: "metric", id: revenue.id });
    expect(names((await packDraftOptions(other)).dashboards)).toEqual(["Ben's"]);
    await w.unshare(revenue.id, ben);
    // The owner sees every Metric on their own dashboard (#2949): it stays on offer until Revenue is off it.
    expect(names((await packDraftOptions(other)).dashboards)).toEqual(["Ben's"]);
    await expect(createPackDraftFromWorkspace(other, { name: "Mine", pick: { dashboards: [own] } })).resolves.toBeDefined();
    await removeWidget(other, widget);
  });

  it("cannot be taken again once the sight is gone", async () => {
    const { w, ben, other, revenue } = await setUp();
    await w.share(revenue.id, ben);
    const { id } = await createPackDraftFromWorkspace(other, { name: "Mine", pick: { metrics: [revenue.id] } });
    const { document } = await readPackDraft(other, id);
    const key = (await packDraftItems(other, id)).items[0].key;
    await w.unshare(revenue.id, ben);
    await w.patchMetric(revenue.id, { name: "Renamed in secret" });
    const refused = await previewPackDraftRetake(other, id, key).catch((e: Error) => e);
    expect(refused).toBeInstanceOf(Refused);
    expect((refused as Error).message).not.toContain("Renamed");
    expect((await readPackDraft(other, id)).document).toBe(document);
  });

  it("keeps a draft's items to its creator, and everything to those who may have drafts", async () => {
    const { w, actor, other, revenue } = await setUp();
    const { id } = await createPackDraftFromWorkspace(actor, { name: "Mine", pick: { metrics: [revenue.id] } });
    for (const work of [() => packDraftItems(other, id), () => addToPackDraft(other, id, { metrics: [revenue.id] }), () => previewPackDraftRetake(other, id, "revenue"), () => retakePackDraftItem(other, id, "revenue", "x")]) {
      await expect(work()).rejects.toThrow(Forbidden);
    }
    const guest = w.actor(await w.person("guest"), "guest");
    await expect(packDraftOptions(guest)).rejects.toThrow(Forbidden);
    delete process.env.ZIFFR_PACK_DRAFTS;
    await expect(packDraftOptions(actor)).rejects.toThrow(Forbidden);
    await expect(createPackDraftFromWorkspace(actor, { name: "Off", pick: { metrics: [revenue.id] } })).rejects.toThrow(Forbidden);
  });
});

describe("taking one item again", () => {
  /** A draft of one Metric, then given what step 1 does not know: where the item came from. */
  async function draft() {
    const all = await setUp();
    const { id } = await createPackDraftFromWorkspace(all.actor, { name: "Mine", pick: { metrics: [all.revenue.id, all.orders.id] } });
    const pack = await packOf(all.actor, id);
    const base = { id: "someone/base", name: "Base", author: { name: "Someone" }, license: "CC-BY-4.0" };
    const metrics = pack.contents.metrics.map((m: { key: string }) => (m.key === "revenue" ? { ...m, from: base.id } : m));
    await replacePackDraft(all.actor, id, JSON.stringify({ ...pack, format: "ziffr.pack/2", basedOn: [base], contents: { ...pack.contents, metrics } }));
    return { ...all, id, document: (await readPackDraft(all.actor, id)).document };
  }

  it("shows what changes, saves only that, and leaves the rest of the Pack", async () => {
    const { w, actor, revenue, id, document } = await draft();
    await w.patchMetric(revenue.id, { name: "Net revenue" });
    const preview = await previewPackDraftRetake(actor, id, "revenue");
    expect(preview.changes).toEqual([{ what: "Name", before: "Revenue", after: "Net revenue" }]);
    await expect(retakePackDraftItem(actor, id, "revenue", "stale")).rejects.toThrow(Refused);
    expect((await readPackDraft(actor, id)).document).toBe(document);
    await retakePackDraftItem(actor, id, "revenue", preview.stamp);
    const expected = JSON.parse(document);
    expected.contents.metrics.find((m: { key: string }) => m.key === "revenue").metric.name = "Net revenue";
    expect(await packOf(actor, id)).toEqual(expected);
  });

  it("saves nothing and says why when the item no longer passes", async () => {
    const { w, actor, revenue, id, document } = await draft();
    await w.patchMetric(revenue.id, { name: "See https://intranet.example" });
    await expect(previewPackDraftRetake(actor, id, "revenue")).rejects.toThrow(/web address/);
    await expect(retakePackDraftItem(actor, id, "revenue", "any")).rejects.toThrow(Refused);
    expect((await readPackDraft(actor, id)).document).toBe(document);
  });
});

describe("removing an item", () => {
  it("takes out the dashboard and the Metrics only it needed, and keeps the rest", async () => {
    const { actor, orders, dash } = await setUp();
    const theme = Number((await db().from("themes").insert({ ...STARTER_THEME, name: "House", owner_id: actor.personId, workspace_id: actor.workspaceId }).select("id").single().throwOnError()).data!.id);
    const { id } = await createPackDraftFromWorkspace(actor, { name: "Removal", pick: { dashboards: [dash], themes: [theme] } });
    // A second dashboard needs one of the inputs, which therefore stays.
    const other = await createDashboard(actor, "Daily");
    await placeWidget(actor, other, { type: "metric", id: orders.id });
    await addToPackDraft(actor, id, { dashboards: [other] });
    const key = (await packDraftItems(actor, id)).items.find((i) => i.name === "Monthly")!.key;

    const shown = await previewPackDraftRemoval(actor, id, key);
    expect(shown.name).toBe("Monthly");
    expect([...shown.alsoGoes].sort()).toEqual(["Average order", "Revenue"]);
    expect((await packDraftItems(actor, id)).items.map((i) => i.name)).toContain("Monthly");

    await removePackDraftItem(actor, id, key, shown.stamp);
    await packOf(actor, id);
    expect((await packDraftItems(actor, id)).items.map((i) => i.name).sort()).toEqual(["Daily", "House", "Orders"]);
    const { takenFrom } = await readPackDraft(actor, id);
    expect(Object.values(takenFrom).sort()).toEqual([`dashboard:${other}`, `metric:${orders.id}`, `theme:${theme}`].sort());
  }, 120_000);

  it("refuses what is used, the last thing, a stale look and anyone else, and saves nothing", async () => {
    const { actor, other, dash } = await setUp();
    const { id } = await createPackDraftFromWorkspace(actor, { name: "Refusals", pick: { dashboards: [dash] } });
    const { items } = await packDraftItems(actor, id);
    const board = items.find((i) => i.name === "Monthly")!.key;
    const input = items.find((i) => i.name === "Revenue")!.key;
    const before = (await readPackDraft(actor, id)).document;

    await expect(previewPackDraftRemoval(actor, id, input)).rejects.toThrow("uses it");
    await expect(previewPackDraftRemoval(actor, id, board)).rejects.toThrow("holds at least one thing");
    await expect(previewPackDraftRemoval(actor, id, "nothing")).rejects.toThrow(Refused);
    await expect(previewPackDraftRemoval(other, id, board)).rejects.toThrow(Forbidden);
    await expect(removePackDraftItem(other, id, board, "x")).rejects.toThrow(Forbidden);
    expect((await readPackDraft(actor, id)).document).toBe(before);

    const second = await createDashboard(actor, "Daily");
    await placeWidget(actor, second, { type: "metric", id: (await packDraftOptions(actor)).metrics.find((m) => m.name === "Orders")!.id });
    await addToPackDraft(actor, id, { dashboards: [second] });
    const shown = await previewPackDraftRemoval(actor, id, board);
    await replacePackDraft(actor, id, (await readPackDraft(actor, id)).document.replace('"Refusals"', '"Changed"'));
    await expect(removePackDraftItem(actor, id, board, shown.stamp)).rejects.toThrow("changed since you looked");
    expect((await packDraftItems(actor, id)).items.map((i) => i.name)).toContain("Monthly");

    delete process.env.ZIFFR_PACK_DRAFTS;
    await expect(previewPackDraftRemoval(actor, id, board)).rejects.toThrow(Forbidden);
  }, 120_000);
});
