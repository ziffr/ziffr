// Version 4 of the Workspace Export against the real database (spec 0111 ticket 3; GLOSSARY: Workspace Export, Lock,
// Stand-in, Alert): the new records are in the file, a file without them stays an older version, and no secret is in
// any line, whatever the Workspace holds.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";
import { saveWorkflow } from "./workflows";
import { workspace } from "./test/db-fixtures";
import type { Actor } from "./actor";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 57).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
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

async function download(actor: Actor) {
  const file = await exportWorkspace(actor);
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  return { text: gunzipSync(bytes).toString("utf8"), records: (await readWorkspaceExportAll(bytes)).map((r) => r.record) };
}

describe("a Workspace Export of version 4", () => {
  it("stays version 1 with nothing inside to carry, and holds a Lock, a Stand-in and the asking days without any secret", async () => {
    const ws = await workspace("Version four");
    cleanups.push(async () => { forgetWorkspaceKey(ws.id); await ws.cleanup(); });
    const owner = await ws.person("owner", { email: `o-${randomUUID().slice(0, 6)}@example.com` });
    await account(owner);
    const actor = ws.actor(owner, "owner");
    const metric = await ws.metric(owner, { name: "Orders" });
    await ws.value(metric.id, "2026-01-01", 5);

    const plain = await download(actor);
    expect(plain.records[0]).toMatchObject({ kind: "header", format: "ziffr.workspace-export/1" });

    // A Lock, a Stand-in whose Token has a code, and an asking schedule.
    await db().from("period_states").insert({ workspace_id: ws.id, metric_id: metric.id, period_start: "2026-01-01", state: "locked" });
    const standIn = await ws.person("member", { email: `s-${randomUUID().slice(0, 6)}@example.com` });
    const CODE = `code-${randomUUID()}`;
    await db().from("tokens").insert({ workspace_id: ws.id, metric_id: metric.id, submitter_id: owner, stand_in_id: standIn, code: CODE });
    const flow = await saveWorkflow(actor, null, "Close", { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "publish", lock: false }], asking: { days: { kind: "weekdays" }, hour: 9 } } as never);
    await db().from("metrics").update({ workflow_id: flow }).eq("id", metric.id);

    const f = await download(actor);
    const kinds = f.records.map((r) => r.kind);
    expect(f.records[0]).toMatchObject({ kind: "header", format: "ziffr.workspace-export/4" });
    expect(kinds).toContain("lock");
    expect(kinds).toContain("standin");
    expect(f.records.find((r) => r.kind === "workflow")).toHaveProperty("asking");
    expect(f.records.at(-1)).toMatchObject({ kind: "end" });
    // No secret anywhere: the Token's code and the Workspace key.
    expect(f.text).not.toContain(CODE);
    expect(f.text).not.toMatch(/ZIFFR_SECRETS_KEY|stand_in_id|webhook/i);
  });
});
