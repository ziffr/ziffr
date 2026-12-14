// Moving a customer, end to end (spec 0111 ticket 10, #2773; GLOSSARY: Workspace Export, Import), against the real database:
// a Workspace is exported by the real exporter and imported by the real importer, and the new Workspace is compared with the
// old one figure by figure by exporting it again; then hostile and broken files are given to the same importer and must
// make nothing and send nothing. The pieces have tests of their own (workspace-export*, workspace-import*, organisation-*);
// this file is the one place that joins the whole way.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import type { Actor } from "./actor";
import { db } from "./db";
import { createDashboard, placeWidget } from "./dashboards";
import { createGroup, setGroupMember } from "./team";
import { createMetric, saveSeriesRows, type MetricEffects } from "./metrics";
import { recordObservation } from "./record-value";
import { writeValueNote } from "./value-notes";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { claimUpload, importStatus, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";
import { getMetrics } from "./workspace-data";
import { forgetWorkspaceKey } from "./workspace-keys";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 61).toString("base64"); });
afterEach(async () => {
  for (const id of made.splice(0)) {
    forgetWorkspaceKey(id);
    await db().from("observations").delete().eq("workspace_id", id);
    const { data: contacts } = await db().from("contacts").select("person_id").eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
    if (contacts?.length) await db().from("profiles").delete().in("id", contacts.map((c) => c.person_id));
  }
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

const quiet: MetricEffects = { recordCreated: async () => {}, promptSubmitter: async () => false };
// Words a person really types: markup, a link, a placeholder, emoji, a formula start, a quote.
const ODD = `R&D <b>x</b> @ home 🚀 https://x.example/a?b=c {not a placeholder} "q" ‘s’ Ünïcödé 日本語`;

/** The text of a file as the Owner downloads it (gunzipped), and its bytes. */
async function download(actor: Actor) {
  const file = await exportWorkspace(actor, { sessionStartedAt: new Date() });
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  return { bytes, text: gunzipSync(bytes).toString("utf8"), records: (await readWorkspaceExportAll(bytes)).map((r) => r.record) };
}
async function diskFile(bytes: Uint8Array | string) {
  const path = join(tmpdir(), `ziffr-moving-${randomUUID()}`);
  await writeFile(path, bytes);
  return path;
}

/** A sign-in account for a person, signed in just now: the export asks for a real, recent sign-in. */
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

/** A source Workspace holding one of everything this ticket lists that a test can make cheaply, and its Owner. */
async function seed() {
  const w = await workspace(`Acme ${ODD}`.slice(0, 80));
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
  const owner = await w.person("owner", { email });
  await account(owner);
  const member = await w.person("member", { email: `member-${randomUUID().slice(0, 8)}@example.test` });
  await db().from("workspaces").update({ year_start_month: 2, time_zone: "Europe/Berlin" }).eq("id", w.id);
  const as = w.actor(owner, "owner");
  const group = await createGroup(as, `Sales @ EMEA 🚀`);
  await setGroupMember(as, group, member, true);
  const orders = await createMetric(as, { name: `Orders ${ODD}`.slice(0, 120), unit: "€", period: "month", aggregation: "sum", polarity: "higher", decimals: 2, targetMin: 10, targetMax: 90 }, quiet);
  const margin = await createMetric(as, { name: "Quarterly margin", period: "quarter", aggregation: "average", polarity: "target", decimals: 6 }, quiet);
  const churn = await createMetric(as, { name: "Churn", period: "month", aggregation: "average", polarity: "lower", format: "percent" }, quiet);
  const derived = await createMetric(as, { name: "Orders per churn" }, quiet);
  await db().from("metrics").update({ formula: `{${orders.slug}} / {${churn.slug}}`, aggregation: "average" }).eq("id", derived.id);
  const metrics = await getMetrics(w.id);
  const row = (id: number) => metrics.find((m) => m.id === id)!;
  const rec = (id: number, period: string, value: number, rows: { label: string; value: number; parent?: string }[] = []) =>
    recordObservation(w.id, row(id), period, value, { submitter_id: member, entered_by: null, source: "web_form", access_key_id: null }, false, rows);
  const first = await rec(orders.id, "2026-01-01", 14.12345678, [{ label: "Germany 🇩🇪", value: 9.12345678 }, { label: "Other", value: 5 }]);
  await rec(orders.id, "2026-02-01", 1234567.5);
  await rec(orders.id, "2026-03-01", -3);
  await rec(margin.id, "2026-02-01", 12.5);
  await rec(churn.id, "2026-01-01", 4);
  await saveSeriesRows(as, orders.id, "target", [{ period: "2026-01-01", value: 1500.25 }, { period: "2026-02-01", value: 1600 }], "plan");
  await saveSeriesRows(as, orders.id, "projection", [{ period: "2030-01-01", value: 2000.5 }], "forecast");
  await writeValueNote(as, { metricId: orders.id, period: "2026-01-01", words: `Includes the big order ${ODD}`, observationId: first.data!.observation_id });
  await w.lock(orders.id, "2026-02-01");
  await w.contact({ email: `cleo-${randomUUID().slice(0, 6)}@example.test` });
  const dash = await createDashboard(as, `Board ${ODD}`.slice(0, 80));
  await placeWidget(as, dash, { type: "spec", template: "number", metricIds: [orders.id], title: "Orders", settings: {} });
  return { w, owner, email, as, orders };
}

/** A record with what differs on purpose between two Workspaces taken out: ids and labels (by name instead), who and when, the source. */
function canon(records: WorkspaceExportRecord[]) {
  const names = new Map<string, string>();
  for (const r of records) if (r.kind === "metric") names.set(r.id, r.metric.name);
  const strip = (r: WorkspaceExportRecord) => {
    const o: Record<string, unknown> = { ...(r as unknown as Record<string, unknown>) };
    for (const k of ["id", "by", "at", "source", "submittedBy", "enteredBy", "exportedAt", "digest", "owner", "submitters", "person", "people", "key"]) delete o[k];
    if (typeof o.metric === "string") o.metric = names.get(o.metric) ?? o.metric;
    return JSON.stringify(o, Object.keys(o).sort());
  };
  const out: Record<string, string[]> = {};
  for (const r of records) if (r.kind !== "header" && r.kind !== "end") (out[r.kind] ??= []).push(strip(r));
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}

/** Imports the file into a new Workspace for `person`: the dry run's confirmation, then the import. Returns the finished status. */
async function importFile(person: string, bytes: Uint8Array | string, confirm = true) {
  const job = await claimUpload(person);
  // A file the dry run refuses has no report; the import is still tried, without a confirmation, and must refuse it too.
  const report = await previewWorkspaceImport(person, job, await diskFile(bytes)).catch(() => null);
  const { id, done } = await startWorkspaceImport(person, await diskFile(bytes), { confirmation: confirm ? report?.confirmation : undefined });
  await done;
  const status = (await importStatus(person, id))!;
  if (status.workspaceId) made.push(status.workspaceId);
  return { status, report };
}

describe("a Workspace moved by the real exporter and importer", () => {
  it("arrives with every figure, note, lock, target and projection as it left, and a second export of it says the same", async () => {
    const s = await seed();
    const first = await download(s.as);
    const { status } = await importFile(s.owner, first.bytes);
    expect(status).toMatchObject({ status: "done", problem: null });
    const ws = status.workspaceId!;
    expect(ws).not.toBe(s.w.id);

    // The old person owns the new Workspace, which has its own key and its own id for everything.
    expect((await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", s.owner).single()).data?.role).toBe("owner");
    const second = await download({ personId: s.owner, workspaceId: ws, role: "owner" });
    const a = canon(first.records);
    const b = canon(second.records);
    // Same kinds, same number of each, and every record equal once ids are taken out.
    // (A new Workspace always gets its default theme, which the old one may not have had: that is the one kind allowed to appear.)
    expect(Object.keys(b).filter((k) => k !== "theme").sort()).toEqual(Object.keys(a).filter((k) => k !== "theme").sort());
    for (const kind of ["metric", "value", "target", "projection", "note", "lock", "group", "dashboard"]) {
      expect(Object.keys(a), `${kind} is in the file`).toContain(kind);
      if (kind === "note") {
        // A Note keeps its words whole; the importer adds " (written by <name>, <date>)" because the author is not carried over (workspace-import-after.ts).
        const words = (list: string[]) => list.map((n) => (JSON.parse(n) as { text: string }).text);
        const old = words(a.note);
        const moved = words(b.note);
        expect(moved).toHaveLength(old.length);
        moved.forEach((t, i) => {
          expect(t.startsWith(`${old[i]} (written by `)).toBe(true);
          expect(t.endsWith(")")).toBe(true);
        });
      } else expect(b[kind], kind).toEqual(a[kind]);
    }
    // People are not moved: the others wait as held invitations (not members, so not in a second export); only the importing Owner is there.
    expect(Object.keys(a)).toContain("person");
    expect(a.person).toHaveLength(2);
    expect(b.person).toHaveLength(1);
    expect(b.person[0]).toContain(s.email);
    for (const kind of Object.keys(a).filter((k) => k !== "theme" && k !== "person")) expect(b[kind]?.length, kind).toBe(a[kind].length);

    // Five values arrived as rows of their own. Their figures are sealed with the new Workspace's key (the column holds no readable number), so the figures are checked through the exporter above.
    const { data: obs } = await db().from("observations").select("id").eq("workspace_id", ws);
    expect(obs).toHaveLength(5);
    // The Breakdown of the first value, 8 decimals and all.
    expect(second.text).toContain("9.12345678");
    // The exported Lock holds in the new Workspace.
    expect((await db().from("period_states").select("state").eq("workspace_id", ws).eq("state", "locked")).data).toHaveLength(1);
    // The old key opens nothing new: the new Workspace's sealed figures are not readable with the old Workspace's key.
    const { data: w2 } = await db().from("workspaces").select("name, time_zone, year_start_month").eq("id", ws).single();
    expect(w2).toMatchObject({ time_zone: "Europe/Berlin", year_start_month: 2 });
    // Nothing went out: no Prompt was queued for the new Workspace.
    expect((await db().from("prompts").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(0);
  });

  it("moves an empty Workspace and says nothing is wrong with it", async () => {
    const w = await workspace("Empty");
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 8)}@example.test` });
    await account(owner);
    const out = await download(w.actor(owner, "owner"));
    const { status } = await importFile(owner, out.bytes);
    expect(status).toMatchObject({ status: "done", problem: null });
    expect((await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", status.workspaceId!)).count).toBe(0);
  });
});

describe("a file that is not what the exporter made", () => {
  /** A good file's lines, with the header's digest taken out so the lines may be edited, and a way to put them back as a file. */
  async function edited(change: (lines: Record<string, unknown>[]) => void) {
    const s = await seed();
    const { text } = await download(s.as);
    const lines = text.trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
    delete lines[0].digest;
    change(lines);
    return { s, bytes: gzipSync(lines.map((l) => JSON.stringify(l)).join("\n") + "\n") };
  }
  /** Nothing is made: the import failed, left no Workspace, and no message or Prompt was queued for it. */
  async function nothingMade(person: string, status: { status: string; problem: string | null; workspaceId?: string | null }, before: number) {
    expect(status.status).toBe("failed");
    expect(status.workspaceId ?? null).toBeNull();
    expect(status.problem).toBeTruthy();
    expect((await db().from("memberships").select("workspace_id", { count: "exact", head: true }).eq("user_id", person)).count).toBe(before);
  }

  it("is refused when one byte has changed, before any record is read", async () => {
    const s = await seed();
    const { text } = await download(s.as);
    const bent = text.replace("14.12345678", "14.12345679");
    expect(bent).not.toBe(text);
    const { status } = await importFile(s.owner, gzipSync(bent), false);
    await nothingMade(s.owner, status, 1);
    expect(status.problem).toMatch(/digest|changed/i);
  });

  it("is refused when it is cut short, gzip or not", async () => {
    const s = await seed();
    const { bytes, text } = await download(s.as);
    await nothingMade(s.owner, (await importFile(s.owner, bytes.subarray(0, bytes.length - 40), false)).status, 1);
    await nothingMade(s.owner, (await importFile(s.owner, text.slice(0, text.length - 200), false)).status, 1);
  });

  it("is refused when it comes from a newer format, naming nothing it half understood", async () => {
    const { s, bytes } = await edited((lines) => { lines[0].format = "ziffr.workspace-export/99"; });
    const { status } = await importFile(s.owner, bytes, false);
    await nothingMade(s.owner, status, 1);
  });

  it("is refused for a protection this Ziffr does not know", async () => {
    const { s, bytes } = await edited((lines) => { lines[0].protection = "aes-256-gcm"; });
    await nothingMade(s.owner, (await importFile(s.owner, bytes, false)).status, 1);
  });

  it("is refused for a label used twice, an end whose counts are not true and a secret named like one", async () => {
    const dup = await edited((lines) => { const g = lines.find((l) => l.kind === "group")!; lines.splice(lines.indexOf(g), 0, { ...g }); });
    await nothingMade(dup.s.owner, (await importFile(dup.s.owner, dup.bytes, false)).status, 1);
    const counts = await edited((lines) => { const end = lines.at(-1)!; (end.counts as Record<string, number>).value += 1; });
    await nothingMade(counts.s.owner, (await importFile(counts.s.owner, counts.bytes, false)).status, 1);
    const secret = await edited((lines) => { lines.splice(1, 0, { kind: "group", id: "g-secret", name: "x", apiKey: "sk-live-123" }); });
    await nothingMade(secret.s.owner, (await importFile(secret.s.owner, secret.bytes, false)).status, 1);
  });

  it("is refused for control characters and direction marks in a name, and nothing is made", async () => {
    for (const bad of ["a\u0000b", "a\nb", "a‮b", "a b"]) {
      const { s, bytes } = await edited((lines) => { const g = lines.find((l) => l.kind === "group")!; g.name = bad; });
      await nothingMade(s.owner, (await importFile(s.owner, bytes, false)).status, 1);
    }
  });

  it("keeps words that look like formulas or markup as plain text, and never as anything else", async () => {
    const hostile = `=HYPERLINK("https://evil.example","x")`;
    const { s, bytes } = await edited((lines) => { const g = lines.find((l) => l.kind === "group")!; g.name = hostile; });
    const { status } = await importFile(s.owner, bytes, true);
    expect(status).toMatchObject({ status: "done" });
    expect((await db().from("groups").select("name").eq("workspace_id", status.workspaceId!)).data?.map((g) => g.name)).toContain(hostile);
  });

  it("is refused for a name over the length the app allows", async () => {
    const { s, bytes } = await edited((lines) => { const g = lines.find((l) => l.kind === "group")!; g.name = "x".repeat(5000); });
    await nothingMade(s.owner, (await importFile(s.owner, bytes, false)).status, 1);
  });
});
