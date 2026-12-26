// Demo Data (spec 0005 of Partner Kits, T5): while a Workspace holds it, nothing made up leaves the Workspace.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { type Actor } from "./actor";
import { createDashboard } from "./dashboards";
import { db } from "./db";
import { createDerivedMetric } from "./derived-metrics";
import { closedForOutsiders } from "./derived-offered";
import { runScheduledExportNow, openExportRunFile } from "./export-runs";
import { holdsBack } from "./held-sending";
import { mayHoldDemoData, removeDemoData } from "./kit-demo-data";
import { readOfferedMetrics } from "./offered-metrics";
import { createScheduledExport } from "./scheduled-exports";
import { openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";
import { must, offeredSetup } from "./test/offered-fixtures";
import { valuesCsv } from "./trial-end";
import { createViewLink, openViewLink } from "./view-links";

const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.reverse()) await c().catch(() => {}); });
const mark = (workspaceId: string) => must(db().from("workspaces").update({ kit_demo_data_at: new Date().toISOString() }).eq("id", workspaceId));

describe("a Workspace that holds demo data", () => {
  it("sends nothing, keeps View Links with a flag, and writes no made-up value into a file", async () => {
    const w = await workspace("Demo stays"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    const a = w.actor(owner);
    const metric = await w.metric(owner, { name: "Visitors" });
    const group = (await must(db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single()))!;
    await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric.id, group_id: group.id, role: "viewer" }));
    await w.value(metric.id, "2026-01-01", 111);
    await w.value(metric.id, "2026-02-01", 222);
    await must(db().from("observations").update({ made_up: true }).eq("metric_id", metric.id).eq("period_start", "2026-02-01"));
    const dashboard = await createDashboard(a, "Board");
    const link = await createViewLink(a, "dashboard", dashboard, { label: "", expires: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10), frozen: false });
    const token = link;
    expect((await openViewLink(token))?.demoData).toBe(false);
    const { id } = await createScheduledExport(a, { name: "Out", schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv", metricIds: [metric.id] });
    await mark(w.id);

    for (const way of ["email", "slack", "webhook", "calendar_link", "spreadsheet_link"] as const) expect(await holdsBack(w.id, way, { recipientId: owner })).toBe(true);
    expect(await holdsBack(w.id, "view_link")).toBe(false);
    expect((await openViewLink(token))?.demoData).toBe(true);

    const csv = await valuesCsv(w.id, null);
    expect(csv).toContain("111");
    expect(csv).not.toContain("222");
    const run = await runScheduledExportNow(a, id);
    expect(run).toMatchObject({ status: "ready", rows: 1 });
    expect((await openExportRunFile(w.id, run.id, "values.csv"))?.content).not.toContain("2026-02-01");
  });

  it("keeps the mark on a frozen View Link and a Snapshot after the demo data is gone", async () => {
    const w = await workspace("Demo frozen"); cleanups.push(w.cleanup);
    const a = w.actor(await w.person("owner"));
    const metric = await w.metric(a.personId, { name: "Visitors" });
    await w.value(metric.id, "2026-01-01", 111);
    const dashboard = await createDashboard(a, "Board");
    await must(db().from("widgets").insert({ owner_id: a.personId, workspace_id: w.id, dashboard_id: dashboard, template: "number", metric_ids: [metric.id] }));
    await mark(w.id);
    const expires = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const frozen = await createViewLink(a, "dashboard", dashboard, { label: "", expires, frozen: true });
    const snapshot = await takeSnapshot(a, dashboard, { kind: "month", start: "2026-01-01" });
    await showSnapshot(a, snapshot);
    const ofSnapshot = await createViewLink(a, "dashboard", dashboard, { label: "", expires, frozen: true, snapshotId: snapshot });
    await must(db().from("workspaces").update({ kit_demo_data_at: null }).eq("id", w.id));

    expect((await openViewLink(frozen))?.demoData).toBe(true);
    expect((await openViewLink(ofSnapshot))?.demoData).toBe(true);
    expect((await openSnapshot(a, snapshot)).demoData).toBe(true);
  });

  it("writes no calculation from a made-up input into a file, not even a later period's", async () => {
    const w = await workspace("Demo derived"); cleanups.push(w.cleanup);
    const a = w.actor(await w.person("owner"));
    const metric = await w.metric(a.personId, { name: "Visitors", slug: "visitors" });
    await w.value(metric.id, "2026-01-01", 100);
    await w.value(metric.id, "2026-02-01", 222);
    await must(db().from("observations").update({ made_up: true }).eq("metric_id", metric.id).eq("period_start", "2026-01-01"));
    const derived = await createDerivedMetric(a, { name: "Growth", formula: "change({visitors})" });
    const group = (await must(db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single())) as { id: string };
    for (const object_id of [metric.id, derived.id]) await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id, group_id: group.id, role: "viewer" }));
    const { id } = await createScheduledExport(a, { name: "Out", schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv", metricIds: [metric.id, derived.id] });
    await mark(w.id);
    const run = await runScheduledExportNow(a, id);
    const file = (await openExportRunFile(w.id, run.id, "values.csv"))?.content;
    expect(file).toContain("222");
    expect(file).not.toContain("122");
  });

  it("drops what waits to be sent when the demo data is removed", async () => {
    const w = await workspace("Demo drop"); cleanups.push(w.cleanup);
    const a = w.actor(await w.person("owner"));
    await mark(w.id);
    const sent = (await must(db().from("deliveries").insert({ connector: "email", recipient_id: a.personId, sender_id: a.personId, kind: "notice", workspace_id: w.id, subject: "Hi", body: "x", mail_state: "queued" }).select("id").single())) as { id: number };
    await removeDemoData(a);
    expect((await must(db().from("deliveries").select("mail_state").eq("id", sent.id).single()))!.mail_state).toBe("outbox");
  });

  it("serves no Offered Metric and feeds no calculation elsewhere", async () => {
    const s = await offeredSetup(cleanups);
    const offer = await s.offer({ allow_calculations: true });
    const read = async () => (await readOfferedMetrics(s.mine, [s.metric.id], "member"))[s.metric.id];
    const made = (await must(db().from("metrics").insert({ slug: "calc-demo", name: "Calc", workspace_id: s.mine.workspaceId, owner_id: s.mine.personId, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"], formula: `{offered:${s.metric.id}}`, uses_offered_inputs: true, offered_inputs: [{ metric: s.metric.id, offer: offer.id }] }).select("id").single())) as { id: number };
    expect(await read()).not.toBeNull();
    await mark(s.src.id);
    expect(await read()).toBeNull();
    const written = await db().rpc("write_calculated_values", { p_metric: made.id, p_workspace: s.mine.workspaceId, p_rows: [{ id: 9_300_000 + Math.floor(Math.random() * 100_000), period: "2026-02-01", value: 1, value_sealed: null, prev: null }] });
    expect(written.data).toBe(0);
    expect((await closedForOutsiders(s.mine.workspaceId, [made.id])).has(made.id)).toBe(true);
  });

  it("is not filled beside Condensed Values, and a made-up target never replaces one", async () => {
    const w = await workspace("Demo fill"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    const a: Actor = w.actor(owner);
    const metric = await w.metric(owner, { name: "Visitors" });
    const save = (period: string, value: number) => ({ period, value, sealed: null });
    const fill = async (saves: unknown[], ws = w.id) => (await db().rpc("fill_demo_targets", { p_metric: metric.id, p_workspace: ws, p_saves: saves }).throwOnError()).data;
    expect(await fill([save("2026-01-01", 5)])).toBe(1);
    expect(await fill([save("2026-01-01", 9), save("2026-02-01", 9)])).toBe(1);
    expect(await fill([save("2026-03-01", 9)], randomUUID())).toBe(0);
    const rows = await must(db().from("series_values").select("value, made_up, workspace_id").eq("metric_id", metric.id).order("period_start"));
    expect(rows!.map((r) => [Number(r.value), r.made_up, r.workspace_id])).toEqual([[5, true, w.id], [9, true, w.id]]);

    expect(await mayHoldDemoData(a)).toBe(true);
    await must(db().from("condensed_values").insert({ id: randomUUID(), workspace_id: w.id, metric_id: metric.id, period_start: "2020-01-01", period_end: "2020-03-31", span: "quarter", held: 1, of: 3, payload: "x" }));
    expect(await mayHoldDemoData(a)).toBe(false);
  });
});
