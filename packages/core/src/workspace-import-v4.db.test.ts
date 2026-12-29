// Importing a Workspace Export of version 4 (spec 0111 ticket 4): a dry run reports and writes nothing, the person's
// confirmation starts the import, the notes, locks, paused Alerts and Contacts arrive, nothing goes out, and a hostile
// file gets nowhere.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { workspaceCipher } from "./workspace-keys";
import { WorkspaceExportProblem, writeWorkspaceExportAll } from "./workspace-export-file";
import { claimUpload, importStatus, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";
import { workspace } from "./test/db-fixtures";

// A hook before the one locked step that destroys the keys and deletes the Workspace, to open the Workspace "meanwhile".
const hook = vi.hoisted(() => ({ before: null as null | (() => Promise<void>) }));
vi.mock("./workspace-keys", async (orig) => {
  const real = await orig<typeof import("./workspace-keys")>();
  return { ...real, undoImportingWorkspace: async (id: string) => { const f = hook.before; hook.before = null; if (f) await f(); return real.undoImportingWorkspace(id); } };
});

const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
afterEach(async () => {
  for (const id of made.splice(0)) {
    await db().from("observations").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
  }
  for (const c of cleanups.splice(0)) await c();
});
void workspaceCipher;

const metricDoc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
const file = (email: string, extra: WorkspaceExportRecord[] = [], ghost = false): WorkspaceExportRecord[] => [
  { kind: "header", format: "ziffr.workspace-export/4", ziffr: "0.50.0", exportedAt: "2026-12-01T10:00:00Z", workspace: { name: "Acme", timeZone: "Europe/Berlin", yearStart: 1 } } as WorkspaceExportRecord,
  { kind: "person", id: "me", name: "The importer", email, role: "admin", groups: [] },
  ...(ghost ? [{ kind: "person", id: "ghost", name: "Ghost", email: "ghost@example.test", role: "member", groups: [] } as WorkspaceExportRecord] : []),
  { kind: "metric", id: "m1", key: "orders", metric: metricDoc },
  { kind: "value", metric: "m1", period: "2026-04-01", value: 14 },
  { kind: "value", metric: "m1", period: "2026-05-01", value: 21.25 },
  { kind: "note", metric: "m1", period: "2026-04-01", text: "Includes the big order", by: "Ada", at: "2026-05-02T08:00:00Z" },
  { kind: "lock", metric: "m1", period: "2026-04-01" },
  { kind: "alert", metric: "m1", person: "me", condition: "below", level: "5", delivery: "email", includeUnapproved: false, paused: false },
  { kind: "contact", id: "c1", name: "Cleo", email: "cleo@example.test", submits: ["m1"] },
  ...extra,
];
async function path(rs: WorkspaceExportRecord[]) {
  const p = join(tmpdir(), `ziffr-import-${randomUUID()}`);
  await writeFile(p, await writeWorkspaceExportAll(rs));
  return p;
}
async function importer() {
  const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
  const w = await workspace("Home");
  cleanups.push(w.cleanup);
  return { person: await w.person("owner", { email }), email };
}
const importsOf = async (person: string) => (await db().from("workspace_imports").select("id").eq("created_by", person)).data ?? [];
async function preview(person: string, rs: WorkspaceExportRecord[]) {
  const job = await claimUpload(person);
  return previewWorkspaceImport(person, job, await path(rs));
}
async function run(person: string, rs: WorkspaceExportRecord[], confirmation?: string) {
  const { id, done } = await startWorkspaceImport(person, await path(rs), { confirmation });
  await done;
  const status = (await importStatus(person, id))!;
  if (status.workspaceId) made.push(status.workspaceId);
  return status;
}

describe("the dry run", () => {
  it("reports counts, sums and Contacts, and writes nothing", async () => {
    const { person, email } = await importer();
    const before = (await db().from("workspaces").select("id", { count: "exact", head: true })).count;
    const report = await preview(person, file(email));
    expect(report.mustConfirm).toBe(true);
    expect(report.counts).toMatchObject({ metric: 1, value: 2, note: 1, lock: 1, alert: 1, contact: 1 });
    expect(report.valuesTotal.sum).toBeCloseTo(35.25);
    expect(report.contacts).toEqual([{ name: "Cleo", email: "cleo@example.test", submits: 1 }]);
    expect(report.leftOut).toEqual([]);
    expect((await db().from("workspaces").select("id", { count: "exact", head: true })).count).toBe(before);
    expect(await importsOf(person)).toHaveLength(0);
  });
  it("names what is left out", async () => {
    const { person, email } = await importer();
    const report = await preview(person, file(email, [{ kind: "retention", metric: "m1", keepMonths: 24, then: "delete" } as unknown as WorkspaceExportRecord]));
    expect(report.leftOut.map((l) => l.kind)).toContain("retention");
  });
});

describe("the confirmation", () => {
  it("refuses a file of version 4 without the confirmation of its report", async () => {
    const { person, email } = await importer();
    const status = await run(person, file(email));
    expect(status.status).toBe("failed");
    expect(status.workspaceId ?? null).toBeNull();
    const wrong = await run(person, file(email), "0".repeat(64));
    expect(wrong.status).toBe("failed");
  });
  it("imports with the report's confirmation: values, a note, a lock, a paused Alert and a Contact, and sends nothing", async () => {
    const { person, email } = await importer();
    const rs = file(email);
    const { confirmation } = await preview(person, rs);
    const status = await run(person, rs, confirmation);
    expect(status.status).toBe("done");
    const ws = status.workspaceId!;
    expect((await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(2);
    expect((await db().from("value_notes").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(1);
    const { data: alerts } = await db().from("alerts").select("paused_by_person").eq("workspace_id", ws);
    expect(alerts).toEqual([{ paused_by_person: true }]);
    const { data: contacts } = await db().from("contacts").select("person_id").eq("workspace_id", ws);
    expect(contacts).toHaveLength(1);
    // Outside effects off: no Prompt or mail was queued for this Workspace.
    expect((await db().from("prompts").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(0);
  });
  it("a changed file has another confirmation and starts nothing", async () => {
    const { person, email } = await importer();
    const { confirmation } = await preview(person, file(email));
    const changed = file(email, [{ kind: "contact", id: "c2", name: "Extra", submits: [] }]);
    expect((await run(person, changed, confirmation)).status).toBe("failed");
  });
});

/** Runs the check and returns what it said: a refusal is a thrown error. */
const refusedAtCheck = async (person: string, rs: WorkspaceExportRecord[], words?: RegExp): Promise<boolean> => {
  try { await preview(person, rs); return false; } catch (e) {
    // A refusal in the file's own words (the check's problem), never a fault of ours.
    expect((e as Error).name, `${(e as Error).message}`).toMatch(/Problem|Refused/);
    if (words) expect((e as Error).message).toMatch(words);
    return true;
  }
};
const withHeader = (rs: WorkspaceExportRecord[], format: string) => rs.map((r) => (r.kind === "header" ? ({ ...r, format } as WorkspaceExportRecord) : r));

describe("a hostile file", () => {
  it("refuses a Contact with extra fields (a chat link, a plan, a Webhook)", async () => {
    const { person, email } = await importer();
    const rs = file(email, [{ kind: "contact", id: "c9", name: "Mallory", email: "m@example.test", submits: [], slack: "U123", plan: { contactsPerWorkspace: 99999 }, webhook: { url: "https://evil.test" } } as unknown as WorkspaceExportRecord]);
    expect(await refusedAtCheck(person, rs)).toBe(true);
  });
  it("refuses a note on an unknown Metric", async () => {
    const { person, email } = await importer();
    expect(await refusedAtCheck(person, file(email, [{ kind: "note", metric: "nope", period: "2026-04-01", text: "x", at: "2026-05-02T08:00:00Z" }]))).toBe(true);
  });
  it("refuses a Lock on an unknown Metric", async () => {
    const { person, email } = await importer();
    expect(await refusedAtCheck(person, file(email, [{ kind: "lock", metric: "nope", period: "2026-04-01" }]))).toBe(true);
  });
  it("leaves out an Alert of someone else, and counts it in the import's report", async () => {
    const { person, email } = await importer();
    const rs = file(email, [{ kind: "alert", metric: "m1", person: "ghost", condition: "below", level: "1", delivery: "slack", includeUnapproved: false, paused: false } as WorkspaceExportRecord], true);
    const report = await preview(person, rs);
    const status = await run(person, rs, report.confirmation);
    expect(status.status).toBe("done");
    expect(status.counts.alertsLeftOut).toBe(1);
    // Only the importer's own Alert exists, and every imported Alert is paused.
    const { data: alerts } = await db().from("alerts").select("person_id, paused_by_person").eq("workspace_id", status.workspaceId!);
    expect(alerts).toHaveLength(1);
    expect(alerts!.every((a) => a.paused_by_person === true)).toBe(true);
  });
  it("leaves every imported Alert paused", async () => {
    const { person, email } = await importer();
    const rs = file(email, [{ kind: "alert", metric: "m1", person: "me", condition: "at_or_above", level: "50", delivery: "usual", includeUnapproved: true, paused: false } as WorkspaceExportRecord]);
    const status = await run(person, rs, (await preview(person, rs)).confirmation);
    const { data: alerts } = await db().from("alerts").select("paused_by_person").eq("workspace_id", status.workspaceId!);
    expect(alerts!.length).toBeGreaterThanOrEqual(2);
    expect(alerts!.every((a) => a.paused_by_person === true)).toBe(true);
  });
  it("refuses a version 3 file that holds notes, Locks, Alerts or Contacts (a downgrade)", async () => {
    const { email } = await importer();
    for (const kind of ["note", "lock", "alert", "contact"]) {
      const rs = withHeader(file(email).filter((r) => r.kind === "header" || r.kind === "person" || r.kind === "metric" || r.kind === "value" || r.kind === kind), "ziffr.workspace-export/3");
      // The file writer holds the same check as the importer and refuses to write the downgrade, in the file's own words.
      const err = await path(rs).then(() => null, (e: unknown) => e);
      expect(err, `version 3 with a ${kind}`).toBeInstanceOf(WorkspaceExportProblem);
      expect((err as Error).message, `version 3 with a ${kind}`).toMatch(/ziffr\.workspace-export\/4/);
    }
  });
  it("queues nothing to be sent after an import: no Prompt, no delivery", async () => {
    const { person, email } = await importer();
    const rs = file(email);
    const status = await run(person, rs, (await preview(person, rs)).confirmation);
    expect(status.status).toBe("done");
    for (const table of ["prompts", "webhooks"]) {
      const { count, error } = await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", status.workspaceId!);
      expect(error, table).toBeNull();
      expect(count, table).toBe(0);
    }
    // Deliveries have no Workspace column: they are linked by recipient, so look at everyone this import made or is.
    const { data: people, error: peopleError } = await db().from("profiles").select("id").or(`contact_workspace.eq.${status.workspaceId},id.eq.${person}`);
    expect(peopleError).toBeNull();
    const { count: sent, error: sentError } = await db().from("deliveries").select("id", { count: "exact", head: true }).in("recipient_id", (people ?? []).map((p) => String(p.id)));
    expect(sentError).toBeNull();
    expect(sent).toBe(0);
  });
  it("takes the Contacts' person rows with a Workspace whose import was undone", async () => {
    const { person, email } = await importer();
    const rs = file(email);
    const status = await run(person, rs, (await preview(person, rs)).confirmation);
    const ws = status.workspaceId!;
    expect(((await db().from("profiles").select("id").eq("contact_workspace", ws)).data ?? []).length).toBe(1);
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", ws);
    await db().from("workspace_imports").update({ status: "importing", updated_at: "2020-01-01T00:00:00Z" }).eq("workspace_id", ws);
    await importStatus(person, status.id);
    expect(((await db().from("profiles").select("id").eq("contact_workspace", ws)).data ?? []).length).toBe(0);
  });
  it("undoing one Workspace leaves a person who is a Contact of another Workspace too, with the other link", async () => {
    const { person, email } = await importer();
    const rs = file(email);
    const other = await run(person, rs, (await preview(person, rs)).confirmation);
    const mine = await run(person, rs, (await preview(person, rs)).confirmation);
    // One person row linked through `contacts` to both Workspaces (its home is `mine`).
    const shared = `t-${randomUUID()}`;
    await db().from("profiles").insert({ id: shared, name: "Shared contact", role: "Contact", color: "#000", contact_workspace: mine.workspaceId! });
    await db().from("contacts").insert([{ workspace_id: mine.workspaceId!, person_id: shared, email: "shared@example.test" }, { workspace_id: other.workspaceId!, person_id: shared, email: "shared@example.test" }]);
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", shared); });
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", mine.workspaceId!);
    await db().from("workspace_imports").update({ status: "importing", updated_at: "2020-01-01T00:00:00Z" }).eq("workspace_id", mine.workspaceId!);
    await importStatus(person, mine.id);
    expect((await db().from("workspaces").select("id").eq("id", mine.workspaceId!)).data).toHaveLength(0);
    expect((await db().from("profiles").select("id").eq("id", shared)).data).toHaveLength(1);
    expect((await db().from("contacts").select("person_id").eq("workspace_id", other.workspaceId!).eq("person_id", shared)).data).toHaveLength(1);
    // The Contacts of `mine` itself are gone, its own import's person with them.
    expect((await db().from("contacts").select("person_id").eq("workspace_id", mine.workspaceId!)).data).toHaveLength(0);
    expect((await db().from("profiles").select("id").eq("role", "Contact").eq("contact_workspace", mine.workspaceId!).neq("id", shared)).data).toHaveLength(0);
  });
  it("keeps the Contacts when the Workspace is opened between the check and the delete", async () => {
    const { person, email } = await importer();
    const rs = file(email);
    const status = await run(person, rs, (await preview(person, rs)).confirmation);
    const ws = status.workspaceId!;
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", ws);
    await db().from("workspace_imports").update({ status: "importing", updated_at: "2020-01-01T00:00:00Z" }).eq("workspace_id", ws);
    // The check passes (still importing); then the job finishes and opens it, so the delete matches no row.
    hook.before = async () => { await db().from("workspaces").update({ importing_at: null }).eq("id", ws); };
    await importStatus(person, status.id);
    expect(hook.before).toBeNull();
    expect((await db().from("workspaces").select("id").eq("id", ws)).data).toHaveLength(1);
    expect(((await db().from("profiles").select("id").eq("role", "Contact").eq("contact_workspace", ws)).data ?? []).length).toBe(1);
  });
  it("undoing leaves Contacts of other Workspaces, and of a Workspace opened meanwhile, alone", async () => {
    const { person, email } = await importer();
    const rs = file(email);
    const other = await run(person, rs, (await preview(person, rs)).confirmation);
    const mine = await run(person, rs, (await preview(person, rs)).confirmation);
    const contactsOf = async (ws: string) => ((await db().from("profiles").select("id").eq("role", "Contact").eq("contact_workspace", ws)).data ?? []).length;
    expect(await contactsOf(other.workspaceId!)).toBe(1);
    expect(await contactsOf(mine.workspaceId!)).toBe(1);
    // Undo `mine` while `other` is live: only mine's Contact goes.
    const undo = async (ws: string, importing: boolean) => {
      await db().from("workspaces").update({ importing_at: importing ? new Date().toISOString() : null }).eq("id", ws);
      await db().from("workspace_imports").update({ status: "importing", updated_at: "2020-01-01T00:00:00Z" }).eq("workspace_id", ws);
    };
    // First: opened meanwhile (importing_at null): the sweep must not touch its Contacts.
    await undo(mine.workspaceId!, false);
    await importStatus(person, mine.id);
    expect(await contactsOf(mine.workspaceId!)).toBe(1);
    expect((await db().from("workspaces").select("id").eq("id", mine.workspaceId!)).data).toHaveLength(1);
    // Then really undone: its Contact goes, the other Workspace's stays.
    await undo(mine.workspaceId!, true);
    await importStatus(person, mine.id);
    expect(await contactsOf(mine.workspaceId!)).toBe(0);
    expect(await contactsOf(other.workspaceId!)).toBe(1);
  });
});

describe("Ask for a note and a note's earlier words (version 9, spec 0064)", () => {
  const nine = (email: string) => file(email).map((r) => {
    if (r.kind === "header") return { ...r, format: "ziffr.workspace-export/9" } as WorkspaceExportRecord;
    if (r.kind === "metric") return { ...r, metric: { ...metricDoc, format: "ziffr.metric/5", askForNote: "never" } } as WorkspaceExportRecord;
    if (r.kind === "note") return { ...r, history: [{ text: "First wording", by: "Ada", at: "2026-05-01T08:00:00Z" }] };
    return r;
  });
  it("writes the setting and the versions in order", async () => {
    const { person, email } = await importer();
    const rs = nine(email);
    const status = await run(person, rs, (await preview(person, rs)).confirmation);
    expect(status.status).toBe("done");
    const { data: metrics } = await db().from("metrics").select("ask_note").eq("workspace_id", status.workspaceId!);
    expect(metrics).toEqual([{ ask_note: "never" }]);
    const { data: notes } = await db().from("value_notes").select("id, note_id, kind").eq("workspace_id", status.workspaceId!).order("id");
    expect(notes!.map((n) => n.kind)).toEqual(["written", "corrected"]);
    expect(notes![1]!.note_id).toBe(notes![0]!.id);
  });
  it("is refused under an older header", async () => {
    const { email } = await importer();
    const err = await path(withHeader(nine(email), "ziffr.workspace-export/4")).then(() => null, (e: unknown) => e);
    expect(err).not.toBeNull();
  });
});
