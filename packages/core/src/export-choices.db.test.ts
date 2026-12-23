// What the Scheduled Export screens read before saving (spec 0132, ticket #3520): only Metrics every Member sees are named or
// counted, only for Owners and Admins.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { createDerivedMetric } from "./derived-metrics";
import { db } from "./db";
import { estimateExport, exportChoices, exportScreenRules } from "./export-choices";
import { workspace } from "./test/db-fixtures";
import { must, offeredSetup } from "./test/offered-fixtures";
import { METRICS_PER_EXPORT } from "./scheduled-exports";
import { addMetricTags } from "./tags";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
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

  it("counts no Offered value that waits for approval in the source Workspace", async () => {
    const s = await offeredSetup(cleanups);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    await s.offer({ beyond_members: true });
    const estimate = () => estimateExport(s.actor(s.maker, "owner"), { metricIds: [s.metric.id], format: "csv" });
    expect(await estimate()).toMatchObject({ metrics: 1, leftOut: 0, rows: 2 });
    await must(db().from("period_states").insert({ metric_id: s.metric.id, period_start: "2026-02-01", state: "approval", workspace_id: s.src.id }));
    expect(await estimate()).toMatchObject({ metrics: 1, leftOut: 0, rows: 1 });
  });

  it("counts an Offered Metric as the run does, however many Offers came after it", async () => {
    const s = await offeredSetup(cleanups);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    await s.offer({ beyond_members: true });
    const newer = (await must(db().from("metrics").insert(Array.from({ length: 200 }, (_, i) => ({ slug: `later-${i}`, name: `Later ${i}`, owner_id: s.owner, workspace_id: s.src.id, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"] }))).select("id"))) as { id: number }[];
    await must(db().from("offers").insert(newer.map((m) => ({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: m.id, created_by: s.owner, beyond_members: true }))));
    const a = s.actor(s.maker, "owner");
    expect(await estimateExport(a, { metricIds: [s.metric.id], format: "csv" })).toMatchObject({ metrics: 1, leftOut: 0, rows: 2 });
    expect((await exportChoices(a)).metrics.map((m) => m.id)).toContain(s.metric.id);
  });

  it("counts no own value that waits for approval", async () => {
    const { w, a, shared } = await setup();
    await w.value(shared.id, "2026-09-01", 1);
    await w.value(shared.id, "2026-10-01", 2);
    await must(db().from("period_states").insert({ metric_id: shared.id, period_start: "2026-10-01", state: "submitted", workspace_id: w.id }));
    expect(await estimateExport(a, { metricIds: [shared.id], format: "csv" })).toMatchObject({ rows: 1 });
  });

  it("does not tell of private Metrics through a Tag", async () => {
    const { w, a, shared } = await setup();
    const other = await w.person("member");
    const secret = await w.metric(other);
    await addMetricTags(a, shared.id, ["Sales"]);
    await addMetricTags(w.actor(other, "member"), secret.id, ["Sales", "Hidden"]);
    const [sales] = (await exportChoices(a)).tags;
    const unseen = (await must(db().from("metric_tags").select("tag_id").eq("metric_id", secret.id).neq("tag_id", sales!.id).single()))!.tag_id;
    expect(await estimateExport(a, { tagIds: [sales!.id, unseen], format: "csv" })).toMatchObject({ metrics: 1, leftOut: 0 });
    // Ids up to the limit: a hidden Metric on the Tag must not tip it over.
    const filler = Array.from({ length: METRICS_PER_EXPORT - 1 }, (_, i) => 2_000_000_000 + i);
    expect(await estimateExport(a, { metricIds: [shared.id, ...filler], tagIds: [sales!.id], format: "csv" })).toMatchObject({ metrics: 1, leftOut: METRICS_PER_EXPORT - 1, tooMuch: false });
  });

  it("refuses Members", async () => {
    const { w } = await setup();
    const member = w.actor(await w.person("member"), "member");
    for (const read of [exportChoices(member), estimateExport(member, {}), exportScreenRules(member)]) await expect(read).rejects.toThrow(Forbidden);
  });
});
