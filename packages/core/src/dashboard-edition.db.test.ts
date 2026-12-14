// A dashboard's Edition against the real database (GLOSSARY: Edition; spec 0074): it is worked out from what its viewer
// may see, so a Metric hidden from them changes nothing in it, and a value nobody approved is not scored.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { dashboardEdition } from "./dashboard-edition";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { share } from "./sharing";
import { visibleTags } from "./tag-sight";
import { setMetricTags } from "./tags";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 74).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

const MONTHS = Array.from({ length: 9 }, (_, i) => `2026-0${i + 1}-01`);
const LAST = MONTHS[8];

/** Sara owns two Metrics on a dashboard with a widget of all Metrics tagged `shop`, shared with Mia. */
async function setup() {
  const w = await workspace("Editions");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner");
  const mia = await w.person("member");
  const as = { sara: w.actor(sara, "owner"), mia: w.actor(mia, "member") };
  const withValues = async (name: string, values: number[], over: Record<string, unknown> = {}, periods = MONTHS) => {
    const m = await w.metric(sara, { name, ...over });
    for (const [i, v] of values.entries()) await w.value(m.id, periods[i], v);
    return m;
  };
  const sales = await withValues("Sales", [100, 102, 104, 106, 108, 110, 112, 114, 130], { target_min: 120 });
  const visits = await withValues("Visits", [50, 52, 50, 52, 50, 52, 50, 52, 55]);
  // One tagged Metric from the start, so that the tag exists and the widget can name it.
  await setMetricTags(as.sara, sales.id, ["shop"]);
  const dashboard = await createDashboard(as.sara, "Month");
  await placeWidget(as.sara, dashboard, { type: "metric", id: sales.id });
  await placeWidget(as.sara, dashboard, { type: "metric", id: visits.id });
  await placeWidget(as.sara, dashboard, { type: "spec", template: "matrix", metricIds: [], settings: { tagSource: { id: (await visibleTags(as.sara))[0].id } } });
  await share(as.sara, "dashboard", dashboard, mia, "viewer");
  const approval = async (metricId: number, period: string) => {
    const { error } = await db().from("period_states").insert({ workspace_id: w.id, metric_id: metricId, period_start: period, state: "approval" });
    expect(error).toBeNull();
  };
  return { ...w, sara, mia, as, sales, visits, dashboard, withValues, approval };
}

describe("a dashboard's Edition", () => {
  it("is not changed by a Metric hidden from the viewer", async () => {
    const t = await setup();
    const before = await dashboardEdition(t.as.mia, t.dashboard);
    expect(before.edition.lead?.metric).toBe(t.sales.id);

    // Tagged, so the widget draws them for Sara alone: a bigger move, a newer month, and enough weekly Metrics to be the
    // main Period if they counted.
    const loud = await t.withValues("Loud", [10, 11, 10, 11, 10, 11, 10, 11, 900, 5], { target_min: 20 }, [...MONTHS, "2026-10-01"]);
    const weekly = await Promise.all(["One", "Two", "Three"].map((name) => t.withValues(name, [1], { period: "week" }, ["2026-11-02"])));
    for (const m of [loud, ...weekly]) await setMetricTags(t.as.sara, m.id, ["shop"]);
    await t.approval(loud.id, LAST);

    const after = await dashboardEdition(t.as.mia, t.dashboard);
    expect(after.edition).toEqual(before.edition);
    expect(after.data.metrics.map((m) => m.id).sort((a, b) => a - b)).toEqual([t.sales.id, t.visits.id].sort((a, b) => a - b));
    // A month only the hidden Metric has is not one of Mia's.
    await expect(dashboardEdition(t.as.mia, t.dashboard, { period: "2026-10-01" })).rejects.toBeInstanceOf(Refused);
    // For Sara, who sees them, they do count.
    const hers = (await dashboardEdition(t.as.sara, t.dashboard)).edition;
    expect([hers.span, hers.periods[0]]).not.toEqual([before.edition.span, before.edition.periods[0]]);
  }, 120_000);

  it("steps back to an earlier period of the viewer's, and refuses another's dashboard", async () => {
    const t = await setup();
    const { edition } = await dashboardEdition(t.as.mia, t.dashboard, { period: MONTHS[7] });
    expect(edition.period).toBe(MONTHS[7]);
    expect(edition.periods).toEqual([...MONTHS].reverse());
    await expect(dashboardEdition(t.as.mia, t.dashboard, { period: "2026-09-02" })).rejects.toBeInstanceOf(Refused);
    const eve = await t.person("member");
    await expect(dashboardEdition(t.actor(eve, "member"), t.dashboard)).rejects.toBeInstanceOf(Forbidden);
  }, 120_000);

  it("scores no value that is not approved yet, nor one calculated from it", async () => {
    const t = await setup();
    const double = await t.metric(t.sara, { name: "Double", formula: `{${t.sales.slug}} * 2` });
    await placeWidget(t.as.sara, t.dashboard, { type: "metric", id: double.id }, undefined, { confirmReveal: true });
    await t.approval(t.sales.id, LAST);
    const { edition } = await dashboardEdition(t.as.mia, t.dashboard);
    // A held period has no number (spec 0107), so nothing is scored for it, nor for what is calculated from it.
    expect(edition.table.filter((e) => e.score !== null)).toEqual([]);
    expect(edition.table.map((e) => e.metric)).not.toContain(t.sales.id);
    expect([edition.lead, ...edition.stories, ...edition.briefs].filter(Boolean).map((e) => e!.metric)).toEqual([t.visits.id]);
  }, 120_000);

  it("takes from a Total only what the viewer's number counts", async () => {
    const t = await setup();
    const monthly = { aggregation: "last" };
    for (const m of [t.sales, t.visits]) expect((await db().from("metrics").update(monthly).eq("id", m.id)).error).toBeNull();
    // A part Mia does not see, which left the Total before any of these months.
    const former = await t.withValues("Former", [1], monthly, [LAST]);
    const total = await t.metric(t.sara, { name: "All", ...monthly, sources: [], formula: "{-}", total_targets: "own" });
    const parts = [[t.sales.id, "2026-01-01", null], [t.visits.id, "2026-01-01", null], [former.id, "2025-01-01", "2025-12-01"]] as const;
    const rows = parts.map(([part_id, first_period, last_period]) => ({ total_id: total.id, part_id, workspace_id: t.id, first_period, last_period }));
    expect((await db().from("total_parts").insert(rows)).error).toBeNull();
    const rest = await t.metric(t.sara, { name: "Rest", formula: `{${total.slug}} - 1`, sources: [], inputs_checked: true });
    await placeWidget(t.as.sara, t.dashboard, { type: "metric", id: rest.id }, undefined, { confirmReveal: true });
    const ofRest = async () => {
      const { edition, data } = await dashboardEdition(t.as.mia, t.dashboard);
      const entry = [edition.lead, ...edition.stories, ...edition.briefs, ...edition.table].find((e) => e?.metric === rest.id);
      return { edition, entry, sent: data.series[total.slug] !== undefined };
    };

    // First the Total is not hers, only the calculation reading it; then it is on the dashboard too.
    for (const sent of [false, true]) {
      if (sent) await placeWidget(t.as.sara, t.dashboard, { type: "metric", id: total.id }, undefined, { confirmReveal: true });
      const before = await ofRest();
      expect(before.sent).toBe(sent);
      expect(before.entry?.score).not.toBeNull();
      await t.approval(former.id, LAST);
      expect((await ofRest()).edition).toEqual(before.edition);
      await t.approval(t.sales.id, LAST);
      expect((await ofRest()).entry?.score ?? null).toBeNull();
      expect((await db().from("period_states").delete().eq("workspace_id", t.id)).error).toBeNull();
    }
  }, 120_000);
});
