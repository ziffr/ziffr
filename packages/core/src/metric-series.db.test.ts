// One Metric's series against the real database (GLOSSARY: Metric, Derived Metric, Total, Condensed Value): what its
// page reads is, for the Metric and everything it is computed from, exactly what the read of all Metrics gives the
// same person, and nothing is there for any other Metric.
import { afterEach, describe, expect, it } from "vitest";
import { allSeriesFor, metricSeriesFor } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { saveSeriesRows } from "./metrics";
import { share } from "./sharing";
import { storeCondensed, workspace } from "./test/db-fixtures";
import { getMetrics, withInputs } from "./workspace-data";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

/** Two inputs, a formula over them that reads a target, a formula of that formula, a Total whose target is its parts'
 * added up, a formula over the Total, and a Metric nothing reads. Ben sees one input; Cleo only calculated ones. */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member"); const cleo = await w.person("member");
  const revenue = await w.metric(sara, { name: "Revenue" });
  const cost = await w.metric(sara, { name: "Cost", target_min: 50 });
  const other = await w.metric(sara, { name: "Other" });
  const gap = await w.metric(sara, { name: "Gap", formula: `target({${revenue.slug}}) - {${revenue.slug}} + {${cost.slug}}`, sources: [], inputs_checked: true });
  const twice = await w.metric(sara, { name: "Twice", formula: `{${gap.slug}} * 2`, sources: [], inputs_checked: true });
  const total = await w.metric(sara, { name: "Both", aggregation: "sum", sources: [], formula: "{-}", total_targets: "parts" });
  const rows = [revenue, cost].map((m) => ({ total_id: total.id, part_id: m.id, workspace_id: w.id, first_period: "2020-01-01" }));
  expect((await db().from("total_parts").insert(rows)).error).toBeNull();
  const over = await w.metric(sara, { name: "Over", formula: `{${total.slug}} - {${cost.slug}}`, sources: [], inputs_checked: true });
  for (const [m, v] of [[revenue, 100], [cost, 40], [other, 3]] as const) {
    for (const [i, p] of ["2020-01-01", "2026-01-01", "2026-02-01"].entries()) await w.value(m.id, p, v + i);
  }
  await saveSeriesRows(w.actor(sara), revenue.id, "target", [{ period: "2020-01-01", value: 90 }, { period: "2026-01-01", value: 120 }], "Plan");
  await storeCondensed({ workspaceId: w.id }, { metricId: revenue.id, into: "quarter", span: "2020-01-01" });
  for (const m of [gap, total, over, cost]) await share(w.actor(sara), "metric", m.id, ben, "viewer");
  for (const m of [gap, twice, total, over]) await share(w.actor(sara), "metric", m.id, cleo, "viewer");
  return { w, sara, ben, cleo, revenue, cost, gap, twice, total, over };
}

/** Everything one read says of the Metrics `ids`. */
const of = (read: Awaited<ReturnType<typeof allSeriesFor>>, ids: number[]) =>
  ids.map((id) => {
    const metric = read.metrics.find((m) => m.id === id)!;
    return { metric, series: read.series[metric.slug], targets: read.targets[id], condensed: read.condensed[id] };
  });

describe("metricSeriesFor", () => {
  it("gives an owner, a restricted member and someone shared only calculated Metrics what the full read gives them", async () => {
    const s = await setup();
    const people: Actor[] = [s.w.actor(s.sara), s.w.actor(s.ben, "member"), s.w.actor(s.cleo, "member")];
    for (const actor of people) {
      const full = await allSeriesFor(actor);
      for (const m of [s.revenue, s.gap, s.twice, s.total, s.over]) {
        const one = await metricSeriesFor(actor, m.slug);
        // From the Workspace's own list: a reader's list names only the parts of a Total they see, while the read
        // (like the full one) works from every part.
        const needed = withInputs(await getMetrics(s.w.id), [m.id]);
        expect(of(one, needed)).toEqual(of(full, needed));
        expect(one.metrics).toEqual(full.metrics);
        // Nothing of any other Metric: no series, no target, no Condensed Value.
        const slugs = full.metrics.filter((x) => needed.includes(x.id)).map((x) => x.slug);
        expect(Object.keys(one.series).sort()).toEqual(slugs.sort());
        for (const id of [...Object.keys(one.targets), ...Object.keys(one.condensed)]) expect(needed).toContain(Number(id));
      }
    }
  });

  it("compares something real: values, a formula target, Condensed Values and a hidden Total", async () => {
    const s = await setup();
    const owner = await metricSeriesFor(s.w.actor(s.sara), s.gap.slug);
    expect(owner.series[s.gap.slug]).toContainEqual({ period: "2026-01-01", value: 120 - 101 + 41 });
    expect(owner.condensed[s.revenue.id]).toHaveLength(1);
    expect((await metricSeriesFor(s.w.actor(s.sara), s.over.slug)).series[s.total.slug].length).toBeGreaterThan(0);
    // Ben does not see Revenue, so the closed Total and the formula over it have no number for him.
    const ben = await metricSeriesFor(s.w.actor(s.ben, "member"), s.over.slug);
    expect([ben.series[s.total.slug], ben.series[s.over.slug]]).toEqual([[], []]);
  });

  it("gives no series for a slug the Workspace does not hold", async () => {
    const s = await setup();
    expect((await metricSeriesFor(s.w.actor(s.sara), "no-such-metric")).series).toEqual({});
  });
});
