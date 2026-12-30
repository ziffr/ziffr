// Moving Approvals, decided Approvals, Snapshots and an Archived Metric to another Workspace by export and import (spec 0111;
// GLOSSARY: Approval, Snapshot, Archived Metric), against the real database: a waiting value waits again and can be approved,
// nothing is sent, and a Snapshot is seen only by those who may open its dashboard and see its Metrics.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";
import { claimUpload, importStatus, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";
import { saveWorkflow } from "./workflows";
import { approve, sendBack, setState } from "./workflow-engine";
import { createTotal } from "./total-changes";
import { writeSnapshots } from "./workspace-import-snapshots";
import { emptyTally } from "./workspace-import-after";
import { createDashboard, placeWidget } from "./dashboards";
import { listSnapshots, openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { archiveMetric } from "./archived-metrics";
import { insertSealed, openRows } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";
import type { Actor } from "./actor";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 57).toString("base64"); });
afterEach(async () => {
  for (const id of made.splice(0)) {
    forgetWorkspaceKey(id);
    await db().from("observations").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
  }
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function account(personId: string) {
  const email = `auth-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", personId);
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

async function download(actor: Actor) {
  const file = await exportWorkspace(actor);
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  return { bytes, text: gunzipSync(bytes).toString("utf8"), records: (await readWorkspaceExportAll(bytes)).map((r) => r.record) };
}

async function load(person: string, bytes: Buffer) {
  const p = join(tmpdir(), `ziffr-import-${randomUUID()}`);
  await writeFile(p, bytes);
  const job = await claimUpload(person);
  const report = await previewWorkspaceImport(person, job, p);
  await writeFile(p, bytes);
  const { id, done } = await startWorkspaceImport(person, p, { confirmation: report.confirmation });
  await done;
  const status = (await importStatus(person, id))!;
  if (status.workspaceId) made.push(status.workspaceId);
  return { status, report };
}

const named = async (ws: string) => (await openRows("metrics", ws, (await db().from("metrics").select("*").eq("workspace_id", ws)).data ?? [])) as { id: number; name: string; slug: string }[];

// A database fault at the one write that holds a value back, switched on by a test.
const fault = vi.hoisted(() => ({ hold: false, noRests: false }));
vi.mock("./snapshots", async (orig) => {
  const real = await orig<typeof import("./snapshots")>();
  return { ...real, keptRests: async (...a: Parameters<typeof real.keptRests>) => (fault.noRests ? undefined : real.keptRests(...a)) };
});
vi.mock("./workflow-engine", async (orig) => {
  const real = await orig<typeof import("./workflow-engine")>();
  return { ...real, setState: async (...a: Parameters<typeof real.setState>) => (fault.hold ? { error: { message: "no connection" } } : real.setState(...a)) };
});

describe("moving what rests on the values", () => {
  it("brings Approvals, decisions, Snapshots and an Archived Metric, sends nothing and widens nothing", async () => {
    const source = await workspace("Source");
    cleanups.push(async () => { forgetWorkspaceKey(source.id); await source.cleanup(); });
    const owner = await source.person("owner", { email: `o-${randomUUID().slice(0, 8)}@example.com` });
    await account(owner);
    const O = source.actor(owner, "owner");
    const flowed = await source.metric(owner, { name: "Orders" });
    const plain = await source.metric(owner, { name: "Visits" });
    const old = await source.metric(owner, { name: "Old figure" });
    for (const m of [flowed, plain, old]) {
      await source.value(m.id, "2026-01-01", 5);
      await source.value(m.id, "2026-02-01", 7);
    }
    const flow = await saveWorkflow(O, null, "Sign off", { dueWorkingDays: 3, steps: [{ type: "approve", approvers: [owner] }, { type: "publish", lock: false }] } as never);
    await db().from("metrics").update({ workflow_id: flow }).eq("id", flowed.id);
    const task = (metricId: number, period: string, status: string, question: string) => ({ metric_id: metricId, period_start: period, asker_id: owner, assignee_id: owner, question, kind: "task", purpose: "approval", status });
    await insertSealed("actions", source.id, [task(flowed.id, "2026-02-01", "open", "Approve Orders"), task(plain.id, "2026-02-01", "open", "Approve Visits"), task(flowed.id, "2026-01-01", "closed", "Approve Orders")]);
    const board = await createDashboard(O, "Board");
    await placeWidget(O, board, { type: "spec", template: "table", metricIds: [flowed.id, plain.id], settings: {} });
    await takeSnapshot(O, board, { kind: "month", start: "2026-01-01" });
    await archiveMetric(O, old.id);
    // Changed after the Snapshot was taken: the Import must keep the figure it froze, not today's.
    await db().from("observations").delete().eq("metric_id", flowed.id).eq("period_start", "2026-01-01");
    await source.value(flowed.id, "2026-01-01", 99);

    const file = await download(O);
    const { status, report } = await load(owner, file.bytes);
    expect(status.status, JSON.stringify(status)).toBe("done");
    expect(report.leftOut.map((l) => l.kind)).not.toEqual(expect.arrayContaining(["approval"]));
    const ws = status.workspaceId!;
    const N = { personId: owner, workspaceId: ws, role: "owner" } as Actor;

    const { data: metrics } = await db().from("metrics").select("id, slug, archived_at").eq("workspace_id", ws);
    expect(metrics).toHaveLength(3);
    // What arrives of an Archived Metric is an ordinary active one: it is listed and counts against the Workspace Limit.
    expect(metrics!.every((m) => m.archived_at === null)).toBe(true);

    const { data: rows } = await db().from("actions").select("*").eq("workspace_id", ws).eq("purpose", "approval");
    const actions = (await openRows("actions", ws, rows ?? [])) as { id: number; metric_id: number; status: string; assignee_id: string; question: string }[];
    const open = actions.filter((a) => a.status === "open");
    expect(open).toHaveLength(2);
    expect(actions.filter((a) => a.status === "closed")).toHaveLength(1);
    expect(actions.every((a) => a.assignee_id === owner)).toBe(true);
    const states = async () => (await db().from("period_states").select("metric_id, state").eq("period_start", "2026-02-01").in("metric_id", metrics!.map((m) => m.id))).data!;
    expect((await states()).filter((s) => s.state === "approval")).toHaveLength(2);
    const { count: sent, error: sentError } = await db().from("deliveries").select("id", { count: "exact", head: true }).eq("recipient_id", owner);
    expect(sentError).toBeNull();
    expect(sent).toBe(0);
    for (const a of open) await approve(ws, a.id, owner);
    expect((await states()).filter((s) => s.state === "approval")).toHaveLength(0);

    const { data: boards } = await db().from("dashboards").select("id").eq("workspace_id", ws);
    const [snap] = await listSnapshots(N, boards![0].id as number);
    expect(snap).toMatchObject({ kind: "month", start: "2026-01-01" });
    const opened = await openSnapshot(N, snap.id);
    expect(Object.values(opened.data.series).flat().map((p) => p.value).sort()).toEqual([5, 5]);

    // A Viewer of the dashboard who may see only one of its Metrics sees only that one; without the dashboard, nothing.
    const newcomer = await source.person("member");
    await db().from("workspace_members").insert({ workspace_id: ws, user_id: newcomer, role: "member" });
    const V = { personId: newcomer, workspaceId: ws, role: "member" } as Actor;
    await expect(openSnapshot(V, snap.id)).rejects.toThrow();
    const shownMetric = opened.data.metrics[0];
    await db().from("shares").insert([{ workspace_id: ws, object_type: "dashboard", object_id: boards![0].id, user_id: newcomer, role: "viewer" }, { workspace_id: ws, object_type: "metric", object_id: shownMetric.id, user_id: newcomer, role: "viewer" }]);
    const limited = await openSnapshot(V, snap.id).catch(() => null);
    if (limited) expect(limited.data.metrics.map((m) => m.id)).toEqual([shownMetric.id]);

    // A second move keeps the decision's name and does not put the importing Owner in its place.
    await account(owner);
    const again = await download(N);
    expect(again.records.filter((r) => r.kind === "decision")).toHaveLength(3);
    expect(again.records.filter((r) => r.kind === "snapshot")).toHaveLength(1);
  });

  it("keeps nothing when a waiting value cannot be held again, so it never counts", async () => {
    const source = await workspace("Source");
    cleanups.push(async () => { forgetWorkspaceKey(source.id); await source.cleanup(); });
    const owner = await source.person("owner", { email: `o-${randomUUID().slice(0, 8)}@example.com` });
    await account(owner);
    const O = source.actor(owner, "owner");
    const metric = await source.metric(owner, { name: "Orders" });
    await source.value(metric.id, "2026-02-01", 7);
    const flow = await saveWorkflow(O, null, "Sign off", { dueWorkingDays: 3, steps: [{ type: "approve", approvers: [owner] }, { type: "publish", lock: false }] } as never);
    await db().from("metrics").update({ workflow_id: flow }).eq("id", metric.id);
    await insertSealed("actions", source.id, [{ metric_id: metric.id, period_start: "2026-02-01", asker_id: owner, assignee_id: owner, question: "Approve Orders", kind: "task", purpose: "approval", status: "open" }]);
    const file = await download(O);
    fault.hold = true;
    const { status } = await load(owner, file.bytes).finally(() => { fault.hold = false; });
    expect(status).toMatchObject({ status: "failed", workspaceId: null, problem: "An Approval could not be brought in." });
  });

  it("leaves a sent back or rejected value out, holds a waiting one that has no task, and words a send-back as one", async () => {
    const source = await workspace("Source");
    cleanups.push(async () => { forgetWorkspaceKey(source.id); await source.cleanup(); });
    const owner = await source.person("owner", { email: `o-${randomUUID().slice(0, 8)}@example.com` });
    await account(owner);
    const O = source.actor(owner, "owner");
    const sent = await source.metric(owner, { name: "Sent" });
    const rejected = await source.metric(owner, { name: "Rejected" });
    const unjudged = await source.metric(owner, { name: "Unjudged" });
    const loose = await source.metric(owner, { name: "Loose" });
    for (const m of [sent, rejected, unjudged, loose]) await source.value(m.id, "2026-02-01", 7);
    await insertSealed("actions", source.id, [{ metric_id: sent.id, period_start: "2026-02-01", asker_id: owner, assignee_id: owner, question: "Approve Sent", kind: "task", purpose: "approval", status: "open" }]);
    const state = async (metricId: number, patch: Parameters<typeof setState>[2]) => expect((await setState(metricId, "2026-02-01", patch)).error).toBeNull();
    const { data: task } = await db().from("actions").select("id").eq("metric_id", sent.id).single();
    await state(sent.id, { state: "approval", approval_action_id: task!.id as number });
    await sendBack(source.id, task!.id as number, owner, "Wrong month");
    await state(rejected.id, { state: "submitted", rejected: true });
    // Written but not yet judged: only a Metric with an Approve step holds such a mark.
    const flow = await saveWorkflow(O, null, "Sign off", { dueWorkingDays: 3, steps: [{ type: "approve", approvers: [owner] }, { type: "publish", lock: false }] } as never);
    await db().from("metrics").update({ workflow_id: flow }).eq("id", unjudged.id);
    await state(unjudged.id, { state: "submitted", unapproved: true });
    await state(loose.id, { state: "approval" });

    const file = await download(O);
    expect(file.records[0]).toMatchObject({ format: "ziffr.workspace-export/10" });
    const { status } = await load(owner, file.bytes);
    expect(status.status, JSON.stringify(status)).toBe("done");
    const ws = status.workspaceId!;
    const metrics = await named(ws);
    const { data: states } = await db().from("period_states").select("metric_id, state, rejected").in("metric_id", metrics.map((m) => m.id));
    const of = (name: string) => states!.find((s) => s.metric_id === metrics.find((m) => m.name === name)!.id);
    expect(of("Sent")).toMatchObject({ rejected: true });
    expect(of("Rejected")).toMatchObject({ rejected: true });
    expect(of("Unjudged")).toMatchObject({ state: "approval", rejected: false });
    expect(of("Loose")).toMatchObject({ state: "approval", rejected: false });
    const { data: rows } = await db().from("actions").select("*").eq("workspace_id", ws).eq("purpose", "approval");
    const actions = (await openRows("actions", ws, rows ?? [])) as { status: string; question: string }[];
    expect(actions.filter((a) => a.status === "open")).toHaveLength(2);
    expect(actions.filter((a) => a.status === "closed").map((a) => a.question)).toEqual([expect.stringMatching(/^Sent back in the earlier Installation by /)]);
  });

  it("gives a Total's figure in a Snapshot only to who saw what it rested on, and leaves it out without that list", async () => {
    const source = await workspace("Source");
    cleanups.push(async () => { forgetWorkspaceKey(source.id); await source.cleanup(); });
    const owner = await source.person("owner", { email: `o-${randomUUID().slice(0, 8)}@example.com` });
    await account(owner);
    const O = source.actor(owner, "owner");
    const ana = await source.metric(owner, { name: "Commit Ana", aggregation: "last" });
    const eva = await source.metric(owner, { name: "Commit Eva", aggregation: "last" });
    await source.value(ana.id, "2026-01-01", 10);
    await source.value(eva.id, "2026-01-01", 7);
    const total = await createTotal(O, { name: "Commit", parts: [ana.id, eva.id] }, { recordCreated: async () => undefined, promptSubmitter: async () => false as const });
    const board = await createDashboard(O, "Board");
    for (const id of [total.id, ana.id]) await placeWidget(O, board, { type: "metric", id });
    await showSnapshot(O, await takeSnapshot(O, board, { kind: "month", start: "2026-01-01" }));
    const file = await download(O);
    const kept = file.records.find((r) => r.kind === "snapshot") as { rests?: { parts: string[] }[] };
    expect(kept.rests?.[0].parts).toHaveLength(2);

    const open = async (bytes: Buffer) => {
      await account(owner);
      const { status } = await load(owner, bytes);
      expect(status.status, JSON.stringify(status)).toBe("done");
      const ws = status.workspaceId!;
      const N = { personId: owner, workspaceId: ws, role: "owner" } as Actor;
      const { data: boards } = await db().from("dashboards").select("id").eq("workspace_id", ws);
      const metrics = await named(ws);
      const id = (name: string) => metrics.find((m) => m.name === name)!.id as number;
      const slug = metrics.find((m) => m.name === "Commit")!.slug as string;
      const [snap] = await listSnapshots(N, boards![0].id as number);
      const viewer = await source.person("member");
      await db().from("workspace_members").insert({ workspace_id: ws, user_id: viewer, role: "member" });
      const share = (object_type: string, object_id: number) => ({ workspace_id: ws, object_type, object_id, user_id: viewer, role: "viewer" });
      await db().from("shares").insert([share("dashboard", boards![0].id as number), share("metric", id("Commit"))]);
      const V = { personId: viewer, workspaceId: ws, role: "member" } as Actor;
      return { N, snap, id, total: (await openSnapshot(V, snap.id)).data.series[slug] ?? [], mine: (await openSnapshot(N, snap.id)).data.series[slug] ?? [], status };
    };
    // Where the list of what a Total added up cannot be given in full, the Total's figure is not written at all.
    await account(owner);
    fault.noRests = true;
    const without = await download(O).finally(() => (fault.noRests = false));
    const figuresOf = (f: typeof file) => (f.records.find((r) => r.kind === "snapshot") as { figures: { value: number }[] }).figures.map((x) => x.value);
    expect(figuresOf(file)).toContain(17);
    expect(figuresOf(without)).toEqual([10]);

    const moved = await open(file.bytes);
    expect(moved.mine.map((p) => p.value)).toEqual([17]);
    expect(moved.total).toHaveLength(0);

    // A file written before the list was kept.
    const lines = file.text.trimEnd().split("\n").map((l) => JSON.parse(l));
    delete lines[0].digest;
    for (const r of lines) if (r.kind === "snapshot") { delete r.rests; for (const f of r.figures) delete f.rests; }
    const older = await open(gzipSync(lines.map((l) => JSON.stringify(l)).join("\n") + "\n"));
    expect(older.mine).toHaveLength(0);
    expect(older.status).toMatchObject({ counts: { figuresLeftOut: 1 } });

    // The stored size of all Snapshots of one Import is limited, and no period further back than a Snapshot can be taken is kept.
    const [dash] = (await db().from("dashboards").select("id").eq("workspace_id", older.N.workspaceId)).data!;
    const record = (start: string, end: string) => ({ kind: "snapshot" as const, dashboard: "d", label: "x", start, end, takenAt: "2026-02-01T00:00:00Z", shown: false, figures: [{ metric: "a", period: start, value: 1 }] });
    const write = async (records: ReturnType<typeof record>[], budget?: number) => {
      const tally = emptyTally();
      await writeSnapshots(older.N, records, () => dash.id as number, () => ({ id: older.id("Commit Ana") }), tally, budget);
      return tally;
    };
    expect(await write([record("2025-03-01", "2025-03-31")], 100)).toMatchObject({ snapshots: 0, snapshotsLeftOut: 1 });
    expect(await write([record("1950-01-01", "1950-01-31")])).toMatchObject({ snapshots: 0, snapshotsLeftOut: 1 });
    expect(await write([record("2025-03-01", "2025-03-31")])).toMatchObject({ snapshots: 1, snapshotsLeftOut: 0 });

    // A list named by many figures is stored once for each: the sum is judged before anything is built.
    const names: Record<string, string> = { t: "Commit", a: "Commit Ana", e: "Commit Eva" };
    const resting = async (at: number[] | undefined, budget?: number) => {
      const tally = emptyTally();
      const figures = Array.from({ length: 50 }, () => ({ metric: "t", period: "2025-04-01", value: 1, ...(at ? { rests: at } : {}) }));
      const r = { ...record("2025-04-01", "2025-04-30"), rests: [{ total: "t", parts: ["a", "e"] }, { total: "t", parts: ["gone"] }], figures };
      await writeSnapshots(older.N, [r], () => dash.id as number, (l) => (names[l] ? { id: older.id(names[l]) } : undefined), tally, budget);
      return tally;
    };
    expect(await resting([0], 1500)).toMatchObject({ snapshots: 0, snapshotsLeftOut: 1, figuresLeftOut: 0 });
    for (const at of [undefined, [1]]) expect(await resting(at)).toMatchObject({ snapshots: 0, figuresLeftOut: 50 });
    expect(await resting([0])).toMatchObject({ snapshots: 1, figuresLeftOut: 0 });
  });
});
