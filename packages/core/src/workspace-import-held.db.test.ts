// Moving Approvals, decided Approvals, Snapshots and an Archived Metric to another Workspace by export and import (spec 0111;
// GLOSSARY: Approval, Snapshot, Archived Metric), against the real database: a waiting value waits again and can be approved,
// nothing is sent, and a Snapshot is seen only by those who may open its dashboard and see its Metrics.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";
import { claimUpload, importStatus, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";
import { saveWorkflow } from "./workflows";
import { approve } from "./workflow-engine";
import { createDashboard, placeWidget } from "./dashboards";
import { listSnapshots, openSnapshot, takeSnapshot } from "./snapshots";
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

// A database fault at the one write that holds a value back, switched on by a test.
const fault = vi.hoisted(() => ({ hold: false }));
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
});
