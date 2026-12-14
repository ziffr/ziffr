// A Dashboard's Metric Set in a Workspace Export and its import (GLOSSARY: Metric Set, Workspace Export; issue #2845)
// against the real database: carried with the same sight as in the app, and set again on import.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardRecord } from "@ziffr/pack/workspace-export";
import { metricSet, saveMetricSet } from "./dashboard-metric-set";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll, writeWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, startWorkspaceImport } from "./workspace-import";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 57).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

/** The person has a real sign-in just now: an export needs it. */
async function account(personId: string, email: string) {
  const password = `pw-${randomUUID()}`;
  const { data } = await db().auth.admin.createUser({ email: `auth-${email}`, password, email_confirm: true });
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", personId);
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: `auth-${email}`, password });
  if (error) throw error;
}

describe("the Metric Set in a Workspace Export", () => {
  it("names only what the exporter sees of Dashboards they edit, and is set again on import", async () => {
    const w = await workspace("Carried");
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const email = `o-${randomUUID().slice(0, 8)}@example.test`;
    const owner = await w.person("owner", { email });
    await account(owner, email);
    const ben = await w.person("member");
    const [as, bens] = [w.actor(owner, "owner"), w.actor(ben, "member")];
    const north = (await w.metric(owner, { name: "North" })).id;
    const south = (await w.metric(owner, { name: "South" })).id;
    const secret = (await w.metric(ben, { name: "Ben's secret" })).id;

    const mine = await createDashboard(as, "Mine");
    await placeWidget(as, mine, { type: "metric", id: north });
    await share(as, "dashboard", mine, ben, "editor");
    await saveMetricSet(as, mine, [south, north]);
    // Ben sees North through the Dashboard, South not: his save keeps South, and his own Metric is hidden from the owner.
    await saveMetricSet(bens, mine, [secret, north]);
    // A Dashboard the exporter only views: its set is its editors' alone.
    const his = await createDashboard(bens, "His");
    await share(bens, "metric", north, owner, "viewer").catch(() => {});
    await share(as, "metric", north, ben, "viewer");
    await placeWidget(bens, his, { type: "metric", id: north });
    await saveMetricSet(bens, his, [north]);
    await share(bens, "dashboard", his, owner, "viewer");

    const chunks: Uint8Array[] = [];
    for await (const c of (await exportWorkspace(as)).stream) chunks.push(c);
    const records = (await readWorkspaceExportAll(Buffer.concat(chunks))).map((r) => r.record);
    const boards = records.filter((r): r is DashboardRecord => r.kind === "dashboard");
    const label = (name: string) => records.flatMap((r) => (r.kind === "metric" && r.metric.name === name ? [r.id] : []))[0];
    expect(boards.map((b) => [b.dashboard.name, b.metricSet])).toEqual([["Mine", [label("North"), label("South")]], ["His", undefined]]);
    expect(JSON.stringify(records)).not.toContain("Ben's secret");

    const to = `i-${randomUUID().slice(0, 8)}@example.test`;
    const home = await workspace("Home");
    cleanups.push(home.cleanup);
    const person = await home.person("owner", { email: to });
    const path = join(tmpdir(), `ziffr-set-${randomUUID()}`);
    await writeFile(path, await writeWorkspaceExportAll(records.filter((r) => r.kind !== "end").map((r) => (r.kind === "person" && r.email === email ? { ...r, email: to } : r.kind === "header" ? { ...r, digest: undefined } : r))));
    const { id, done } = await startWorkspaceImport(person, path);
    await done;
    const status = (await importStatus(person, id))!;
    const made = status.workspaceId!;
    expect(status, JSON.stringify(status)).toMatchObject({ workspaceId: expect.any(String) });
    cleanups.push(async () => {
      await db().from("observations").delete().eq("workspace_id", made);
      await db().from("workspaces").delete().eq("id", made);
    });
    const { data: board } = await db().from("dashboards").select("id").eq("workspace_id", made).eq("name", "Mine").single();
    const importer = { ...home.actor(person, "owner"), workspaceId: made };
    expect((await metricSet(importer, board!.id as number)).metrics.map((m) => m.name)).toEqual(["North", "South"]);
  });
});
