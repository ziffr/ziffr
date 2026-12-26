// The Section against the database (GLOSSARY: Section): who writes it, that a picked Metric gives nobody sight of it, and that its line and its picks reach a page, a View Link, a
// Snapshot and a program only as far as the reader may see.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { addWidgetWithKey, getDashboardWithKey, Unusable, updateWidgetWithKey } from "./api-dashboards";
import { getSnapshotWithKey } from "./api-snapshots";
import { createDashboard, placeWidget, removeWidget, saveLayout, updateWidget } from "./dashboards";
import { db } from "./db";
import { dashboardWidgets } from "./page-data";
import { withSections } from "./section-late";
import { sectionLine, sectionText } from "./section-rules";
import { forgetStoredSettings } from "./settings-in-effect";
import { assertSeesMetrics, share } from "./sharing";
import { editSnapshotWords, openSnapshot, restorableWords, showSnapshot, takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";
import type { CanvasData, Widget } from "./types";
import { createViewLink, openViewLink } from "./view-links";
import { setMetricTags } from "./tags";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const savedKey = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => forgetStoredSettings());
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
  forgetStoredSettings();
}, 120_000);

const inAMonth = () => new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const october = { kind: "month", start: "2026-10-01" };
const stored = async (id: number) => (await db().from("widgets").select("template, metric_ids, settings, title, x, y, w, h").eq("id", id).single()).data!;

/** Sara's dashboard: a Section over Revenue (on a card) and Payroll, which nobody else sees, on a Tag widget. Ed is Editor, Vera Viewer, Olga sees nothing. */
async function setup() {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 61).toString("base64");
  const w = await workspace("Sections");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const [sara, ed, vera, olga] = [await w.person("owner"), await w.person("member"), await w.person("member"), await w.person("member")];
  const as = { sara: w.actor(sara), ed: w.actor(ed, "member"), vera: w.actor(vera, "member"), olga: w.actor(olga, "member") };
  const revenue = await w.metric(sara, { name: "Revenue", target_min: 150 });
  const payroll = await w.metric(sara, { name: "Payroll secret", target_min: 900 });
  for (const m of [revenue, payroll]) await w.value(m.id, "2026-10-01", 100);
  const dash = await createDashboard(as.sara, "Month");
  await share(as.sara, "dashboard", dash, ed, "editor");
  await share(as.sara, "dashboard", dash, vera, "viewer");
  const section = await placeWidget(as.sara, dash, { type: "spec", template: "section", metricIds: [], title: "Sales" });
  // A Tag widget shows each reader only the tagged Metrics they see themselves: Payroll is Sara's alone.
  await setMetricTags(as.sara, payroll.id, ["secret"]);
  const { data: tag } = await db().from("tags").select("id").eq("workspace_id", w.id).single();
  const card = await placeWidget(as.sara, dash, { type: "metric", id: revenue.id }, undefined, { confirmReveal: true });
  await saveLayout(as.sara, dash, [{ i: String(section), x: 3, y: 0, w: 4, h: 6 }, { i: String(card), x: 0, y: 1, w: 4, h: 5 }]);
  const tagged = await placeWidget(as.sara, dash, { type: "spec", template: "matrix", metricIds: [], settings: { tagSource: { id: tag!.id } } });
  return { w, as, ids: { sara, ed, vera, olga }, revenue, payroll, dash, section, card, tagged };
}
const at = (ws: Widget[], id: number) => ws.find((x) => x.id === id)!;
const says = (ws: Widget[], data: CanvasData, id: number) => sectionText(sectionLine(at(ws, id), ws, data));

describe("a Section on a dashboard", () => {
  it("is a full-width bar its owner and Editors write and every reader of the dashboard sees", async () => {
    const { as, dash, section } = await setup();
    expect(await stored(section)).toMatchObject({ template: "section", metric_ids: [], x: 0, y: 0, w: 12, h: 1 });
    await updateWidget(as.ed, section, { title: "Sales now", settings: { sectionLine: "words", sectionWords: "Closed", sectionFolded: true } });
    expect(at(await dashboardWidgets(as.vera, dash), section)).toMatchObject({ title: "Sales now", settings: { sectionLine: "words", sectionWords: "Closed", sectionFolded: true } });
    for (const actor of [as.vera, as.olga]) {
      await expect(updateWidget(actor, section, { title: "Mine" })).rejects.toBeInstanceOf(Forbidden);
      await expect(placeWidget(actor, dash, { type: "spec", template: "section", metricIds: [] })).rejects.toBeInstanceOf(Forbidden);
      await expect(removeWidget(actor, section)).rejects.toBeInstanceOf(Forbidden);
    }
    await expect(dashboardWidgets(as.olga, dash)).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses settings it does not know, and removing it leaves its cards", async () => {
    const { as, dash, section, card, tagged, revenue } = await setup();
    for (const settings of [{ sectionLine: "sql" }, { sectionMetrics: [revenue.id, revenue.id + 1, revenue.id + 2] }, { sectionWords: "x".repeat(5000) }]) {
      await expect(updateWidget(as.sara, section, { settings: settings as never }), JSON.stringify(settings)).rejects.toBeInstanceOf(Refused);
    }
    await expect(updateWidget(as.sara, section, { template: "number" })).rejects.toBeInstanceOf(Refused);
    await expect(updateWidget(as.sara, card, { template: "section" })).rejects.toBeInstanceOf(Refused);
    await removeWidget(as.sara, section);
    expect((await dashboardWidgets(as.sara, dash)).map((x) => x.id).sort()).toEqual([card, tagged].sort());
  });

  it("gives nobody sight of a picked Metric, and names none to who may not see it", async () => {
    const { w, as, dash, section, payroll } = await setup();
    // An Editor who does not see it cannot pick it.
    await expect(updateWidget(as.ed, section, { settings: { sectionLine: "metrics", sectionMetrics: [payroll.id] } })).rejects.toThrow();
    await updateWidget(as.sara, section, { settings: { sectionLine: "metrics", sectionMetrics: [payroll.id] } });
    expect((await stored(section)).metric_ids).toEqual([]);
    await expect(assertSeesMetrics(as.vera, [payroll.id])).rejects.toThrow();
    const widgets = await dashboardWidgets(as.vera, dash);
    const seen = await withSections(w.id, widgets, { metrics: [], series: {}, targets: {} } as unknown as CanvasData);
    expect(at(seen.widgets, section).settings.sectionMetrics).toEqual([]);
    expect(JSON.stringify(seen)).not.toContain("Payroll secret");
  });
});

describe("a Section's line outside the page", () => {
  it("says nothing of a Metric the View Link, the Snapshot or the program may not have", async () => {
    const { as, ids, dash, section, tagged, revenue, payroll } = await setup();
    await updateWidget(as.sara, section, { settings: { sectionLine: "metrics", sectionMetrics: [revenue.id, payroll.id] } });
    const snapshot = await takeSnapshot(as.sara, dash, october);
    await showSnapshot(as.sara, snapshot);
    const kept = await openSnapshot(as.vera, snapshot);
    expect(says(kept.widgets, kept.data, section)).toMatch(/^Revenue/);
    expect(JSON.stringify(kept)).not.toContain("Payroll secret");
    const keyOf = async (actor: typeof as.vera) => (await actorForKey((await createAccessKey(actor, { name: "Assistant", scopes: ["dashboards:read"] as Scope[], expiresOn: inAMonth() })).secret)) as KeyActor;
    const forVera = await keyOf(as.vera);
    expect(forVera.personId).toBe(ids.vera);
    const asVera = (await getDashboardWithKey(forVera, dash)).widgets.find((x) => x.id === section)!;
    expect(asVera).toMatchObject({ view: "section", title: "Sales", metrics: [], section: { line: "metrics", metrics: [revenue.slug], folded: false } });
    expect(asVera.section!.says).toMatch(/^Revenue/);
    const read = (await getSnapshotWithKey(forVera, snapshot)).widgets.find((x) => x.id === section)!;
    expect(read.section).toMatchObject({ line: "metrics", metrics: [revenue.slug] });
    await expect(getDashboardWithKey(await keyOf(as.olga), dash)).rejects.toThrow();
    // A link is made of a dashboard without a Tag; the pick stays stored, and no card draws it any more.
    await removeWidget(as.sara, tagged);
    for (const frozen of [false, true]) {
      const view = await openViewLink(await createViewLink(as.sara, "dashboard", dash, { label: `Link ${frozen}`, expires: inAMonth(), frozen }));
      expect(says(view!.widgets!, view!.data!, section), `frozen ${frozen}`).toMatch(/^Revenue/);
      expect(JSON.stringify(view)).not.toContain("Payroll secret");
      expect(at(view!.widgets!, section).settings.sectionMetrics ?? []).not.toContain(payroll.id);
    }
  });

  it("counts below target the same on a View Link, a Snapshot and for a program", async () => {
    const { as, dash, section, tagged } = await setup();
    await removeWidget(as.sara, tagged);
    const view = await openViewLink(await createViewLink(as.sara, "dashboard", dash, { label: "Live", expires: inAMonth(), frozen: false }));
    expect(says(view!.widgets!, view!.data!, section)).toBe("1 of 1 below target");
    const s = await openSnapshot(as.sara, await takeSnapshot(as.sara, dash, october));
    expect(says(s.widgets, s.data, section)).toBe("1 of 1 below target");
  });

  it("is added and changed by a program", async () => {
    const { as, dash, revenue } = await setup();
    const { secret } = await createAccessKey(as.sara, { name: "Assistant", scopes: ["dashboards:read", "dashboards:write"] as Scope[], expiresOn: inAMonth() });
    const key = (await actorForKey(secret)) as KeyActor;
    const id = await addWidgetWithKey(key, dash, { view: "section", title: "Costs", section: { line: "words", words: "As planned" } });
    const read = async () => (await getDashboardWithKey(key, dash)).widgets.find((x) => x.view === "section" && x.title?.startsWith("Costs"))!;
    expect((await read()).section).toEqual({ line: "words", words: "As planned", metrics: [], folded: false, says: "As planned" });
    await updateWidgetWithKey(key, dash, (await read()).id, { title: "Costs now", section: { line: "none", folded: true } });
    expect(await read()).toMatchObject({ title: "Costs now", section: { line: "none", folded: true, says: "" } });
    expect(id).toBeTruthy();
    await expect(addWidgetWithKey(key, dash, { view: "section", metrics: [revenue.slug] })).rejects.toBeInstanceOf(Unusable);
    await expect(updateWidgetWithKey(key, dash, (await read()).id, { view: "number" })).rejects.toBeInstanceOf(Unusable);
  });
});

describe("a Section that a reader gets only in part", () => {
  it("shows no typed words to them, and no View Link says a value is late", async () => {
    const { as, dash, section, tagged, payroll } = await setup();
    await removeWidget(as.sara, tagged);
    const paid = await placeWidget(as.sara, dash, { type: "metric", id: payroll.id }, undefined, { confirmReveal: true });
    await updateWidget(as.sara, section, { settings: { sectionLine: "words", sectionWords: "All closed" } });
    const snapshot = await takeSnapshot(as.sara, dash, october);
    await showSnapshot(as.sara, snapshot);
    // With its card gone from the dashboard, only Sara still sees Payroll: the others get the Section without that card.
    await removeWidget(as.sara, paid);
    expect(at((await openSnapshot(as.sara, snapshot)).widgets, section).settings).toMatchObject({ sectionWords: "All closed" });
    const kept = await openSnapshot(as.vera, snapshot);
    expect(at(kept.widgets, section).settings).toMatchObject({ sectionLine: "problems" });
    expect(JSON.stringify(kept.widgets)).not.toContain("All closed");
    const { secret } = await createAccessKey(as.vera, { name: "Assistant", scopes: ["dashboards:read"] as Scope[], expiresOn: inAMonth() });
    const read = await getSnapshotWithKey((await actorForKey(secret)) as KeyActor, snapshot);
    expect(JSON.stringify(read.widgets)).not.toContain("All closed");
    for (const frozen of [false, true]) {
      const view = await openViewLink(await createViewLink(as.sara, "dashboard", dash, { label: `Link ${frozen}`, expires: inAMonth(), frozen }));
      expect(view!.data!.late, `frozen ${frozen}`).toBeUndefined();
    }
  });

  it("gives a program no typed words when it may not read every card of the Section", async () => {
    const { as, dash, section, tagged, revenue } = await setup();
    await removeWidget(as.sara, tagged);
    await updateWidget(as.sara, section, { settings: { sectionLine: "words", sectionWords: "All closed" } });
    const { secret } = await createAccessKey(as.sara, { name: "Assistant", scopes: ["dashboards:read"] as Scope[], expiresOn: inAMonth() });
    const read = async () => (await getDashboardWithKey((await actorForKey(secret)) as KeyActor, dash)).widgets.find((x) => x.view === "section")!;
    expect((await read()).section).toMatchObject({ line: "words", words: "All closed", says: "All closed" });
    await db().from("metrics").update({ uses_offered_inputs: true, offered_inputs: [{ metric: "1", offer: "00000000-0000-4000-8000-000000000000" }] }).throwOnError().eq("id", revenue.id);
    expect((await read()).section).toMatchObject({ line: "problems" });
    expect(JSON.stringify(await read())).not.toContain("All closed");
  });

  it("cuts the typed words on a View Link whose Section holds a card that names people", async () => {
    const { as, dash, section, tagged } = await setup();
    await removeWidget(as.sara, tagged);
    await placeWidget(as.sara, dash, { type: "spec", template: "overdue-board", metricIds: [] });
    await updateWidget(as.sara, section, { settings: { sectionLine: "words", sectionWords: "All closed" } });
    for (const frozen of [false, true]) {
      const view = await openViewLink(await createViewLink(as.sara, "dashboard", dash, { label: `Link ${frozen}`, expires: inAMonth(), frozen }));
      expect(at(view!.widgets!, section).settings.sectionLine, `frozen ${frozen}`).toBe("problems");
      expect(JSON.stringify(view), `frozen ${frozen}`).not.toContain("All closed");
    }
  });

  it("cuts the typed words on a frozen View Link when a card of the Section has turned dark", async () => {
    const { as, dash, section, tagged, revenue } = await setup();
    await removeWidget(as.sara, tagged);
    await updateWidget(as.sara, section, { settings: { sectionLine: "words", sectionWords: "All closed" } });
    const token = await createViewLink(as.sara, "dashboard", dash, { label: "Frozen", expires: inAMonth(), frozen: true });
    expect(JSON.stringify(await openViewLink(token))).toContain("All closed");
    await db().from("metrics").update({ uses_offered_inputs: true, offered_inputs: [{ metric: "1", offer: "00000000-0000-4000-8000-000000000000" }] }).throwOnError().eq("id", revenue.id);
    expect(JSON.stringify(await openViewLink(token))).not.toContain("All closed");
  });

  it("keeps the words of a cut Section when an Editor restores an older Version", async () => {
    const { as, dash, section, tagged, payroll } = await setup();
    await removeWidget(as.sara, tagged);
    const paid = await placeWidget(as.sara, dash, { type: "metric", id: payroll.id }, undefined, { confirmReveal: true });
    await updateWidget(as.sara, section, { settings: { sectionLine: "words", sectionWords: "All closed" } });
    const snapshot = await takeSnapshot(as.sara, dash, october);
    await removeWidget(as.sara, paid);
    const id = String(section);
    await editSnapshotWords(as.sara, snapshot, { widgets: { [id]: { sectionWords: "Now open" } } });
    const restored = await restorableWords(as.ed, snapshot, { widgets: { [id]: { sectionWords: "Older" } } });
    expect(restored.widgets?.[id]?.sectionWords).toBe("Now open");
    expect((await restorableWords(as.sara, snapshot, { widgets: { [id]: { sectionWords: "Older" } } })).widgets?.[id]?.sectionWords).toBe("Older");
  });

  it("drops a stored pick no card draws any more when something else is saved, and still refuses one newly sent", async () => {
    const { as, dash, section, card, tagged, revenue, payroll } = await setup();
    await removeWidget(as.sara, tagged);
    await updateWidget(as.sara, section, { settings: { sectionLine: "metrics", sectionMetrics: [revenue.id] } });
    await removeWidget(as.sara, card);
    await updateWidget(as.sara, section, { settings: { sectionLine: "metrics", sectionMetrics: [revenue.id], sectionFolded: true } });
    expect((await stored(section)).settings).toMatchObject({ sectionFolded: true });
    expect(((await stored(section)).settings as { sectionMetrics?: number[] }).sectionMetrics ?? []).toEqual([]);
    await expect(updateWidget(as.sara, section, { settings: { sectionLine: "metrics", sectionMetrics: [payroll.id] } })).rejects.toBeInstanceOf(Refused);
    expect(dash).toBeTruthy();
  });

  it("is not made from a Widget Template", async () => {
    const { w, as, ids, dash } = await setup();
    const t = await db().from("team_templates").insert({ workspace_id: w.id, owner_id: ids.sara, kind: "widget", name: "Bar", view: "section", slots: [], body: { metricSlots: [], settings: {}, title: null }, w: 12, h: 1 }).select("id").single();
    expect(t.error).toBeNull();
    await expect(placeWidget(as.sara, dash, { type: "template", id: t.data!.id as number, fills: [] })).rejects.toBeInstanceOf(Refused);
  });
});
