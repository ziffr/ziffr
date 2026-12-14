// The widgets of a Pack Draft (spec 0073, ticket 6; GLOSSARY: Pack Draft, Widget Template) against the database: a Pack
// with one widget is made, from a dashboard or from a saved Widget Template, taken again, and never from what the
// person may not see.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { checkPack } from "./pack";
import { addToPackDraft, createPackDraftFromWorkspace, packDraftItems, packDraftOptions, previewPackDraftRetake, retakePackDraftItem } from "./pack-draft-items";
import { previewPackDraft } from "./pack-draft-steps";
import { readPackDraft } from "./pack-drafts";
import { saveTemplate } from "./templates";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<unknown>)[] = [];
const saved = { drafts: process.env.ZIFFR_PACK_DRAFTS, key: process.env.ZIFFR_SECRETS_KEY };
beforeEach(() => {
  process.env.ZIFFR_PACK_DRAFTS = "1";
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64");
});
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved.key === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved.key;
  if (saved.drafts === undefined) delete process.env.ZIFFR_PACK_DRAFTS; else process.env.ZIFFR_PACK_DRAFTS = saved.drafts;
}, 120_000);

/** Ann's two Metrics, and a dashboard that shows each on a widget of its own. Ben is a Member who sees none of it. */
async function setUp() {
  const w = await workspace("Widgets");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const ann = await w.person("owner");
  const ben = await w.person("member");
  const actor = w.actor(ann);
  const revenue = await w.metric(ann, { name: "Revenue", aggregation: "sum" });
  const orders = await w.metric(ann, { name: "Orders", aggregation: "sum" });
  await w.value(revenue.id, "2026-09-01", 987654.32);
  const dash = await createDashboard(actor, "Sales");
  await placeWidget(actor, dash, { type: "metric", id: revenue.id });
  await placeWidget(actor, dash, { type: "metric", id: orders.id });
  const widgets = (await db().from("widgets").select("id, metric_ids").eq("dashboard_id", dash).throwOnError()).data!;
  const widgetOf = (m: number) => Number(widgets.find((x) => (x.metric_ids as number[]).includes(m))!.id);
  return { actor, other: w.actor(ben, "member"), revenue, orders, widgetOf };
}

async function packOf(actor: Parameters<typeof readPackDraft>[0], id: string) {
  const draft = await readPackDraft(actor, id);
  const checked = checkPack(draft.document);
  expect(checked.ok ? [] : checked.problems).toEqual([]);
  return { draft, pack: JSON.parse(draft.document) };
}

describe("a Pack with one widget", () => {
  it("is made from a widget of a dashboard, with its Metric, previewed and taken again", async () => {
    const s = await setUp();
    const id = s.widgetOf(s.revenue.id);
    expect((await packDraftOptions(s.actor)).widgets.map((o) => o.id)).toContain(id);

    const taken = await createPackDraftFromWorkspace(s.actor, { name: "One widget", pick: { widgets: [id] } });
    expect(taken.cameAlong).toEqual(["Revenue"]);
    expect(taken.added).toHaveLength(1);
    const { draft, pack } = await packOf(s.actor, taken.id);
    expect(pack.format).toBe("ziffr.pack/4");
    expect(pack.contents.widgets).toHaveLength(1);
    expect(pack.contents.metrics.map((m: { metric: { name: string } }) => m.metric.name)).toEqual(["Revenue"]);
    const [entry] = pack.contents.widgets;
    expect(entry.template.format).toBe("ziffr.widget-template/1");
    expect(entry.template.slots[0].suggests).toBe(pack.contents.metrics[0].key);
    expect(draft.takenFrom[entry.key]).toBe(`widget:${id}`);
    // No value of the Workspace, and nothing of the other widget's Metric.
    expect(draft.document).not.toContain("987654");
    expect(draft.document).not.toContain("Orders");

    const previewed = await previewPackDraft(s.actor, taken.id);
    expect(previewed.preview).toBeTruthy();
    expect(previewed.tried).toBeTruthy();

    expect((await packDraftItems(s.actor, taken.id)).items.find((i) => i.key === entry.key)?.from).toBe(`widget:${id}`);
    await db().from("widgets").update({ h: 7 }).eq("id", id);
    const look = await previewPackDraftRetake(s.actor, taken.id, entry.key);
    expect(look.changes.map((c) => c.after)).toContain("7");
    await retakePackDraftItem(s.actor, taken.id, entry.key, look.stamp);
    expect((await packOf(s.actor, taken.id)).pack.contents.widgets[0].template.widget.h).toBe(7);
  });

  it("tells two widgets of one Metric apart by their View, then by a number", async () => {
    const s = await setUp();
    const id = s.widgetOf(s.revenue.id);
    const first = await saveTemplate(s.actor, { widgetId: id, name: "Money", description: "", labels: [], choices: {} });
    const second = await saveTemplate(s.actor, { widgetId: id, name: "Money", description: "", labels: [], choices: {} });
    const taken = await createPackDraftFromWorkspace(s.actor, { name: "Twins", pick: { widgets: [id], savedWidgets: [first, second] } });
    const widgets = (await packDraftItems(s.actor, taken.id)).items.filter((i) => i.kind === "widgets");
    const said = widgets.map((i) => `${i.name} (${i.detail})`);
    expect(new Set(said).size).toBe(3);
    expect(widgets.filter((i) => i.name === "Money").map((i) => i.detail?.endsWith("of 2"))).toEqual([true, true]);
  });

  it("raises a draft's format when a saved Widget Template is added, and keeps one that is in it", async () => {
    const s = await setUp();
    const made = await createPackDraftFromWorkspace(s.actor, { name: "Metrics first", pick: { metrics: [s.orders.id] } });
    expect((await packOf(s.actor, made.id)).pack.format).toBe("ziffr.pack/1");

    const template = await saveTemplate(s.actor, { widgetId: s.widgetOf(s.revenue.id), name: "Money", description: "How much came in.", labels: [], choices: {} });
    const added = await addToPackDraft(s.actor, made.id, { savedWidgets: [template] });
    expect(added.added).toEqual(["Money (widget)"]);
    const { draft, pack } = await packOf(s.actor, made.id);
    expect(pack.format).toBe("ziffr.pack/4");
    expect(pack.contents.widgets[0].template.description).toBe("How much came in.");
    expect(draft.takenFrom[pack.contents.widgets[0].key]).toBe(`saved-widget:${template}`);
    await expect(addToPackDraft(s.actor, made.id, { savedWidgets: [template] })).rejects.toThrow("in the Starter Kit already");
  });

  it("takes nothing the person may not see or change", async () => {
    const s = await setUp();
    const id = s.widgetOf(s.revenue.id);
    const template = await saveTemplate(s.actor, { widgetId: id, name: "Money", description: "", labels: [], choices: {} });
    // Ben sees neither Metric and may not change the dashboard.
    const options = await packDraftOptions(s.other);
    expect(options.widgets).toEqual([]);
    expect(options.savedWidgets).toEqual([]);
    await expect(createPackDraftFromWorkspace(s.other, { name: "Not mine", pick: { widgets: [id] } })).rejects.toThrow("Nothing could go into the Starter Kit");
    await expect(createPackDraftFromWorkspace(s.other, { name: "Not mine", pick: { savedWidgets: [template] } })).rejects.toThrow("Nothing could go into the Starter Kit");
  });
});
