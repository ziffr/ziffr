// Pushing Export Runs to an SFTP server against the real database (spec 0132, ticket #3519; GLOSSARY: Export Run): who may
// set one, that the login is never returned or stored in clear, that nothing is sent before the host key is confirmed or
// after it changed, private addresses, the manifest last, an outage and the retry. The server is a test's own; the last
// test runs against a real one where SFTP_TEST_HOST, SFTP_TEST_PORT, SFTP_TEST_USER, SFTP_TEST_PASSWORD, SFTP_TEST_KEY
// (a private key file) and SFTP_TEST_FOLDER name it.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ssh2 from "ssh2";
import type { Actor } from "./actor";
import { db } from "./db";
import { confirmExportHostKey, getExportDestination, setExportDestination, testExportDestination, TEST_OBJECT, type ExportDestinationInput } from "./export-destinations";
import { mailFailedPushes, pushExportRuns, pushWaitMs, settleExportPushes } from "./export-push";
import { listExportRuns, runScheduledExportNow } from "./export-runs";
import type { MailTransport } from "./mail";
import { mailHostResolver } from "./mail-hosts";
import { createScheduledExport } from "./scheduled-exports";
import { putSftpFile } from "./sftp-put";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";
import { startSftp } from "./test/sftp-server";

const PASSWORD = "Never+Shown/sftp-0123456789";
const USER = "ziffr-never-shown";
let server: Awaited<ReturnType<typeof startSftp>>;
const cleanups: (() => Promise<void>)[] = [];

beforeAll(async () => { server = await startSftp({ user: USER, password: PASSWORD }); });
afterAll(() => server?.stop());
beforeEach(() => {
  server.files.clear(); server.log.splice(0); server.logins.splice(0); server.state.refuse = null;
  vi.stubEnv("ZIFFR_EXPORT_PRIVATE_HOSTS", "localhost");
  vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1");
  vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
  vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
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
  return { w, a, id };
}
type Sftp = Extract<ExportDestinationInput, { kind: "sftp" }>;
const destination = (over: Partial<Sftp> = {}): Sftp => ({ kind: "sftp", host: "localhost", port: server.port, folder: "team/ziffr", user: USER, password: PASSWORD, ...over });
const rested = (id: string) => must(db().from("export_destinations").update({ tested_at: "1970-01-01" }).eq("export_id", id));
const tested = async (a: Actor, id: string) => { await rested(id); return testExportDestination(a, id); };
/** Saves the destination, tests it and confirms the fingerprint shown. */
async function confirmed(a: Actor, id: string, input = destination()) {
  await setExportDestination(a, id, input);
  const shown = await tested(a, id);
  if (shown.ok || !shown.hostKey) throw new Error("no fingerprint");
  await confirmExportHostKey(a, id, shown.hostKey);
  return shown.hostKey;
}
const runRow = async (id: string) => (await must(db().from("export_runs").select("push_state, push_attempts, push_problem, push_mailed_at").eq("id", id).single()))!;
const later = (ms: number) => new Date(Date.now() + ms);
const names = () => server.log.filter((l) => l.startsWith("rename ")).map((l) => l.split("/").pop());
function outbox() {
  const sent: { to: string; subject: string; text: string }[] = [];
  const transport: MailTransport = async (m) => { sent.push({ to: m.to, subject: m.subject, text: m.text }); return { messageId: "stub" }; };
  return { sent, transport };
}

describe("an SFTP destination of a Scheduled Export", () => {
  it("is set by Owners and Admins only, and the login is never returned or stored in clear", async () => {
    const { w, a, id } = await setup();
    for (const actor of [w.actor(await w.person("member"), "member"), w.actor(await w.person("guest"), "guest")]) {
      await expect(setExportDestination(actor, id, destination())).rejects.toThrow();
      await expect(confirmExportHostKey(actor, id, `SHA256:${"a".repeat(43)}`)).rejects.toThrow();
      await expect(getExportDestination(actor, id)).rejects.toThrow();
    }
    await setExportDestination(a, id, destination());
    const stored = await must(db().from("export_destinations").select("*").eq("export_id", id).single());
    expect(JSON.stringify(stored)).not.toContain(PASSWORD);
    const read = await getExportDestination(a, id);
    expect(read).toMatchObject({ kind: "sftp", host: "localhost", port: server.port, folder: "team/ziffr/", signIn: "password", hostKey: null });
    for (const text of [JSON.stringify(read), JSON.stringify(await must(db().from("audit_events").select("*").eq("workspace_id", w.id)))]) {
      expect(text).not.toContain(PASSWORD);
      expect(text).not.toContain(USER);
    }
  });

  it("refuses what it cannot use, without repeating it", async () => {
    const { a, id } = await setup();
    const bad: Partial<Sftp>[] = [
      { host: "127.0.0.1" }, { host: "10.0.0.5" }, { host: "169.254.169.254" }, { host: "[::1]" }, { host: "sftp://example.com" }, { host: "a b" },
      { port: 0 }, { port: 70000 }, { folder: "../etc" }, { user: "" }, { password: "" }, { privateKey: "nonsense" },
      { password: undefined, privateKey: `-----BEGIN OPENSSH PRIVATE KEY-----\n${PASSWORD}\n-----END OPENSSH PRIVATE KEY-----` },
    ];
    for (const over of bad) {
      const refusal = await setExportDestination(a, id, destination(over)).then(() => "accepted", (e: Error) => e.message);
      expect(refusal).not.toBe("accepted");
      expect(refusal).not.toContain(PASSWORD);
    }
  });

  it("sends nothing, not even the login, before the fingerprint is confirmed", async () => {
    const { a, id } = await setup();
    await setExportDestination(a, id, destination());
    const run = await runScheduledExportNow(a, id);
    await pushExportRuns();
    expect(await runRow(run.id)).toMatchObject({ push_state: "waiting", push_problem: "sftp_unconfirmed" });
    const shown = await tested(a, id);
    expect(shown).toMatchObject({ ok: false, confirm: true, hostKey: expect.stringMatching(/^SHA256:[A-Za-z0-9+/]{43}$/) });
    expect(server.logins).toEqual([]);
    expect(server.files.size).toBe(0);
    await expect(confirmExportHostKey(a, id, `SHA256:${"a".repeat(43)}`)).rejects.toThrow("Test the connection again");
    await confirmExportHostKey(a, id, (shown as { hostKey: string }).hostKey);
    expect(await getExportDestination(a, id)).toMatchObject({ hostKey: (shown as { hostKey: string }).hostKey, seenHostKey: null });
    expect(await tested(a, id)).toEqual({ ok: true });
    expect([...server.files.keys()]).toEqual([`team/ziffr/${TEST_OBJECT}`]);
    // A second test writes straight over the same object: no delete, no rename.
    expect(await tested(a, id)).toEqual({ ok: true });
    await pushExportRuns(later(1000));
    expect((await runRow(run.id)).push_state).toBe("pushed");
    // Saving the destination again asks for a new confirmation.
    await setExportDestination(a, id, destination());
    expect(await getExportDestination(a, id)).toMatchObject({ hostKey: null });
  });

  it("writes each run to its own folder, under temporary names, with the manifest last", async () => {
    const { a, id } = await setup();
    await confirmed(a, id);
    const run = await runScheduledExportNow(a, id);
    server.log.splice(0);
    await pushExportRuns();
    expect((await runRow(run.id)).push_state).toBe("pushed");
    expect(names()).toEqual(["values.csv", "metrics.csv", "manifest.json"]);
    expect(server.log.filter((l) => l.startsWith("open ")).every((l) => l.startsWith("open wx ") && l.includes(".part-"))).toBe(true);
    const folder = [...server.files.keys()].find((k) => k.endsWith("manifest.json"))!.replace("manifest.json", "");
    expect(folder).toMatch(/^team\/ziffr\/\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ-run-\d+-[0-9a-f]{8}\/$/);
    const manifest = JSON.parse(server.files.get(`${folder}manifest.json`)!.toString()) as { files: { name: string; sha256: string }[] };
    for (const f of manifest.files) expect(createHash("sha256").update(server.files.get(`${folder}${f.name}`)!).digest("hex")).toBe(f.sha256);
  });

  it("tries again after an outage, without the manifest until all files arrived and without overwriting", async () => {
    const { a, id } = await setup();
    await confirmed(a, id);
    const run = await runScheduledExportNow(a, id);
    server.log.splice(0);
    server.state.refuse = (path) => path.includes("metrics.csv");
    await pushExportRuns();
    expect(names()).toEqual(["values.csv"]);
    expect(await runRow(run.id)).toMatchObject({ push_state: "waiting", push_attempts: 1, push_problem: "sftp_write" });
    server.state.refuse = null;
    server.log.splice(0);
    await pushExportRuns(later(pushWaitMs(1) + 1000));
    expect(names()).toEqual(["metrics.csv", "manifest.json"]);
    expect((await runRow(run.id)).push_state).toBe("pushed");
  });

  it("stops the push for good when the host key has changed, says so, and sends no login", async () => {
    const { a, id } = await setup();
    await confirmed(a, id);
    const run = await runScheduledExportNow(a, id);
    server.changeHostKey();
    server.logins.splice(0);
    await pushExportRuns();
    expect(await runRow(run.id)).toMatchObject({ push_state: "failed", push_problem: "sftp_host_key" });
    expect(server.logins).toEqual([]);
    expect(await tested(a, id)).toMatchObject({ ok: false, reason: expect.stringContaining("host key of the SFTP server has changed") });
    expect((await listExportRuns(a, id)).find((r) => r.id === run.id)?.push?.problem).toContain("has changed");
    const { sent, transport } = outbox();
    await mailFailedPushes(transport);
    const mail = sent.find((m) => m.text.includes("Warehouse"))!;
    expect(mail.text).toContain("has changed");
    expect(mail.text).not.toContain("tried several times");
    expect(mail.text).not.toContain(PASSWORD);
  });

  it("does not connect to a name that answers with a private address, and ends a stalled server at its time", async () => {
    const target = { host: "files.example.test", port: server.port, user: USER, password: PASSWORD, hostKey: `SHA256:${"a".repeat(43)}`, hostKeyType: null };
    const lookup = vi.spyOn(mailHostResolver, "lookup").mockResolvedValue([{ address: "93.184.216.34", family: 4 }, { address: "127.0.0.1", family: 4 }]);
    const before = server.open.size;
    expect(await putSftpFile(target, "x", "y", [])).toBe("unreachable");
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(server.open.size).toBe(before);
    const open: Socket[] = [];
    const silent = createServer((s) => open.push(s));
    await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
    lookup.mockRestore();
    const began = Date.now();
    expect(await putSftpFile({ ...target, host: "127.0.0.1", port: (silent.address() as { port: number }).port }, "x", "y", ["127.0.0.1"], Date.now() + 700)).toBe("time");
    expect(Date.now() - began).toBeLessThan(3000);
    open.forEach((s) => s.destroy());
    silent.close();
  });

  it("does not blame the storage when the Installation has switched sending off", async () => {
    const { a, id } = await setup();
    await confirmed(a, id);
    const run = await runScheduledExportNow(a, id);
    vi.stubEnv("ZIFFR_EXPORT_PUSH", "false");
    await pushExportRuns();
    expect(await runRow(run.id)).toMatchObject({ push_state: "waiting", push_attempts: 0, push_problem: "off" });
    await settleExportPushes(later(1000 * 3_600_000));
    expect(await runRow(run.id)).toMatchObject({ push_state: "failed", push_problem: "off" });
    const { sent, transport } = outbox();
    await mailFailedPushes(transport);
    const mail = sent.find((m) => m.text.includes("Warehouse"))!;
    expect(mail.text).toContain("switched off on this Installation");
    expect(mail.text).not.toContain("tried several times");
  });

  it("signs in with a private key, with its passphrase", async () => {
    const pair = ssh2.utils.generateKeyPairSync("ed25519", { passphrase: "open sesame", cipher: "aes256-ctr", rounds: 16 });
    const keyed = await startSftp({ user: USER, publicKey: pair.public });
    cleanups.push(() => keyed.stop());
    const { a, id } = await setup();
    const input = destination({ port: keyed.port, password: undefined, privateKey: pair.private, passphrase: "open sesame" });
    await expect(setExportDestination(a, id, { ...input, passphrase: "wrong" })).rejects.toThrow("could not be read");
    await confirmed(a, id, input);
    expect(await getExportDestination(a, id)).toMatchObject({ signIn: "key" });
    expect(await tested(a, id)).toEqual({ ok: true });
  });
});

const real = process.env.SFTP_TEST_HOST;
describe.skipIf(!real)("a real SFTP server", () => {
  it("takes a run, with a password and with a private key", async () => {
    vi.stubEnv("ZIFFR_EXPORT_PRIVATE_HOSTS", real!);
    for (const login of [{ password: process.env.SFTP_TEST_PASSWORD! }, { password: undefined, privateKey: readFileSync(process.env.SFTP_TEST_KEY!, "utf8") }]) {
      const { a, id } = await setup();
      await confirmed(a, id, destination({ host: real!, port: Number(process.env.SFTP_TEST_PORT), user: process.env.SFTP_TEST_USER!, folder: process.env.SFTP_TEST_FOLDER!, ...login }));
      const run = await runScheduledExportNow(a, id);
      await pushExportRuns();
      expect(await runRow(run.id)).toMatchObject({ push_state: "pushed", push_problem: null });
      expect(await tested(a, id)).toEqual({ ok: true });
    }
  }, 60_000);
});
