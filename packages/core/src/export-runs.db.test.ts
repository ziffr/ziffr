// Export Runs against the real database (spec 0132, ticket #3516; GLOSSARY: Export Run): what a run holds judged at run time,
// deletion when it may no longer be seen, another Workspace, expiry, the size limit at its edge, one run per due time, sealed
// storage, and formula cells in CSV.
import { afterEach, describe, expect, it, vi } from "vitest";
import { archiveMetric } from "./archived-metrics";
import { db } from "./db";
import { listExportRuns, openExportRunFile, readExportRunFile, runDueExports, runScheduledExportNow, type ExportRun } from "./export-runs";
import { createDerivedMetric } from "./derived-metrics";
import { deleteMetric } from "./metrics";
import { setOfferBeyondMembers } from "./offers";
import { createScheduledExport, deleteScheduledExport, updateScheduledExport, type ScheduledExportInput } from "./scheduled-exports";
import { workspace } from "./test/db-fixtures";
import { must, offeredSetup } from "./test/offered-fixtures";
import { createTotal } from "./total-changes";

// A test may set the size limit to any number of bytes; everything else is read as always.
const limit = vi.hoisted(() => ({ mb: undefined as number | undefined, rows: undefined as number | undefined }));
vi.mock("./metric-values-export", async (original) => {
  const real = await original<typeof import("./metric-values-export")>();
  return { ...real, get EXPORT_VALUE_ROWS() { return limit.rows ?? real.EXPORT_VALUE_ROWS; } };
});
vi.mock("./scheduled-export-settings", async (original) => {
  const real = await original<typeof import("./scheduled-export-settings")>();
  return { ...real, exportNumber: (...args: Parameters<typeof real.exportNumber>) => (args[0] === real.EXPORT_MAX_MB && limit.mb ? limit.mb : real.exportNumber(...args)) };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  limit.mb = undefined;
  limit.rows = undefined;
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
}, 120_000);

type W = Awaited<ReturnType<typeof workspace>>;
async function forEveryone(workspaceId: string, metricId: number) {
  const group = (await must(db().from("groups").select("id").eq("workspace_id", workspaceId).eq("everyone", true).single()))!;
  await must(db().from("shares").insert({ workspace_id: workspaceId, object_type: "metric", object_id: metricId, group_id: group.id, role: "viewer" }));
}
const input = (over: Partial<ScheduledExportInput>): ScheduledExportInput => ({ name: "Warehouse", schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv", ...over });

async function setup(over: Partial<ScheduledExportInput> = {}) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const a = w.actor(owner);
  const metric = await w.metric(owner, { name: "Orders", unit: "EUR", decimals: 1 });
  await forEveryone(w.id, metric.id);
  await w.value(metric.id, "2026-01-01", 1234.5);
  const { id } = await createScheduledExport(a, input({ metricIds: [metric.id], ...over }));
  return { w, owner, a, metric, id };
}
const text = async (ws: string, run: ExportRun, name: string) => (await openExportRunFile(ws, run.id, name))?.content;
const stored = async (runId: string) => (await must(db().from("export_run_chunks").select("content").eq("run_id", runId)))!;
const one = async (w: W, id: string) => (await must(db().from("export_runs").select("*").eq("workspace_id", w.id).eq("id", id).single())) as { files_deleted_reason: string | null };

describe("what a run holds", () => {
  it("writes the recorded values and the Metrics, the manifest last, sealed", async () => {
    const { w, a, metric, id } = await setup();
    await w.value(metric.id, "2026-02-01", 5);
    await must(db().from("period_states").insert({ metric_id: metric.id, period_start: "2026-02-01", state: "approval", workspace_id: w.id }));
    const run = await runScheduledExportNow(a, id);
    expect(run).toMatchObject({ status: "ready", number: 1, trigger: "now", rows: 1, metrics: 1, leftOut: 0 });
    expect(run.files.map((f) => f.name)).toEqual(["values.csv", "metrics.csv", "manifest.json"]);
    const values = (await text(w.id, run, "values.csv"))!;
    expect(values).toContain(`"${metric.slug}","2026-01-01","2026-01-31","1234.5","","EUR",`);
    expect(values).not.toContain("2026-02-01");
    const manifest = JSON.parse((await text(w.id, run, "manifest.json"))!);
    expect(manifest).toMatchObject({ format_version: 1, export_id: id, run_number: 1, left_out: [] });
    expect(manifest.files[0].sha256).toBe(run.files[0].sha256);
    expect((await stored(run.id)).every((c) => (c.content as string).startsWith("w1."))).toBe(true);
    expect((await readExportRunFile(a, run.id, "values.csv")).content).toBe(values);
    const log = await must(db().from("audit_events").select("kind").eq("workspace_id", w.id).eq("object_type", "scheduled_export").order("id"));
    expect(log!.map((e) => e.kind)).toEqual(["scheduled_export.created", "scheduled_export.run_now", "scheduled_export.file_read"]);
  });

  it("escapes cells a spreadsheet would run, and writes JSON when asked", async () => {
    const { w, owner, a } = await setup();
    const bad = await w.metric(owner, { name: "=HYPERLINK(\"x\")" });
    await forEveryone(w.id, bad.id);
    await w.value(bad.id, "2026-01-01", -3);
    const csv = await createScheduledExport(a, input({ name: "C", metricIds: [bad.id] }));
    const run = await runScheduledExportNow(a, csv.id);
    expect(await text(w.id, run, "metrics.csv")).toContain("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(await text(w.id, run, "values.csv")).toContain('"-3"');
    const json = await createScheduledExport(a, input({ name: "J", metricIds: [bad.id], format: "json" }));
    const second = await runScheduledExportNow(a, json.id);
    expect(JSON.parse((await text(w.id, second, "values.json"))!).rows).toEqual([expect.objectContaining({ value: -3 })]);
  });

  it("judges every run by what every Member sees then", async () => {
    const { w, a, metric, id } = await setup();
    const first = await runScheduledExportNow(a, id);
    await must(db().from("shares").delete().eq("workspace_id", w.id).eq("object_type", "metric").eq("object_id", metric.id));
    // What was written is deleted at once, and refused.
    expect(await stored(first.id)).toEqual([]);
    expect((await one(w, first.id)).files_deleted_reason).toBe("not_visible");
    expect(await openExportRunFile(w.id, first.id, "values.csv")).toBeNull();
    await expect(readExportRunFile(a, first.id, "values.csv")).rejects.toThrow("That file was not found.");
    const next = await runScheduledExportNow(a, id);
    expect(next).toMatchObject({ status: "ready", rows: 0, metrics: 0, leftOut: 1 });
    expect(JSON.parse((await text(w.id, next, "manifest.json"))!).left_out).toEqual([{ metric_id: metric.id, reason: "not_shared" }]);
    expect(await text(w.id, next, "values.csv")).not.toContain("1234.5");
  });

  it("leaves out an Archived Metric by name, and deletes what held it", async () => {
    const { w, a, metric, id } = await setup();
    const first = await runScheduledExportNow(a, id);
    await archiveMetric(a, metric.id);
    expect((await one(w, first.id)).files_deleted_reason).toBe("metric_archived");
    const next = await runScheduledExportNow(a, id);
    expect(JSON.parse((await text(w.id, next, "manifest.json"))!).left_out).toEqual([{ metric_id: metric.id, name: "Orders", reason: "archived" }]);
  });

  it("carries an Offered Metric only while its Offer reaches beyond members", async () => {
    const s = await offeredSetup(cleanups);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    const offer = await s.offer({ beyond_members: true });
    const a = s.actor(s.maker, "owner");
    const { id } = await createScheduledExport(a, input({ metricIds: [s.metric.id] }));
    const run = await runScheduledExportNow(a, id);
    expect(run).toMatchObject({ status: "ready", metrics: 1, rows: 2 });
    expect(await text(s.target, run, "values.csv")).toContain(`"offered-${s.metric.id}","2026-02-01","2026-02-28","20",`);
    const srcOwner = { personId: s.owner, workspaceId: s.src.id, role: "owner" as const };
    await setOfferBeyondMembers(srcOwner, offer.id, false);
    expect(await openExportRunFile(s.target, run.id, "values.csv")).toBeNull();
    const next = await runScheduledExportNow(a, id);
    expect(next).toMatchObject({ metrics: 0, rows: 0, leftOut: 1 });
    expect(await text(s.target, next, "manifest.json")).not.toContain("Zebra");
  }, 120_000);
});

describe("made-up values", () => {
  it("never go into a file, nor does a formula calculated from them", async () => {
    const { w, owner, a, metric, id } = await setup();
    const real = await w.metric(owner, { name: "Real", slug: "real-numbers" });
    await w.value(real.id, "2026-03-01", 7);
    await must(db().from("observations").insert({ workspace_id: w.id, metric_id: metric.id, period_start: "2026-03-01", value: 4711, submitter_id: a.personId, source: "web_form", made_up: true }));
    const derived = await createDerivedMetric(a, { name: "Twice", formula: `{${metric.slug}} * 2`, period: "month" });
    await forEveryone(w.id, real.id);
    await forEveryone(w.id, derived.id);
    await updateScheduledExport(a, id, input({ metricIds: [metric.id, real.id, derived.id] }));
    const values = (await text(w.id, await runScheduledExportNow(a, id), "values.csv"))!;
    expect(values).toContain(`"${real.slug}","2026-03-01"`);
    expect(values).toContain(`"${metric.slug}","2026-01-01"`);
    expect(values).not.toContain("4711");
    expect(values).not.toContain("9422");
    expect(values).not.toContain(`"${derived.slug}"`);
  });
});

describe("who and how long", () => {
  it("gives another Workspace nothing", async () => {
    const { w, a, id } = await setup();
    const other = await setup();
    const run = await runScheduledExportNow(a, id);
    expect(await openExportRunFile(other.w.id, run.id, "values.csv")).toBeNull();
    await expect(readExportRunFile(other.a, run.id, "values.csv")).rejects.toThrow("That file was not found.");
    await expect(runScheduledExportNow(other.a, id)).rejects.toThrow("That Scheduled Export was not found.");
    expect((await listExportRuns(other.a, id))).toEqual([]);
    await expect(listExportRuns(w.actor(await w.person("member"), "member"))).rejects.toThrow("Only Owners and Admins");
  });

  it("refuses a file past its time before it is deleted, then deletes it", async () => {
    const { w, a, id } = await setup();
    const run = await runScheduledExportNow(a, id);
    expect(Date.parse(run.expiresAt) - Date.parse(run.createdAt)).toBeGreaterThan(47 * 3_600_000);
    await must(db().from("export_runs").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", run.id));
    expect(await openExportRunFile(w.id, run.id, "values.csv")).toBeNull();
    expect((await stored(run.id)).length).toBeGreaterThan(0);
    await runDueExports(new Date());
    expect(await stored(run.id)).toEqual([]);
    expect((await listExportRuns(a, id)).find((r) => r.id === run.id)).toMatchObject({ filesDeletedReason: "expired", status: "ready" });
  });

  it("deletes the files with a deleted Metric, Scheduled Export or closed Workspace", async () => {
    const x = await setup();
    const first = await runScheduledExportNow(x.a, x.id);
    await deleteMetric(x.a, x.metric.id, "Orders");
    expect(await stored(first.id)).toEqual([]);
    const y = await setup();
    const second = await runScheduledExportNow(y.a, y.id);
    await deleteScheduledExport(y.a, y.id);
    expect(await stored(second.id)).toEqual([]);
    expect((await one(y.w, second.id)).files_deleted_reason).toBe("export_deleted");
    const z = await setup();
    const third = await runScheduledExportNow(z.a, z.id);
    await must(db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", z.w.id));
    expect(await stored(third.id)).toEqual([]);
    await expect(runScheduledExportNow(z.a, z.id)).rejects.toThrow("closed");
  });

  it("holds exactly the size limit and not one byte more", async () => {
    const { a, w, id } = await setup();
    const size = (await runScheduledExportNow(a, id)).size!;
    limit.mb = size / 1024 / 1024;
    expect((await runScheduledExportNow(a, id)).status).toBe("ready");
    limit.mb = (size - 1) / 1024 / 1024;
    const over = await runScheduledExportNow(a, id);
    expect(over).toMatchObject({ status: "failed", failure: "too_large", size: null, files: [] });
    expect(over.reason).toContain("Nothing was written");
    expect(await stored(over.id)).toEqual([]);
    expect(await openExportRunFile(w.id, over.id, "values.csv")).toBeNull();
  });
});

describe("what a value rests on", () => {
  const leftOut = async (ws: string, run: ExportRun) => JSON.parse((await text(ws, run, "manifest.json"))!).left_out;

  it("gives a closed Total only while every part is seen, and deletes files when a part is not or it is closed", async () => {
    const { w, owner, a, metric } = await setup();
    const hidden = await w.metric(owner, { name: "Secret", unit: "EUR", decimals: 1 });
    await forEveryone(w.id, hidden.id);
    await w.value(hidden.id, "2026-01-01", 1000);
    const total = await createTotal(a, { name: "All", parts: [metric.id, hidden.id] });
    await forEveryone(w.id, total.id);
    const { id } = await createScheduledExport(a, input({ name: "T", metricIds: [total.id] }));
    const first = await runScheduledExportNow(a, id);
    expect(first).toMatchObject({ metrics: 1, rows: 1 });
    expect(await text(w.id, first, "values.csv")).toContain('"2234.5"');
    await must(db().from("shares").delete().eq("workspace_id", w.id).eq("object_id", hidden.id).eq("object_type", "metric"));
    expect(await stored(first.id)).toEqual([]);
    const closed = await runScheduledExportNow(a, id);
    expect(closed).toMatchObject({ metrics: 0, rows: 0, leftOut: 1 });
    expect(await leftOut(w.id, closed)).toEqual([{ metric_id: total.id, name: "All", reason: "not_shared" }]);
    await must(db().from("metrics").update({ total_opened_at: new Date().toISOString() }).eq("id", total.id));
    const open = await runScheduledExportNow(a, id);
    expect(open).toMatchObject({ metrics: 1, rows: 1 });
    await must(db().from("metrics").update({ total_opened_at: null }).eq("id", total.id));
    expect(await stored(open.id)).toEqual([]);
    expect(await openExportRunFile(w.id, open.id, "values.csv")).toBeNull();
  }, 120_000);

  it("leaves out a Derived Metric whose owner may no longer edit an input", async () => {
    const { w, owner, a } = await setup();
    const other = await w.person("member");
    const source = await w.metric(other, { name: "Source" });
    await w.value(source.id, "2026-01-01", 4321);
    await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: source.id, user_id: owner, role: "editor" }));
    const derived = await createDerivedMetric(a, { name: "Twice", formula: `{${source.slug}} * 2` });
    await forEveryone(w.id, derived.id);
    const { id } = await createScheduledExport(a, input({ name: "D", metricIds: [derived.id] }));
    const first = await runScheduledExportNow(a, id);
    expect(await text(w.id, first, "values.csv")).toContain('"8642"');
    await w.unshare(source.id, owner);
    expect(await stored(first.id)).toEqual([]);
    const next = await runScheduledExportNow(a, id);
    expect(next).toMatchObject({ metrics: 0, rows: 0 });
    expect(await leftOut(w.id, next)).toEqual([{ metric_id: derived.id, name: "Twice", reason: "not_shared" }]);
  }, 120_000);

  it("refuses more values than a run may read, before reading them", async () => {
    const { w, a, metric, id } = await setup();
    await w.value(metric.id, "2026-02-01", 5);
    limit.rows = 1;
    const over = await runScheduledExportNow(a, id);
    expect(over).toMatchObject({ status: "failed", failure: "too_large", files: [] });
    expect(over.reason).toContain("too many");
  });
});

describe("the job", () => {
  it("runs a due time once, however many calls come at once", async () => {
    const { a, w, id } = await setup({ schedule: { kind: "hourly" } });
    await must(db().from("scheduled_exports").update({ created_at: "2020-01-01T00:00:00Z", updated_at: "2020-01-01T00:00:00Z" }).eq("id", id));
    const now = new Date();
    await Promise.all([runDueExports(now), runDueExports(now), runDueExports(now)]);
    await runDueExports(now);
    const runs = await listExportRuns(a, id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ trigger: "schedule", status: "ready" });
    expect(await text(w.id, runs[0]!, "values.csv")).toContain("1234.5");
  }, 120_000);
});
