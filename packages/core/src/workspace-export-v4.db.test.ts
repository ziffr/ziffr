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
import { createAlert } from "./alerts";
import { createDashboard, placeWidget } from "./dashboards";
import { takeSnapshot } from "./snapshots";
import { createPersonalWebhook, setPersonalWebhooksAllowed } from "./personal-webhooks";
import { correctValueNote, deleteValueNoteForGood, removeValueNote, writeValueNote } from "./value-notes";
import { afterRecords } from "./workspace-export-after";
import { WORKSPACE_EXPORT_LIMITS, WORKSPACE_EXPORT_LIMITS as L } from "@ziffr/pack/workspace-export";
import { workspace } from "./test/db-fixtures";
import { openRows } from "./sealed-columns";
import type { Actor } from "./actor";

// Wraps openRows so the test can see how many rows each call opened.
vi.mock("./sealed-columns", async (orig) => { const m = await orig<typeof import("./sealed-columns")>(); return { ...m, openRows: vi.fn(m.openRows) }; });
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

  it("holds only what the Owner may see, in each kind by the rule of its own screen, and finishes whatever a Member wrote", async () => {
    process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS = "localhost";
    cleanups.push(async () => { delete process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS; });
    const ws = await workspace("Version four sight");
    cleanups.push(async () => { forgetWorkspaceKey(ws.id); await ws.cleanup(); });
    const owner = await ws.person("owner", { email: `o-${randomUUID().slice(0, 6)}@example.com` });
    await account(owner);
    const bob = await ws.person("member", { email: `b-${randomUUID().slice(0, 6)}@example.com` });
    const O = ws.actor(owner, "owner");
    const B = ws.actor(bob, "member");
    const SECRET = `secret-${randomUUID()}`;
    // A Metric whose slug is made of digits: a Snapshot keys its series by slug, and "4217" is not the Metric with id 4217.
    const shown = await ws.metric(owner, { name: "Orders", slug: `${Date.now() % 1_000_000_000}` });
    const hidden = await ws.metric(bob, { name: `Hidden ${SECRET}` });
    await ws.share(hidden.id, owner);
    const obs = [await ws.value(shown.id, "2026-01-01", 5), await ws.value(shown.id, "2026-02-01", 6), await ws.value(shown.id, "2026-03-01", 7), await ws.value(shown.id, "2026-04-01", 8), await ws.value(shown.id, "2026-05-01", 9)];
    await ws.value(hidden.id, "2026-01-01", 1234567);

    // A Snapshot kept as a draft holding both Metrics; afterwards the Owner no longer sees the second.
    const dash = await createDashboard(O, "Board");
    await placeWidget(O, dash, { type: "spec", template: "table", metricIds: [shown.id, hidden.id], settings: {} });
    await takeSnapshot(O, dash, { kind: "month", start: "2026-01-01" });
    await ws.unshare(hidden.id, owner);
    // The dashboard now shows only the Metric the Owner sees (one that names another would not be in the file at all); the draft keeps both.
    await db().from("widgets").delete().eq("dashboard_id", dash);
    await placeWidget(O, dash, { type: "spec", template: "table", metricIds: [shown.id], settings: {} });
    // A second Snapshot, of only what the Owner sees: its figures are in the file; the draft that holds the other Metric is left out whole.
    await takeSnapshot(O, dash, { kind: "month", start: "2026-02-01" });

    // Notes: one standing, one removed, one erased, one on a value that was undone, one on a Metric the Owner does not see.
    const standing = await writeValueNote(O, { metricId: shown.id, period: "2026-01-01", words: "STANDING note", observationId: obs[0] });
    const removed = await writeValueNote(O, { metricId: shown.id, period: "2026-02-01", words: `REMOVED ${SECRET}`, observationId: obs[1] });
    await removeValueNote(O, removed.id);
    const erased = await writeValueNote(O, { metricId: shown.id, period: "2026-03-01", words: `ERASED ${SECRET}`, observationId: obs[2] });
    await deleteValueNoteForGood(O, erased.id);
    await writeValueNote(O, { metricId: shown.id, period: "2026-04-01", words: `UNDONE ${SECRET}`, observationId: obs[3] });
    await db().from("observations").delete().eq("id", obs[3]);
    await writeValueNote(B, { metricId: hidden.id, period: "2026-01-01", words: `HIDDENNOTE ${SECRET}` });
    expect(standing.id).toBeGreaterThan(0);
    await correctValueNote(O, standing.id, "STANDING note, corrected");
    await db().from("metrics").update({ ask_note: "never" }).eq("id", shown.id);

    // A Thread kept to a Group the Owner is not in; an Approval; a Thread of two hundred long replies in another script.
    const { data: group } = await db().from("groups").insert({ workspace_id: ws.id, name: "Board" }).select("id").single();
    await db().from("group_members").insert({ workspace_id: ws.id, group_id: group!.id, user_id: bob });
    // On a Metric of Bob's that the Owner sees but does not own: the Metric Owner would read it, anyone else only the Group.
    const bobs = await ws.metric(bob, { name: "Bobs" });
    await ws.share(bobs.id, owner);
    await ws.action({ metric_id: bobs.id, period_start: "2026-01-01", asker_id: bob, assignee_id: bob, read_group_id: group!.id, question: `GROUPTHREAD ${SECRET}` });
    await ws.action({ metric_id: shown.id, period_start: "2026-05-01", asker_id: bob, assignee_id: owner, purpose: "approval", status: "open", question: "Approve May" });
    const long = await ws.action({ metric_id: shown.id, period_start: "2026-01-01", asker_id: owner, assignee_id: bob, question: "A long one" });
    const body = "日本語のとても長い返信".repeat(200).slice(0, WORKSPACE_EXPORT_LIMITS.threadText);
    const { error: replyError } = await db().from("thread_messages").insert(Array.from({ length: 200 }, () => ({ workspace_id: ws.id, action_id: long, author_id: bob, body })));
    expect(replyError).toBeNull();

    // Alerts: another person's, and one of the Owner's with a Personal Webhook.
    await ws.share(shown.id, bob);
    await db().from("alerts").insert({ workspace_id: ws.id, person_id: bob, metric_id: shown.id, kind: "missing_after_due" });
    await setPersonalWebhooksAllowed(O, true);
    const hook = await createPersonalWebhook(O, { name: "Mine", url: `https://localhost:1/${SECRET}`, events: ["alert.fired"] });
    await createAlert(O, { metricId: shown.id, condition: { kind: "at_or_above", value: "100" }, webhookIds: [hook.id] });

    // A Contact with a chat link and a phone number.
    const chat = `@chat-${randomUUID().slice(0, 8)}`;
    const phone = `+49${Date.now()}`;
    const contact = await ws.contact({ email: `c-${randomUUID().slice(0, 6)}@example.com`, slack_handle: chat, phone });
    await ws.token(shown.id, contact);

    const f = await download(O);
    const text = f.text;
    // Nothing the Owner may not see, and nothing that is not words: no secret, no id of a person or a Webhook, no chat link, no phone.
    for (const never of [SECRET, "HIDDENNOTE", "GROUPTHREAD", "REMOVED", "ERASED", "UNDONE", chat, phone, hook.id, bob, owner, "1234567"]) expect(text, never).not.toContain(never);
    expect(text).toContain("STANDING note");
    // The earlier words travel with the note, the setting with the Metric, and the header says version 9 (spec 0064).
    expect(f.records[0]).toMatchObject({ format: "ziffr.workspace-export/10" });
    expect(f.records.find((r) => r.kind === "note")).toMatchObject({ text: "STANDING note, corrected", history: [{ text: "STANDING note" }] });
    expect(f.records.find((r) => r.kind === "metric" && r.metric.format === "ziffr.metric/5")).toMatchObject({ metric: { askForNote: "never" } });
    // The Owner's own Alert only, without its Webhook.
    expect(f.records.filter((r) => r.kind === "alert")).toHaveLength(1);
    // An Approval with the labels of the file, not ids.
    expect(f.records.find((r) => r.kind === "approval")).toMatchObject({ text: "Approve May" });
    // The Snapshot is there with the figures of the shown Metric (keyed by slug), and none of the one the Owner does not see.
    const snapshots = f.records.filter((r) => r.kind === "snapshot") as { start: string; figures: { metric: string; value: number }[] }[];
    expect(snapshots.map((x) => x.start)).toEqual(["2026-02-01"]);
    expect(snapshots[0].figures.length).toBeGreaterThan(0);
    // A Contact travels with a name and an email address only.
    expect(f.records.find((r) => r.kind === "contact")).toMatchObject({ email: expect.stringContaining("@example.com") });
    // The long Thread is in the file, cut before its line became too long, and says so; no line is too long.
    const thread = f.records.find((r) => r.kind === "thread" && r.text === "A long one") as { messages?: unknown[]; repliesLeftOut?: number } | undefined;
    expect(thread?.repliesLeftOut).toBeGreaterThan(0);
    expect((thread?.messages?.length ?? 0) + (thread?.repliesLeftOut ?? 0)).toBe(200);
    for (const l of text.split("\n")) expect(Buffer.byteLength(l, "utf8")).toBeLessThan(WORKSPACE_EXPORT_LIMITS.lineBytes);
  });

  it("makes its records as they are read, never all at once", async () => {
    const ws = await workspace("Version four streams");
    cleanups.push(async () => { forgetWorkspaceKey(ws.id); await ws.cleanup(); });
    const owner = await ws.person("owner");
    const O = ws.actor(owner, "owner");
    const a = await ws.metric(owner, { name: "A" });
    const b = await ws.metric(owner, { name: "B" });
    for (const m of [a, b]) {
      const o = await ws.value(m.id, "2026-01-01", 1);
      await writeValueNote(O, { metricId: m.id, period: "2026-01-01", words: `note of ${m.id}`, observationId: o });
    }
    await ws.lock(b.id, "2026-01-01");
    const reads: string[] = [];
    const client = db();
    const from = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => { reads.push(table); return from(table); }) as never);
    try {
      const gen = afterRecords({ actor: O, metricLabel: new Map([[a.id, "A"], [b.id, "B"]]), personLabel: new Map([[owner, "Owner"]]), dashboardLabel: new Map(), slugLabel: new Map(), skip: () => {} });
      // A generator, not an array: the first record is made before the Locks are read at all.
      expect(typeof gen[Symbol.asyncIterator]).toBe("function");
      const first = await gen.next();
      expect(first.value).toMatchObject({ kind: "note" });
      expect(reads).not.toContain("period_states");
      const rest: unknown[] = [];
      for await (const r of gen) rest.push(r);
      expect(reads).toContain("period_states");
      expect(rest.some((r) => (r as { kind: string }).kind === "lock")).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("reads and opens at most the cap plus one replies of a Thread, however many it has, and says how many stay behind", async () => {
    const ws = await workspace("Long thread");
    cleanups.push(async () => { forgetWorkspaceKey(ws.id); await ws.cleanup(); });
    const owner = await ws.person("owner", { email: `o-${randomUUID().slice(0, 6)}@example.com` });
    await account(owner);
    const metric = await ws.metric(owner, { name: "Orders" });
    const actionId = await ws.action({ metric_id: metric.id, period_start: "2026-01-01", asker_id: owner, assignee_id: owner, question: "Why the dip?" });
    const extra = 50;
    const rows = [];
    for (let i = 0; i < L.threadMessages + extra; i++) rows.push({ workspace_id: ws.id, action_id: actionId, author_id: owner, body: `reply ${i}` });
    const { error } = await db().from("thread_messages").insert(rows);
    if (error) throw error;
    const spy = vi.mocked(openRows);
    spy.mockClear();
    const f = await download(ws.actor(owner, "owner"));
    const thread = f.records.find((r) => r.kind === "thread") as { messages: { text: string }[]; repliesLeftOut?: number };
    expect(thread.messages).toHaveLength(L.threadMessages);
    expect(thread.messages[0].text).toBe("reply 0");
    expect(thread.repliesLeftOut).toBe(extra);
    const opened = spy.mock.calls.filter((c) => c[0] === "thread_messages").map((c) => (c[2] ?? []).length);
    expect(opened.length).toBeGreaterThan(0);
    expect(Math.max(...opened)).toBeLessThanOrEqual(L.threadMessages + 1);
  });
});
