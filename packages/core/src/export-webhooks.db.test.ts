// The Webhook events of a Scheduled Export against the database and a TLS server of the test's own (spec 0132, ticket
// #3521; GLOSSARY: Scheduled Export, Export Run, Webhook): when `export.ready` and `export.failed` are told, to whom, and
// that the message holds ids, counts, sizes and the API address only.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { runScheduledExportNow } from "./export-runs";
import { createPersonalWebhook, setPersonalWebhooksAllowed } from "./personal-webhooks";
import { createScheduledExport, updateScheduledExport } from "./scheduled-exports";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";
import { hasOpenssl, startReceiver } from "./test/tls-receiver";
import { sendWaitingWebhooks, verifyWebhookSignature } from "./webhook-send";
import { webhookLog } from "./webhook-log";
import { createWebhook } from "./webhooks";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });

let receiver: Awaited<ReturnType<typeof startReceiver>>;
const cleanups: (() => Promise<void>)[] = [];
beforeAll(async () => { if (hasOpenssl) receiver = await startReceiver(() => 200); });
afterAll(() => receiver?.stop());
beforeEach(() => {
  receiver?.seen.splice(0);
  vi.stubEnv("ZIFFR_SECRETS_KEY", Buffer.alloc(32, 79).toString("base64"));
  vi.stubEnv("ZIFFR_WEBHOOK_PRIVATE_HOSTS", "localhost");
  vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
});

async function setup(events: string[] = ["export.ready", "export.failed"]) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner", { email: `owner-${Math.random().toString(36).slice(2, 8)}@example.test` });
  const a = w.actor(owner);
  const metric = await w.metric(owner, { name: "Secret orders", unit: "EUR" });
  const group = (await must(db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single()))!;
  await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric.id, group_id: group.id, role: "viewer" }));
  await w.value(metric.id, "2026-01-01", 424242);
  const hook = await createWebhook(a, { name: "Loader", url: `https://localhost:${receiver.port}/hook`, events });
  const input = { name: "Warehouse feed", metricIds: [metric.id], schedule: { kind: "daily", hour: 6, minute: 0 } as const, timeZone: "UTC", format: "csv" as const };
  const { id } = await createScheduledExport(a, { ...input, webhookId: hook.id });
  return { w, owner, a, metric, hook, id, input };
}
const queued = async (ws: string) => (await must(db().from("webhook_sends").select("type, export_run_id").eq("workspace_id", ws).not("export_run_id", "is", null).order("created_at"))) ?? [];
const destination = async (ws: string, exportId: string) => must(db().from("export_destinations").insert({ export_id: exportId, workspace_id: ws, endpoint: "https://storage.example.test", region: "us-east-1", bucket: "numbers", prefix: "", access_key_id: "x", secret_key: "y" }));
const push = async (ws: string, state: string) => must(db().from("export_runs").update({ push_state: state }).eq("workspace_id", ws).eq("push_state", "waiting"));

describe.skipIf(!hasOpenssl)("the Webhook events of a Scheduled Export", () => {
  it("tells export.ready with ids, counts, sizes and the API address, signed, and nothing else", async () => {
    const c = await setup();
    await runScheduledExportNow(c.a, c.id);
    expect(await queued(c.w.id)).toMatchObject([{ type: "export.ready" }]);
    expect(await sendWaitingWebhooks(100, c.w.id)).toEqual({ sent: 1, failed: 0 });
    const [s] = receiver.seen;
    const body = String(s.body);
    for (const never of ["Secret orders", "424242", "Warehouse feed", ".csv", "storage"]) expect(body).not.toContain(never);
    const message = JSON.parse(body);
    expect(message).toEqual({ id: expect.stringMatching(/^evt_[0-9a-f]{32}$/), type: "export.ready", created_at: expect.any(String), workspace: { id: c.w.id }, data: { export: { id: c.id }, run: 1, rows: 1, metrics: 1, left_out: 0, files: expect.any(Number), size_bytes: expect.any(Number), api_url: `https://ziffr.example.test/api/v1/exports/${c.id}/runs?after=0` } });
    expect(verifyWebhookSignature([c.hook.secret], s.headers["x-ziffr-timestamp"] as string, body, s.headers["x-ziffr-signature"] as string)).toBe(true);
    expect((await webhookLog(c.a, c.hook.id))[0]).toMatchObject({ type: "export.ready", about: "Export run 1" });
  });

  it("waits with export.ready for the push, and tells export.failed when the push is given up", async () => {
    const c = await setup();
    await destination(c.w.id, c.id);
    await runScheduledExportNow(c.a, c.id);
    expect(await queued(c.w.id)).toEqual([]);
    await push(c.w.id, "pushed");
    expect(await queued(c.w.id)).toMatchObject([{ type: "export.ready" }]);
    await runScheduledExportNow(c.a, c.id);
    await push(c.w.id, "failed");
    expect((await queued(c.w.id)).map((r) => r.type)).toEqual(["export.ready", "export.failed"]);
  });

  it("tells export.failed when the run fails, without counts", async () => {
    const c = await setup();
    await runScheduledExportNow(c.a, c.id);
    const run = (await queued(c.w.id))[0].export_run_id as string;
    await must(db().from("webhook_sends").delete().eq("workspace_id", c.w.id));
    await must(db().from("export_runs").update({ status: "running" }).eq("id", run));
    await must(db().from("export_runs").update({ status: "failed" }).eq("id", run));
    expect(await queued(c.w.id)).toMatchObject([{ type: "export.failed" }]);
    await sendWaitingWebhooks(100, c.w.id);
    expect(Object.keys(JSON.parse(String(receiver.seen[0].body)).data).sort()).toEqual(["api_url", "export", "run"]);
  });

  it("tells only the export's own Webhook, only events it chose, and no other Workspace", async () => {
    const other = await setup();
    const c = await setup(["export.failed"]);
    await runScheduledExportNow(c.a, c.id);
    expect(await queued(c.w.id)).toEqual([]);
    expect(await queued(other.w.id)).toEqual([]);
    await expect(updateScheduledExport(c.a, c.id, { ...c.input, webhookId: other.hook.id })).rejects.toThrow();
  });

  it("sends nothing once the export no longer names the Webhook", async () => {
    const c = await setup();
    await runScheduledExportNow(c.a, c.id);
    await updateScheduledExport(c.a, c.id, { ...c.input, webhookId: null });
    await sendWaitingWebhooks(100, c.w.id);
    expect(receiver.seen).toHaveLength(0);
  });

  it("is no event of a Personal Webhook", async () => {
    const c = await setup();
    await setPersonalWebhooksAllowed(c.a, true);
    await expect(createPersonalWebhook(c.a, { name: "Mine", url: `https://localhost:${receiver.port}/mine`, events: ["export.ready"] })).rejects.toThrow("not an event");
  });
});
