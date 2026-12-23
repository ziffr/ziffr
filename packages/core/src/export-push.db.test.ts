// Pushing Export Runs to S3-compatible storage against the real database (spec 0132, ticket #3518; GLOSSARY: Export Run):
// who may set a destination, that the login is never returned or stored in clear, the manifest last, retries, the one
// email when Ziffr gives up, and that nothing is sent once it may not be. The storage is a TLS server of the test's own;
// the last test runs against a real MinIO where MINIO_TEST_ENDPOINT, MINIO_TEST_CA, MINIO_TEST_KEY, MINIO_TEST_SECRET and
// MINIO_TEST_BUCKET name one.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { db } from "./db";
import { getExportDestination, removeExportDestination, setExportDestination, testExportDestination, TEST_OBJECT, type ExportDestinationInput } from "./export-destinations";
import { mailFailedPushes, pushExportRuns, pushWaitMs, settleExportPushes } from "./export-push";
import { listExportRuns, runDueExports, runScheduledExportNow } from "./export-runs";
import type { MailTransport } from "./mail";
import { outboundTls } from "./outbound-request";
import { createScheduledExport, deleteScheduledExport } from "./scheduled-exports";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";
import { hasOpenssl, startReceiver } from "./test/tls-receiver";

const SECRET = "s3cr3t/Never+Shown0123456789";
const KEY_ID = "AKIATESTNEVERSHOWN01";
let status: (path: string) => number = () => 200;
let storage: Awaited<ReturnType<typeof startReceiver>>;
const cleanups: (() => Promise<void>)[] = [];

beforeAll(async () => { if (hasOpenssl) storage = await startReceiver((path) => status(path)); });
afterAll(() => storage?.stop());
beforeEach(() => {
  status = () => 200;
  storage?.seen.splice(0);
  vi.stubEnv("ZIFFR_EXPORT_PRIVATE_HOSTS", "localhost");
  vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1");
  vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
  vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
}, 120_000);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner", { email: `owner-${Date.now()}@example.test` });
  const a = w.actor(owner);
  const metric = await w.metric(owner, { name: "Orders", unit: "EUR" });
  const group = (await must(db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single()))!;
  await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric.id, group_id: group.id, role: "viewer" }));
  await w.value(metric.id, "2026-01-01", 1234);
  const { id } = await createScheduledExport(a, { name: "Warehouse", metricIds: [metric.id], schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv" });
  return { w, owner, a, metric, id };
}
const destination = (over: Partial<Extract<ExportDestinationInput, { bucket: string }>> = {}): Extract<ExportDestinationInput, { bucket: string }> => ({ endpoint: `https://localhost:${storage.port}`, bucket: "numbers", prefix: "/team/ziffr/", accessKeyId: KEY_ID, secretKey: SECRET, ...over });
const runRow = async (id: string) => (await must(db().from("export_runs").select("push_state, push_attempts, push_problem, push_mailed_at").eq("id", id).single()))!;
const later = (ms: number) => new Date(Date.now() + ms);
function outbox() {
  const sent: { to: string; subject: string; text: string }[] = [];
  const transport: MailTransport = async (m) => { sent.push({ to: m.to, subject: m.subject, text: m.text }); return { messageId: "stub" }; };
  return { sent, transport };
}

describe.skipIf(!hasOpenssl)("the destination of a Scheduled Export", () => {
  it("is for Owners and Admins of the Workspace only, never an Access Key", async () => {
    const { w, a, id } = await setup();
    const other = await setup();
    const member = w.actor(await w.person("member"), "member");
    const guest = w.actor(await w.person("guest"), "guest");
    const keyed = { ...a, key: { id: "k" } } as unknown as Actor;
    for (const actor of [member, guest, keyed, other.a]) {
      await expect(setExportDestination(actor, id, destination())).rejects.toThrow();
      await expect(getExportDestination(actor, id)).rejects.toThrow();
      await expect(testExportDestination(actor, id)).rejects.toThrow();
      await expect(removeExportDestination(actor, id)).rejects.toThrow();
    }
    await setExportDestination(w.actor(await w.person("admin"), "admin"), id, destination());
  });

  it("never gives the login back, stores it sealed and writes it nowhere", async () => {
    const { w, a, id } = await setup();
    await setExportDestination(a, id, destination());
    const got = await getExportDestination(a, id);
    expect(got).toMatchObject({ endpoint: `https://localhost:${storage.port}`, bucket: "numbers", prefix: "team/ziffr/", region: "us-east-1" });
    const stored = await must(db().from("export_destinations").select("*").eq("export_id", id).single());
    const audit = await must(db().from("audit_events").select("*").eq("workspace_id", w.id));
    for (const seen of [got, stored, audit]) {
      expect(JSON.stringify(seen)).not.toContain(SECRET);
      expect(JSON.stringify(seen)).not.toContain(KEY_ID);
    }
    await removeExportDestination(a, id);
    expect(await getExportDestination(a, id)).toBeNull();
  });

  it("refuses addresses and names it does not take, and everything while sending is off", async () => {
    const { a, id } = await setup();
    for (const bad of [{ endpoint: "http://localhost" }, { endpoint: "https://127.0.0.1" }, { endpoint: "https://10.0.0.1" }, { endpoint: "https://s3.example.com/path" },
      { endpoint: "https://user:pw@s3.example.com" }, { bucket: "No_Good" }, { prefix: "a/../b" }, { region: "eu central" }, { accessKeyId: "a/b" }, { secretKey: "" }]) {
      await expect(setExportDestination(a, id, destination(bad))).rejects.toThrow();
    }
    vi.stubEnv("ZIFFR_EXPORT_PUSH", "false");
    await expect(setExportDestination(a, id, destination())).rejects.toThrow("switched off");
  });

  it("tests the connection with one small object, and says why without saying more", async () => {
    const { a, id } = await setup();
    await setExportDestination(a, id, destination());
    expect(await testExportDestination(a, id)).toEqual({ ok: true });
    expect(storage.seen.map((r) => r.path)).toEqual([`/numbers/team/ziffr/${TEST_OBJECT}`]);
    expect(storage.seen[0].headers.authorization).toContain(`Credential=${KEY_ID}/`);
    await expect(testExportDestination(a, id)).rejects.toThrow("a moment ago");
    const again = async () => { await must(db().from("export_destinations").update({ tested_at: "1970-01-01" }).eq("export_id", id)); return testExportDestination(a, id); };
    status = () => 403;
    expect(await again()).toEqual({ ok: false, reason: expect.stringContaining("refused the login") });
    // The host is no longer named by the Installation: the guard refuses it, with the words of any unreachable storage.
    vi.stubEnv("ZIFFR_EXPORT_PRIVATE_HOSTS", "");
    storage.seen.splice(0);
    const refused = await again();
    expect(refused).toEqual({ ok: false, reason: expect.stringContaining("could not reach") });
    expect(storage.seen).toEqual([]);
  });
});

describe.skipIf(!hasOpenssl)("pushing a run", () => {
  it("sends each file to the run's own folder, the manifest last, once", async () => {
    const { a, id } = await setup();
    await setExportDestination(a, id, destination());
    const run = await runScheduledExportNow(a, id);
    expect(run.push).toEqual({ state: "waiting", attempts: 0, pushedAt: null, problem: null });
    await Promise.all([pushExportRuns(), pushExportRuns()]);
    const paths = storage.seen.map((r) => r.path);
    expect(paths.map((p) => p.split("/").pop())).toEqual(["values.csv", "metrics.csv", "manifest.json"]);
    expect(paths[0]).toMatch(new RegExp(`^/numbers/team/ziffr/\\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\d-\\d\\dZ-run-1-${id.slice(0, 8)}/values\\.csv$`));
    for (const [i, file] of run.files.entries()) expect(createHash("sha256").update(storage.seen[i].body).digest("hex")).toBe(file.sha256);
    expect((await listExportRuns(a, id))[0].push).toMatchObject({ state: "pushed", attempts: 1, problem: null });
    await pushExportRuns(later(86_400_000));
    expect(storage.seen).toHaveLength(3);
    // A second run goes into a folder of its own, so nothing is overwritten.
    await runScheduledExportNow(a, id);
    await pushExportRuns();
    expect(new Set(storage.seen.map((r) => r.path)).size).toBe(6);
  });

  it("does not wait to be pushed without a destination", async () => {
    const { a, id } = await setup();
    expect((await runScheduledExportNow(a, id)).push).toBeNull();
  });

  it("tries again after a growing wait, without the manifest until all files arrived", async () => {
    const { a, id } = await setup();
    await setExportDestination(a, id, destination());
    const run = await runScheduledExportNow(a, id);
    status = (path) => (path.endsWith("metrics.csv") ? 500 : 200);
    await pushExportRuns();
    expect(storage.seen.map((r) => r.path.split("/").pop())).toEqual(["values.csv", "metrics.csv"]);
    expect(await runRow(run.id)).toMatchObject({ push_state: "waiting", push_attempts: 1, push_problem: "storage" });
    status = () => 200;
    storage.seen.splice(0);
    await pushExportRuns();
    expect(storage.seen).toEqual([]);
    // A later run does not wait for this one.
    const next = await runScheduledExportNow(a, id);
    await pushExportRuns();
    expect((await runRow(next.id)).push_state).toBe("pushed");
    await pushExportRuns(later(pushWaitMs(1) + 1000));
    expect((await runRow(run.id)).push_state).toBe("pushed");
    expect([pushWaitMs(1), pushWaitMs(2), pushWaitMs(50)]).toEqual([300_000, 900_000, 21_600_000]);
  });

  it("ends an upload when the time of the call is used up: no manifest, tried again later", async () => {
    const { a, id } = await setup();
    await setExportDestination(a, id, destination());
    const run = await runScheduledExportNow(a, id);
    status = (path) => (path.endsWith("metrics.csv") ? -1 : 200);
    const began = Date.now();
    await pushExportRuns(new Date(), began + 1500);
    expect(Date.now() - began).toBeLessThan(5000);
    expect(storage.seen.map((r) => r.path.split("/").pop())).toEqual(["values.csv", "metrics.csv"]);
    expect(await runRow(run.id)).toMatchObject({ push_state: "waiting", push_attempts: 1, push_problem: null });
    status = () => 200;
    await pushExportRuns(later(pushWaitMs(1) + 1000));
    expect((await runRow(run.id)).push_state).toBe("pushed");
    // No time left: nothing is claimed.
    const next = await runScheduledExportNow(a, id);
    storage.seen.splice(0);
    await pushExportRuns(new Date(), Date.now());
    expect(storage.seen).toEqual([]);
    expect((await runRow(next.id)).push_attempts).toBe(0);
  });

  it("does not let one slow storage hold up another Workspace", async () => {
    const slow = await setup();
    const fine = await setup();
    await setExportDestination(slow.a, slow.id, destination({ prefix: "slow" }));
    await setExportDestination(fine.a, fine.id, destination({ prefix: "fine" }));
    const stuck = [await runScheduledExportNow(slow.a, slow.id), await runScheduledExportNow(slow.a, slow.id), await runScheduledExportNow(slow.a, slow.id)];
    const other = await runScheduledExportNow(fine.a, fine.id);
    status = (path) => (path.includes("/slow/") ? -1 : 200);
    await pushExportRuns(new Date(), Date.now() + 4000, 500);
    expect((await runRow(other.id)).push_state).toBe("pushed");
    // The slow one had its share with one run; the others were not even claimed.
    const tried = await Promise.all(stuck.map(async (r) => (await runRow(r.id)).push_attempts));
    expect(tried).toEqual([1, 0, 0]);
  }, 30_000);

  it("keeps half of the job's time for due exports, whatever the storage does", async () => {
    const { a, id } = await setup();
    await setExportDestination(a, id, destination());
    await runScheduledExportNow(a, id);
    status = () => -1;
    const began = Date.now();
    const answer = await runDueExports(later(25 * 3_600_000), 4000);
    expect(answer.run).toBeGreaterThanOrEqual(1);
    expect(Date.now() - began).toBeLessThan(8000);
    expect((await listExportRuns(a, id)).map((r) => r.status)).toEqual(["ready", "ready"]);
  }, 30_000);

  it("gives up when the files expire and tells each Owner once, without values", async () => {
    const { w, a, id } = await setup();
    await w.person("owner", { email: "second@example.test" });
    await w.person("admin", { email: "admin@example.test" });
    await setExportDestination(a, id, destination());
    status = () => 403;
    const run = await runScheduledExportNow(a, id);
    await pushExportRuns();
    await settleExportPushes(later(49 * 3_600_000));
    expect((await runRow(run.id)).push_state).toBe("failed");
    const box = outbox();
    await Promise.all([mailFailedPushes(box.transport), mailFailedPushes(box.transport)]);
    await mailFailedPushes(box.transport);
    const mine = box.sent.filter((m) => m.subject.includes("Warehouse"));
    expect(mine).toHaveLength(2);
    expect(mine[0].text).toContain("refused the login");
    for (const hidden of ["1234", "Orders", SECRET, KEY_ID, "localhost", "numbers/team"]) expect(mine[0].text).not.toContain(hidden);
  });

  it("sends nothing while sending is off, and nothing once a Metric may no longer be given out", async () => {
    const { w, a, metric, id } = await setup();
    await setExportDestination(a, id, destination());
    const run = await runScheduledExportNow(a, id);
    vi.stubEnv("ZIFFR_EXPORT_PUSH", "false");
    await pushExportRuns();
    expect(storage.seen).toEqual([]);
    expect(await runRow(run.id)).toMatchObject({ push_state: "waiting", push_attempts: 0 });
    vi.stubEnv("ZIFFR_EXPORT_PUSH", "true");
    await must(db().from("shares").delete().eq("workspace_id", w.id).eq("object_id", metric.id).not("group_id", "is", null));
    await pushExportRuns();
    await settleExportPushes();
    expect(storage.seen).toEqual([]);
    expect((await runRow(run.id)).push_state).toBe("cancelled");
  });

  it("sends nothing once the trial is over, or the destination or the export is gone", async () => {
    const { w, a, id } = await setup();
    await setExportDestination(a, id, destination());
    const first = await runScheduledExportNow(a, id);
    await removeExportDestination(a, id);
    expect((await runRow(first.id)).push_state).toBe("cancelled");
    await setExportDestination(a, id, destination());
    const second = await runScheduledExportNow(a, id);
    await w.trial("2020-01-01");
    await pushExportRuns();
    expect(storage.seen).toEqual([]);
    await expect(testExportDestination(a, id)).rejects.toThrow("trial");
    await deleteScheduledExport(a, id);
    expect((await runRow(second.id)).push_state).toBe("cancelled");
    expect(await must(db().from("export_destinations").select("export_id").eq("export_id", id))).toEqual([]);
  });
});

const minio = process.env.MINIO_TEST_ENDPOINT;
describe.skipIf(!minio)("against a real MinIO", () => {
  it("tests the connection and pushes a run", async () => {
    const before = outboundTls.ca;
    outboundTls.ca = readFileSync(process.env.MINIO_TEST_CA!, "utf8");
    try {
      const { a, id } = await setup();
      const real = destination({ endpoint: minio!, bucket: process.env.MINIO_TEST_BUCKET!, prefix: "team/with.dots_and-dashes", accessKeyId: process.env.MINIO_TEST_KEY!, secretKey: process.env.MINIO_TEST_SECRET! });
      await setExportDestination(a, id, real);
      expect(await testExportDestination(a, id)).toEqual({ ok: true });
      const run = await runScheduledExportNow(a, id);
      await pushExportRuns();
      expect((await listExportRuns(a, id)).find((r) => r.id === run.id)?.push).toMatchObject({ state: "pushed", problem: null });
      await setExportDestination(a, id, { ...real, secretKey: "wrong-secret-000000" });
      await must(db().from("export_destinations").update({ tested_at: "1970-01-01" }).eq("export_id", id));
      expect(await testExportDestination(a, id)).toEqual({ ok: false, reason: expect.stringContaining("refused the login") });
      await setExportDestination(a, id, { ...real, bucket: "no-such-bucket" });
      await must(db().from("export_destinations").update({ tested_at: "1970-01-01" }).eq("export_id", id));
      expect(await testExportDestination(a, id)).toEqual({ ok: false, reason: expect.stringContaining("did not find the bucket") });
    } finally {
      outboundTls.ca = before;
    }
  }, 120_000);
});

describe.skipIf(!hasOpenssl)("a Workspace that holds what goes out", () => {
  it("pushes no run to storage, and does not push it later", async () => {
    const { w, a, id } = await setup();
    await setExportDestination(a, id, destination());
    await must(db().from("workspaces").update({ hold_sending: true }).eq("id", w.id).select("id"));
    await runScheduledExportNow(a, id);
    await runDueExports();
    storage.seen.splice(0);
    await pushExportRuns(later(60_000));
    expect(storage.seen).toEqual([]);
    const run = (await must(db().from("export_runs").select("push_state").eq("export_id", id).single()))!;
    expect(run.push_state).toBe("cancelled");
  });
});
