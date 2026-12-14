// A Move (GLOSSARY: Move, Workspace Export; spec 0111, issue #3087): a Workspace an import has not opened yet asks
// nobody, and an Archived Metric arrives as an ordinary one, as the user guide says.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkflowTemplateFile } from "@ziffr/pack/workflow-template-file";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { archiveMetric } from "./archived-metrics";
import { runDueWorkspaces } from "./scheduled-runs";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll, writeWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, previewWorkspaceImport, claimUpload, startWorkspaceImport } from "./workspace-import";
import { forgetWorkspaceKey } from "./workspace-keys";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 58).toString("base64"); });
afterEach(async () => {
  for (const id of made.splice(0)) {
    forgetWorkspaceKey(id);
    await db().from("observations").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
  }
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function importer() {
  const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
  const w = await workspace("Home");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  return { w, person: await w.person("owner", { email }), email };
}

async function importFile(person: string, records: WorkspaceExportRecord[]) {
  const path = async () => {
    const p = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(p, await writeWorkspaceExportAll(records));
    return p;
  };
  const { confirmation } = await previewWorkspaceImport(person, await claimUpload(person), await path());
  const { id, done } = await startWorkspaceImport(person, await path(), { confirmation });
  await done;
  const status = (await importStatus(person, id))!;
  expect(status.problem).toBeNull();
  made.push(status.workspaceId!);
  return status.workspaceId!;
}

const metricDoc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
const flowDoc: WorkflowTemplateFile = { format: "ziffr.workflow-template/1", name: "Monthly", dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "publish", lock: false }] };

describe("outside effects of an import", () => {
  it("asks nobody while the Workspace is not opened, and asks once it is", async () => {
    const { person, email } = await importer();
    const ws = await importFile(person, [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.50.0", exportedAt: "2026-12-01T10:00:00Z", workspace: { name: "Acme", timeZone: "Europe/Berlin", yearStart: 1 } },
      { kind: "person", id: "me", name: "The importer", email, role: "admin", groups: [] },
      { kind: "metric", id: "m1", key: "orders", metric: metricDoc, submitters: ["me"] },
      { kind: "workflow", id: "w1", workflow: flowDoc, metrics: ["m1"] },
      { kind: "value", metric: "m1", period: "2026-01-01", value: 14 },
    ]);
    const later = new Date(Date.now() + 40 * 24 * 3600_000);
    later.setUTCHours(22);
    const prompts = async () => (await db().from("prompts").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count;

    // As an Organisation import holds a written Workspace until every one of them is.
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", ws);
    expect(await runDueWorkspaces(later, [ws])).toMatchObject({ ran: 0, failed: 0, askingRan: 0 });
    expect(await prompts()).toBe(0);

    await db().from("workspaces").update({ importing_at: null }).eq("id", ws);
    expect(await runDueWorkspaces(later, [ws])).toMatchObject({ ran: 1, failed: 0 });
    expect(await prompts()).toBeGreaterThan(0);
  });
});

/** The person has a real sign-in just now: an export needs it. */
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

describe("an Archived Metric in a Move", () => {
  it("travels with its values and arrives as an ordinary Metric", async () => {
    const { w, person, email } = await importer();
    await account(person);
    const actor = w.actor(person, "owner");
    const metric = await w.metric(person, { name: "Old orders" });
    await w.value(metric.id, "2026-01-01", 5);
    await archiveMetric(actor, metric.id);

    const chunks: Uint8Array[] = [];
    for await (const c of (await exportWorkspace(actor)).stream) chunks.push(c);
    const records = (await readWorkspaceExportAll(Buffer.concat(chunks))).map((r) => r.record).filter((r) => (r.kind as string) !== "end");
    // The name of the Workspace is taken on this Installation.
    const moved = records.map((r) => (r.kind === "header" ? { ...r, workspace: { ...r.workspace, name: `Moved ${randomUUID().slice(0, 6)}` } } : r.kind === "person" ? { ...r, email } : r));

    const ws = await importFile(person, moved);
    const { data } = await db().from("metrics").select("id, archived_at").eq("workspace_id", ws);
    expect(data).toEqual([{ id: expect.any(Number), archived_at: null }]);
    expect((await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(1);
  });
});
