// Hidden Metrics on the surfaces for programs and files (GLOSSARY: Hidden Metric; spec 0119, ticket 4), against the real
// database: the API list leaves a hidden Metric out and counts it, `include_hidden` brings back only what the key's
// creator sees anyway, a key cannot set the switch, and a Workspace Export carries it through an import.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { actorForKey, createAccessKey } from "./access-keys";
import { getMetric, listMetrics } from "./api";
import { createMetricWithKey } from "./api-metrics";
import { db } from "./db";
import { setMetricHidden } from "./hidden-metrics";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, startWorkspaceImport } from "./workspace-import";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 54).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const hide = async (id: number, on = true) => { const r = await db().from("metrics").update({ hidden_from_lists: on }).eq("id", id); if (r.error) throw new Error(r.error.message); };

describe("the API list and the hidden switch", () => {
  it("leaves hidden Metrics out and counts them; include_hidden brings back only what the creator sees; reading by slug still works", async () => {
    const w = await workspace(); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const sara = await w.person("owner"); const ben = await w.person("member");
    const shown = await w.metric(ben, { name: "Shown" });
    const mine = await w.metric(ben, { name: "Mine hidden" });
    const sarasPrivate = await w.metric(sara, { name: "Sara private hidden" });
    await hide(mine.id); await hide(sarasPrivate.id);
    const key = (await actorForKey((await createAccessKey(w.actor(ben, "member"), { name: "Script", scopes: ["metrics:read", "metrics:write"], expiresOn: inDays(30) })).secret))!;

    const plain = await listMetrics(key, { limit: 10 });
    expect(plain.items.map((m) => m.slug)).toEqual([shown.slug]);
    // Only the hidden Metric the creator sees is counted: nothing tells that Sara's private one exists.
    expect(plain.hidden_left_out).toBe(1);
    expect(plain.items[0].hidden).toBe(false);

    const all = await listMetrics(key, { limit: 10, includeHidden: true });
    expect(all.items.map((m) => [m.slug, m.hidden])).toEqual([[shown.slug, false], [mine.slug, true]]);
    expect(all.hidden_left_out).toBe(0);
    expect(JSON.stringify(all)).not.toContain(sarasPrivate.slug);

    // The count is for the whole answer, not for one page.
    const paged = await listMetrics(key, { limit: 1 });
    expect(paged.hidden_left_out).toBe(1);

    // Read by its slug, a hidden Metric is still there, with the read-only flag.
    expect(await getMetric(key, mine.slug)).toMatchObject({ slug: mine.slug, hidden: true });
    // Hidden is no permission: the Metric Sara hid and Ben may not see is Forbidden hidden or not.
    await expect(getMetric(key, sarasPrivate.slug)).rejects.toThrow();
  });

  it("gives a key no way to set it: not on create, not through the core's switch", async () => {
    const w = await workspace(); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const ben = await w.person("member");
    const key = (await actorForKey((await createAccessKey(w.actor(ben, "member"), { name: "Script", scopes: ["metrics:read", "metrics:write"], expiresOn: inDays(30) })).secret))!;
    const made = await createMetricWithKey(key, { name: "Sent with a flag", hidden: true } as never);
    expect(made.hidden).toBe(false);
    expect((await db().from("metrics").select("hidden_from_lists").eq("slug", made.slug).eq("workspace_id", w.id).single()).data?.hidden_from_lists).toBeFalsy();
    const own = await w.metric(ben, { name: "Own" });
    await expect(setMetricHidden(key as never, own.id, true)).rejects.toThrow();
  });
});

describe("a Workspace Export carries the switch", () => {
  it("writes `hidden` only for a hidden Metric, and an import sets it again; a file without it means not hidden", async () => {
    const w = await workspace("Acme"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 6)}@example.com` });
    const email = `auth-${randomUUID().slice(0, 8)}@example.test`; const password = `pw-${randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", owner);
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
    const plain = await w.metric(owner, { name: "Plain" });
    const secret = await w.metric(owner, { name: "Secret input" });
    await hide(secret.id);

    const file = await exportWorkspace(w.actor(owner, "owner"));
    const chunks: Uint8Array[] = [];
    for await (const c of file.stream) chunks.push(c);
    const bytes = Buffer.concat(chunks);
    const metrics = (await readWorkspaceExportAll(bytes)).map((r) => r.record).filter((r) => r.kind === "metric");
    const byName = (n: string) => metrics.find((r) => r.kind === "metric" && r.metric.name === n)! as Extract<typeof metrics[number], { kind: "metric" }>;
    expect(byName("Secret input").hidden).toBe(true);
    expect("hidden" in byName("Plain")).toBe(false);

    const home = await workspace("Home"); cleanups.push(home.cleanup);
    const person = await home.person("owner", { email: `importer-${randomUUID().slice(0, 8)}@example.test` });
    const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(path, bytes);
    const { id, done } = await startWorkspaceImport(person, path);
    await done;
    const status = (await importStatus(person, id))!;
    expect(status).toMatchObject({ status: "done", problem: null });
    const madeWs = status.workspaceId!;
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", madeWs); });
    const rows = (await db().from("metrics").select("slug, hidden_from_lists").eq("workspace_id", madeWs)).data ?? [];
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.hidden_from_lists).length).toBe(1);
    void plain;
  });
});
