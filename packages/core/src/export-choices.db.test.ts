// What the Scheduled Export screens read before saving (spec 0132, ticket #3520): only Metrics every Member sees are named or
// counted, only for Owners and Admins.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { createDerivedMetric } from "./derived-metrics";
import { db } from "./db";
import { estimateExport, exportChoices, exportScreenRules } from "./export-choices";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
}, 120_000);

async function forEveryone(workspaceId: string, metricId: number) {
  const group = (await must(db().from("groups").select("id").eq("workspace_id", workspaceId).eq("everyone", true).single()))!;
  await must(db().from("shares").insert({ workspace_id: workspaceId, object_type: "metric", object_id: metricId, group_id: group.id, role: "viewer" }));
}

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const shared = await w.metric(owner);
  const hidden = await w.metric(owner);
  await forEveryone(w.id, shared.id);
  return { w, owner, a: w.actor(owner), shared, hidden };
}

describe("choosing what a Scheduled Export writes", () => {
  it("names only the Metrics every Member sees and counts the others without a name", async () => {
    const { a, shared, hidden } = await setup();
    expect((await exportChoices(a)).metrics.map((m) => m.id)).toEqual([shared.id]);
    const e = await estimateExport(a, { metricIds: [shared.id, hidden.id, "1", -2], tagIds: "no", format: "csv" });
    expect(e).toMatchObject({ metrics: 1, leftOut: 1, rows: 0, tooMuch: false });
    expect(e.bytes).toBeGreaterThan(0);
    expect(await exportScreenRules(a)).toEqual({ push: true, why: null });
  });

  it("counts no value of a hidden Metric or of a calculated Metric's hidden input", async () => {
    const { w, a, shared, hidden } = await setup();
    await w.value(shared.id, "2026-10-01", 1);
    for (const period of ["2026-09-01", "2026-10-01", "2026-11-01"]) await w.value(hidden.id, period, 2);
    const derived = await createDerivedMetric(a, { name: "Twice", formula: `{${hidden.slug}} * 2` });
    await forEveryone(w.id, derived.id);
    // As a run: the calculated Metric is shared, so it is given out; its hidden input's values are not counted.
    expect(await estimateExport(a, { metricIds: [shared.id, hidden.id], format: "csv" })).toMatchObject({ metrics: 1, leftOut: 1, rows: 1 });
    expect(await estimateExport(a, { metricIds: [derived.id], format: "csv" })).toMatchObject({ metrics: 1, leftOut: 0, rows: 0 });
  });

  it("only counts a withheld calculated Metric as left out", async () => {
    const { w, owner, a, shared } = await setup();
    const other = await w.person("member");
    const source = await w.metric(other, { name: "Source" });
    await w.value(source.id, "2026-10-01", 4);
    await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: source.id, user_id: owner, role: "editor" }));
    const derived = await createDerivedMetric(a, { name: "Twice", formula: `{${source.slug}} * 2` });
    await forEveryone(w.id, derived.id);
    await w.unshare(source.id, owner);
    expect((await exportChoices(a)).metrics.map((m) => m.id)).toEqual([shared.id]);
    expect(await estimateExport(a, { metricIds: [derived.id], format: "csv" })).toMatchObject({ metrics: 0, leftOut: 1, rows: 0 });
  });

  it("refuses Members", async () => {
    const { w } = await setup();
    const member = w.actor(await w.person("member"), "member");
    for (const read of [exportChoices(member), estimateExport(member, {}), exportScreenRules(member)]) await expect(read).rejects.toThrow(Forbidden);
  });
});
