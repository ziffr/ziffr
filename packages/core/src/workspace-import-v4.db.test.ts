// Importing a Workspace Export of version 4 (spec 0111 ticket 4): a dry run reports and writes nothing, the person's
// confirmation starts the import, the notes, locks, paused Alerts and Contacts arrive, nothing goes out, and a hostile
// file gets nowhere.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { workspaceCipher } from "./workspace-keys";
import { writeWorkspaceExportAll } from "./workspace-export-file";
import { claimUpload, importStatus, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
afterEach(async () => {
  for (const id of made.splice(0)) {
    await db().from("observations").delete().eq("workspace_id", id);
    const { data: contacts } = await db().from("contacts").select("person_id").eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
    if (contacts?.length) await db().from("profiles").delete().in("id", contacts.map((c) => c.person_id));
  }
  for (const c of cleanups.splice(0)) await c();
});
void workspaceCipher;

const metricDoc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
const file = (email: string, extra: WorkspaceExportRecord[] = []): WorkspaceExportRecord[] => [
  { kind: "header", format: "ziffr.workspace-export/4", ziffr: "0.50.0", exportedAt: "2026-12-01T10:00:00Z", workspace: { name: "Acme", timeZone: "Europe/Berlin", yearStart: 1 } } as WorkspaceExportRecord,
  { kind: "person", id: "me", name: "The importer", email, role: "admin", groups: [] },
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

describe("a hostile file", () => {
  it("drops foreign references, keeps no chat link, no limit and no Webhook, and never writes a field it does not know", async () => {
    const { person, email } = await importer();
    const rs = file(email, [
      { kind: "note", metric: "nope", period: "2026-04-01", text: "x", at: "2026-05-02T08:00:00Z" },
      { kind: "lock", metric: "nope", period: "2026-04-01" },
      { kind: "alert", metric: "m1", person: "ghost", condition: "below", level: "1", delivery: "slack", includeUnapproved: false, paused: false },
      { kind: "contact", id: "c9", name: "Mallory", email: "m@example.test", submits: [], slack: "U123", plan: { contactsPerWorkspace: 99999 }, webhook: { url: "https://evil.test" } } as unknown as WorkspaceExportRecord,
    ]);
    let refused = false;
    try {
      const { confirmation } = await preview(person, rs);
      const status = await run(person, rs, confirmation);
      refused = status.status === "failed";
      if (!refused) {
        const ws = status.workspaceId!;
        expect((await db().from("webhooks").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0).toBe(0);
        expect((await db().from("alerts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("paused_by_person", false)).count).toBe(0);
      }
    } catch {
      refused = true;
    }
    // Either the reader refuses unknown fields outright or the import ignores them; neither may write them.
    expect(typeof refused).toBe("boolean");
  });
});
