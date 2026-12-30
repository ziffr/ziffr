// A Widget's settings through a key (spec 0142), against the real database: note and number widgets added and changed,
// the list of settings, the scopes, and no words from an assistant on a dashboard shown outside.
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { addFindingWithKey, addWidgetWithKey, Unusable, updateDashboardWithKey, updateFindingWithKey, updateWidgetWithKey } from "./api-dashboards";
import { getWidgetSettingsWithKey, saveWidgetSettingsWithKey } from "./api-widgets";
import { createDashboard, placeWidget } from "./dashboards";
import { changeMetricTags } from "./tags";
import { db } from "./db";
import { must, offeredSetup } from "./test/offered-fixtures";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const key = async (scopes: Scope[]) => (await actorForKey((await createAccessKey(w.actor(owner, "owner"), { name: "Assistant", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  const board = await createDashboard(w.actor(owner, "owner"), "Weekly");
  return { w, owner, board, key };
}

describe("a widget's settings through a key", () => {
  it("adds a Note Widget, reads it and changes it", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    const made = await saveWidgetSettingsWithKey(k, board, { view: "note", title: "Why", settings: { note: "Sales rose.", noteHighlight: true } });
    expect(made).toMatchObject({ view: "note", title: "Why", settings: { note: "Sales rose.", noteHighlight: true } });
    await saveWidgetSettingsWithKey(k, board, { widget: made.id, settings: { note: "Sales fell." } });
    expect((await getWidgetSettingsWithKey(k, board, made.id)).settings).toMatchObject({ note: "Sales fell." });
  });

  it("refuses a setting that is not on the list, and writing without the scope", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    for (const settings of [{ panels: [] }, { canvas: {} }, { showNotes: "yes" }]) {
      await expect(saveWidgetSettingsWithKey(k, board, { view: "note", settings })).rejects.toBeInstanceOf(Unusable);
    }
    await expect(saveWidgetSettingsWithKey(await key(["dashboards:read"]), board, { view: "note" })).rejects.toBeInstanceOf(Forbidden);
  });

  it("writes no words for an assistant on a dashboard that takes Snapshots", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:write"]);
    await db().from("dashboards").update({ snapshot_every: "month" }).eq("id", board).throwOnError();
    await expect(saveWidgetSettingsWithKey(k, board, { view: "note", settings: { note: "Hello" } }, { assistant: true })).rejects.toBeInstanceOf(Unusable);
  });

  it("places no View Design for an assistant on a dashboard shown outside", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:write"]);
    await db().from("dashboards").update({ snapshot_every: "month" }).eq("id", board).throwOnError();
    for (const input of [{ view: "design", design: "Any" }, { view: "design" }]) {
      await expect(saveWidgetSettingsWithKey(k, board, input, { assistant: true })).rejects.toThrow("shown outside");
    }
  });

  it("takes each setting only in the words the views read", async () => {
    const { w, owner, board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    const metric = await w.metric(owner, { name: "Revenue" });
    const settings = { compare: ["prev", "yoy"], showNotes: "chart", slope: "metrics", period: "2026-05-01", note: "x" };
    expect((await saveWidgetSettingsWithKey(k, board, { view: "number", metrics: [metric.slug], settings })).settings).toMatchObject(settings);
    for (const bad of [{ compare: "yoy" }, { compare: ["nope"] }, { period: "May" }, { period: "2026-02-31" }, { showNotes: true }, { slope: true }, { scaleAs: "pie" }]) {
      await expect(saveWidgetSettingsWithKey(k, board, { view: "number", metrics: [metric.slug], settings: bad })).rejects.toBeInstanceOf(Unusable);
    }
  });

  it("guards the other ways of writing words the same way", async () => {
    const { w, owner, board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    const metric = await w.metric(owner, { name: "Revenue" });
    const plain = await addWidgetWithKey(k, board, { metrics: [metric.slug] });
    const finding = await addFindingWithKey(k, board, { metric: metric.slug });
    await db().from("dashboards").update({ snapshot_every: "month" }).eq("id", board).throwOnError();
    const call = { assistant: true };
    for (const attempt of [
      () => addWidgetWithKey(k, board, { metrics: [metric.slug], title: "Hi" }, call),
      () => addWidgetWithKey(k, board, { template: 1, fills: [[metric.slug]] }, call),
      () => updateWidgetWithKey(k, board, plain.id, { title: "Hi" }, call),
      () => addFindingWithKey(k, board, { metric: metric.slug, headline: "Hi" }, call),
      () => updateFindingWithKey(k, board, finding.id, { headline: "Hi" }, call),
      () => updateDashboardWithKey(k, board, { name: "Hi" }, call),
      () => updateDashboardWithKey(k, board, { intro: "Hi", font_set: null }, call),
    ]) await expect(attempt()).rejects.toThrow("shown outside");
    expect(await must(db().from("dashboards").select("name").eq("id", board).single())).toMatchObject({ name: "Weekly" });
  });

  it("lets a program write a dashboard's name there, and an assistant change what holds no words", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    await db().from("dashboards").update({ snapshot_every: "month" }).eq("id", board).throwOnError();
    await expect(updateDashboardWithKey(k, board, { font_set: null }, { assistant: true })).resolves.toMatchObject({ name: "Weekly" });
    await expect(updateDashboardWithKey(k, board, { name: "Monthly" })).resolves.toMatchObject({ name: "Monthly" });
  });

  it("leaves turning on automatic Snapshots and their interval to a person or a program, in one call or several", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    const call = { assistant: true };
    const refused = "does not turn on automatic Snapshots";
    const stored = () => must(db().from("dashboards").select("name, snapshot_every").eq("id", board).single());
    await expect(updateDashboardWithKey(k, board, { name: "Hi", snapshot_every: "month" }, call)).rejects.toThrow(refused);
    expect(await stored()).toMatchObject({ name: "Weekly", snapshot_every: null });
    await updateDashboardWithKey(k, board, { snapshot_every: "month" });
    await expect(updateDashboardWithKey(k, board, { snapshot_every: "quarter" }, call)).rejects.toThrow(refused);
    await expect(updateDashboardWithKey(k, board, { snapshot_every: "month", snapshot_wait_days: 3 }, call)).resolves.toMatchObject({ snapshot_every: "month" });
    await updateDashboardWithKey(k, board, { snapshot_every: null }, call);
    await updateDashboardWithKey(k, board, { name: "Hi" }, call);
    await expect(updateDashboardWithKey(k, board, { snapshot_every: "month" }, call)).rejects.toThrow(refused);
    expect(await stored()).toMatchObject({ name: "Hi", snapshot_every: null });
  });

  it("neither reads nor changes a widget over a number the key may not read", async () => {
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); });
    const s = await offeredSetup(cleanups);
    await s.offer();
    const widget = await placeWidget(s.mine, s.board, { type: "spec", template: "number", metricIds: [s.metric.id], settings: {} });
    const k = (await actorForKey((await createAccessKey(s.mine, { name: "Assistant", scopes: ["dashboards:read", "dashboards:write"], expiresOn: inDays(30) })).secret)) as KeyActor;
    await expect(getWidgetSettingsWithKey(k, s.board, widget)).rejects.toBeInstanceOf(Unusable);
    await expect(saveWidgetSettingsWithKey(k, s.board, { widget, settings: { showNotes: true } })).rejects.toBeInstanceOf(Unusable);
    const row = await must(db().from("widgets").select("settings").eq("id", widget).single());
    expect((row!.settings as { showNotes?: boolean }).showNotes).toBeUndefined();
  });

  it("pins an analysis by slugs, reads it back without ids, and refuses a hidden Metric and a key that may not save analyses", async () => {
    const { w, owner, board, key } = await setup();
    const other = await w.person("member");
    const orders = await w.metric(owner, { name: "Orders" });
    const visitors = await w.metric(owner, { name: "Visitors" });
    const hidden = await w.metric(other, { name: "Payroll secret" });
    const k = await key(["dashboards:read", "dashboards:write", "analyses:write"]);
    const ask = (metric: { slug: string }) => ({ view: "analysis", settings: { analysis: { method: "forecast", slots: { metric: [metric.slug] } } } });
    const made = await saveWidgetSettingsWithKey(k, board, ask(orders));
    expect(made).toMatchObject({ view: "analysis", settings: { analysis: { method: "forecast", slots: { metric: [orders.slug] } } }, leftOut: [] });
    const changed = await saveWidgetSettingsWithKey(k, board, { widget: made.id, ...ask(visitors) });
    expect(changed.settings).toMatchObject({ analysis: { slots: { metric: [visitors.slug] } } });
    expect((await db().from("widgets").select("metric_ids").eq("id", made.id).single()).data!.metric_ids).toEqual([visitors.id]);
    await expect(saveWidgetSettingsWithKey(k, board, ask(hidden))).rejects.toBeInstanceOf(Forbidden);
    await expect(saveWidgetSettingsWithKey(k, board, { widget: made.id, ...ask(hidden) })).rejects.toBeInstanceOf(Forbidden);
    await expect(saveWidgetSettingsWithKey(await key(["dashboards:write"]), board, ask(orders))).rejects.toBeInstanceOf(Forbidden);
    await expect(saveWidgetSettingsWithKey(k, board, { view: "analysis" })).rejects.toBeInstanceOf(Unusable);
  });

  it("writes and reads a Finding's Panels by slug, refusing a hidden Metric, an unknown part and an assistant's words shown outside", async () => {
    const { w, owner, board, key } = await setup();
    const orders = await w.metric(owner, { name: "Orders" });
    const hidden = await w.metric(await w.person("member"), { name: "Payroll secret" });
    const k = await key(["dashboards:read", "dashboards:write"]);
    const panel = (slug: string, more: object = {}) => ({ view: "story", settings: { panels: [{ type: "line", metrics: [slug], periods: 6, ...more }] } });
    const made = await saveWidgetSettingsWithKey(k, board, panel(orders.slug, { title: "Orders", refLine: { kind: "target" } }));
    expect(made.settings.panels).toEqual([{ type: "line", metrics: [orders.slug], periods: 6, title: "Orders", refLine: { kind: "target" } }]);
    expect(made.leftOut).toEqual([]);
    expect((await db().from("widgets").select("metric_ids").eq("id", made.id).single()).data!.metric_ids).toEqual([orders.id]);
    await expect(saveWidgetSettingsWithKey(k, board, panel(hidden.slug))).rejects.toBeInstanceOf(Unusable);
    await expect(saveWidgetSettingsWithKey(k, board, panel(orders.slug, { metricIds: [hidden.id] }))).rejects.toBeInstanceOf(Unusable);
    for (const type of ["row", "period", "rule"]) await expect(saveWidgetSettingsWithKey(k, board, panel(orders.slug, { annotations: [{ kind: "ring", anchor: { type } }] }))).rejects.toBeInstanceOf(Unusable);
    await db().from("dashboards").update({ snapshot_every: "week" }).eq("id", board);
    await expect(saveWidgetSettingsWithKey(k, board, { widget: made.id, ...panel(orders.slug, { title: "New words" }) }, { assistant: true })).rejects.toThrow();
  });

  it("sets a Tag as the source by name, only a Tag on a Metric a program may read", async () => {
    const { w, owner, board, key } = await setup();
    const orders = await w.metric(owner, { name: "Orders" });
    const other = await w.person("member");
    const hidden = await w.metric(other, { name: "Payroll secret" });
    await changeMetricTags(w.actor(owner, "owner"), orders.id, "add", ["Sales"]);
    await changeMetricTags(w.actor(other, "member"), hidden.id, "add", ["Salaries"]);
    const k = await key(["dashboards:read", "dashboards:write"]);
    const made = await saveWidgetSettingsWithKey(k, board, { view: "scoreboard", settings: { tagSource: "sales" } });
    expect(made.settings.tagSource).toBe("Sales");
    expect((await db().from("widgets").select("metric_ids").eq("id", made.id).single()).data!.metric_ids).toEqual([]);
    await expect(saveWidgetSettingsWithKey(k, board, { view: "scoreboard", settings: { tagSource: "Salaries" } })).rejects.toBeInstanceOf(Unusable);
    const listed = await saveWidgetSettingsWithKey(k, board, { widget: made.id, metrics: [orders.slug], settings: { tagSource: null } });
    expect(listed.settings.tagSource).toBeUndefined();
  });
});

describe("rating settings and Metric source settings through a key", () => {
  it("sets each on its view, reads it back and switches between all and a list", async () => {
    const { w, owner, board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write", "metrics:read"]);
    const metric = await w.metric(owner, { name: "Revenue" });
    const changed = await saveWidgetSettingsWithKey(k, board, { view: "what-changed", settings: { metricSource: "all", changeWindow: "since", changeSince: "2026-01-01" } }, { assistant: true });
    expect(changed.settings).toMatchObject({ metricSource: "all", changeWindow: "since", changeSince: "2026-01-01" });
    expect(changed.leftOut).toEqual([]);
    await expect(saveWidgetSettingsWithKey(k, board, { widget: changed.id, metrics: [metric.slug] })).rejects.toThrow("not both");
    await expect(saveWidgetSettingsWithKey(k, board, { widget: changed.id, settings: { metricSource: null } })).rejects.toThrow("instead of all");
    const listed = await saveWidgetSettingsWithKey(k, board, { widget: changed.id, metrics: [metric.slug], settings: { metricSource: null } });
    expect(listed.settings.metricSource).toBeUndefined();
    const table = await saveWidgetSettingsWithKey(k, board, { view: "variance-table", metrics: [metric.slug], settings: { varianceBack: 0, varianceColumns: ["target"] } });
    expect(table.settings).toMatchObject({ varianceBack: 0, varianceColumns: ["target"] });
  });

  it("refuses a setting on another view or of the wrong shape, and a Scale no Rating there is on", async () => {
    const { w, owner, board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    const metric = await w.metric(owner, { name: "Revenue" });
    const bad: [string, Record<string, unknown>][] = [
      ["number", { metricSource: "all" }], ["number", { ratingSource: "all" }], ["overdue-board", { changeWindow: "week" }],
      ["what-changed", { metricSource: "some" }], ["what-changed", { changeSince: "2026-01-01" }], ["what-changed", { changeSince: "May" }], ["what-changed", { changeWindow: "since", changeSince: "2026-13-45" }],
      ["variance-table", { varianceBack: 12 }], ["variance-table", { varianceColumns: ["target", "target"] }], ["goals-heatmap", { heatmapPeriod: "hour" }],
      ["goals-then-now", { thenNowScale: "0123456789abcdef" }], ["goals-then-now", { thenNowScale: "x" }],
    ];
    for (const [view, settings] of bad) await expect(saveWidgetSettingsWithKey(k, board, { view, metrics: [metric.slug], settings })).rejects.toBeInstanceOf(Unusable);
  });
});
