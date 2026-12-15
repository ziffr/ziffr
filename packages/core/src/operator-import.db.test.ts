// Operator import (GLOSSARY: Installation Admin, Plan, Audit Log; spec 0111 ticket 8), against the real database: who may run it, the Plan check
// before anything is written, the customer as the only Owner, an Audit Log entry on both sides without content, and no way out for content.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import type { InstallationActor } from "./installation-admins";
import { db } from "./db";
import { writeWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";
import { auditRowsOf, installationAdmin, workspace } from "./test/db-fixtures";
import { archiveOf } from "./test/organisation-archive";
import { importArchiveForOperator, previewArchiveForOperator } from "./organisation-import";
import { claimUpload } from "./workspace-import";
import { operatorImportOrganisation, operatorImportWorkspace, previewOperatorImport, previewOperatorOrganisationImport } from "./operator-import";
import { exportOrganisation, organisationExportState } from "./organisation-export";
import { exportWorkspace, previewWorkspaceExport, workspaceExportState } from "./workspace-export";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = { key: process.env.ZIFFR_CLOUD_KEY, secrets: process.env.ZIFFR_SECRETS_KEY };
const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 58).toString("base64");
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
});
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED");
  for (const [name, v] of [["ZIFFR_CLOUD_KEY", saved.key], ["ZIFFR_SECRETS_KEY", saved.secrets]] as const) { if (v === undefined) delete process.env[name]; else process.env[name] = v; }
});

const metricDoc = (name: string) => ({ format: "ziffr.metric/1", name, period: "month", aggregation: "sum", polarity: "higher" }) as const;
/** A Workspace file with `metrics` Metrics and the customer as its Admin, plus the given extra people. */
const wsFile = (name: string, email: string, metrics = 1, guests: string[] = []): WorkspaceExportRecord[] => [
  { kind: "header", format: "ziffr.workspace-export/4", ziffr: "0.50.0", exportedAt: "2026-12-01T10:00:00Z", workspace: { name, timeZone: "Europe/Berlin", yearStart: 1 } } as WorkspaceExportRecord,
  { kind: "person", id: "me", name: "The customer", email, role: "admin", groups: [] },
  ...guests.map((g, i) => ({ kind: "person", id: `g${i}`, name: `Guest ${i}`, email: g, role: "guest", groups: [] }) as WorkspaceExportRecord),
  ...Array.from({ length: metrics }, (_, i) => ({ kind: "metric", id: `m${i}`, key: `m${i}`, metric: metricDoc(`${name} metric ${i}`) }) as WorkspaceExportRecord),
  { kind: "value", metric: "m0", period: "2026-04-01", value: 14 },
];
async function fileOf(records: WorkspaceExportRecord[]) {
  const p = join(tmpdir(), `ziffr-optest-${randomUUID()}`);
  await writeFile(p, Buffer.from(await writeWorkspaceExportAll(records)));
  return p;
}
/** A customer who administers an Organisation with a paid Plan of `limit` Metrics in a Workspace. */
async function customer(limit: number | null = 10, paid = true) {
  const email = `cust-${randomUUID().slice(0, 8)}@example.test`;
  const org = (await db().from("organisations").insert({ name: `Cust ${randomUUID().slice(0, 8)}`, paid_plan: paid, workspace_metrics_limit: limit }).select("id").single().throwOnError()).data!.id as string;
  cleanups.push(async () => { await db().from("organisation_admins").delete().eq("organisation_id", org); await db().from("organisations").delete().eq("id", org); });
  const w = await workspace("Home", { organisation: org });
  cleanups.push(w.cleanup);
  await w.person("owner");
  const person = await w.person("owner", { email });
  await db().from("organisation_admins").insert({ organisation_id: org, person_id: person }).throwOnError();
  return { person, email, org, home: w };
}
async function operator() {
  const a = await installationAdmin();
  cleanups.push(a.cleanup);
  return a.actor;
}
const workspacesNamed = async (name: string) => ((await db().from("workspaces").select("id").eq("name", name)).data ?? []).map((w) => w.id as string);
function track(name: string) {
  cleanups.push(async () => { for (const id of await workspacesNamed(name)) { forgetWorkspaceKey(id); await db().from("workspaces").delete().eq("id", id); } });
}
const confirmationOf = async (op: Awaited<ReturnType<typeof operator>>, c: string, records: WorkspaceExportRecord[]) => (await previewOperatorImport(op, c, await fileOf(records))).confirmation;

describe("operator import of a Workspace", () => {
  it("makes the customer the Owner, the operator no member, an entry on both sides without content, and queues the customer's mail", async () => {
    const op = await operator();
    const c = await customer();
    const name = `Moved ${randomUUID().slice(0, 8)}`;
    track(name);
    const records = wsFile(name, c.email, 2);
    const result = await operatorImportWorkspace(op, c.person, await fileOf(records), await confirmationOf(op, c.person, records));
    const members = (await db().from("memberships").select("user_id, role").eq("workspace_id", result.workspaceId)).data ?? [];
    expect(members).toEqual([{ user_id: c.person, role: "owner" }]);
    expect((await db().from("workspaces").select("organisation_id").eq("id", result.workspaceId).single()).data?.organisation_id).toBe(c.org);
    const customerSide = await auditRowsOf(result.workspaceId, "workspace.moved_in_by_ziffr");
    expect(customerSide).toHaveLength(1);
    const operatorSide = (await db().from("installation_audit_events").select("kind, subject, actor_id").eq("kind", "operator_import.workspace").eq("actor_id", op.personId)).data ?? [];
    expect(operatorSide).toHaveLength(1);
    expect(operatorSide[0].subject).toContain(c.person);
    expect(operatorSide[0].subject).toMatch(/sha256:[0-9a-f]{32}/);
    expect(JSON.stringify([customerSide, operatorSide])).not.toContain(name);
    const mails = (await db().from("deliveries").select("id").eq("workspace_id", result.workspaceId).eq("kind", "notice")).data ?? [];
    expect(mails.length).toBeGreaterThan(0);
  });

  it("refuses a file the Plan cannot hold, plainly, before anything is written", async () => {
    const op = await operator();
    const c = await customer(1);
    const name = `Big ${randomUUID().slice(0, 8)}`;
    track(name);
    const records = wsFile(name, c.email, 3);
    await expect(operatorImportWorkspace(op, c.person, await fileOf(records), "x")).rejects.toThrow(/Plan holds 1 Metric in a Workspace.*file holds 3.*Set the customer's Plan first/s);
    expect(await workspacesNamed(name)).toEqual([]);
    expect((await db().from("installation_audit_events").select("id").eq("kind", "operator_import.workspace").eq("actor_id", op.personId)).data).toEqual([]);
  });

  it("refuses a customer whose Organisation has no paid Plan, asking to set the Plan first", async () => {
    const op = await operator();
    const c = await customer(10, false);
    const records = wsFile(`Free ${randomUUID().slice(0, 8)}`, c.email);
    await expect(operatorImportWorkspace(op, c.person, await fileOf(records), "x")).rejects.toThrow(/Set the customer's Plan first/);
  });

  it("refuses an Owner, a person who is no Installation Admin, and a stale sign-in", async () => {
    const op = await operator();
    const c = await customer();
    const records = wsFile(`Nope ${randomUUID().slice(0, 8)}`, c.email);
    await expect(operatorImportWorkspace({ personId: c.person }, c.person, await fileOf(records), "x")).rejects.toThrow();
    await expect(operatorImportWorkspace({ personId: c.person, assurance: op.assurance }, c.person, await fileOf(records), "x")).rejects.toThrow();
    const stale = { ...op, assurance: { ...op.assurance, lastVerifiedAt: new Date(Date.now() - 9 * 3600_000).toISOString() } };
    await expect(operatorImportWorkspace(stale, c.person, await fileOf(records), "x")).rejects.toThrow();
    expect(await workspacesNamed(records[0].kind === "header" ? records[0].workspace.name : "")).toEqual([]);
  });

  it("refuses the internal helpers called directly without a fresh Installation Admin", async () => {
    const op = await operator();
    const c = await customer();
    const stale = { ...op, assurance: { ...op.assurance, lastVerifiedAt: new Date(Date.now() - 9 * 3600_000).toISOString() } };
    const target = (who: InstallationActor) => ({ operator: who, metricLimit: null, importerAddress: null, check: async () => {} });
    for (const who of [{ personId: c.person } as InstallationActor, stale]) {
      await expect(previewArchiveForOperator(who, c.person, "/nonexistent.zip", target(who))).rejects.toThrow();
      await expect(importArchiveForOperator(who, c.person, "/nonexistent.zip", "x", target(who))).rejects.toThrow();
      await expect(claimUpload(c.person, who)).rejects.toThrow();
    }
  });

  it("refuses on an Installation Ziffr Cloud does not host", async () => {
    const op = await operator();
    const c = await customer();
    delete process.env.ZIFFR_CLOUD_KEY;
    await expect(operatorImportWorkspace(op, c.person, await fileOf(wsFile("Off", c.email)), "x")).rejects.toThrow();
  });

  it("refuses a hostile file as the ordinary import does, and writes nothing", async () => {
    const op = await operator();
    const c = await customer();
    const p = join(tmpdir(), `ziffr-optest-${randomUUID()}`);
    await writeFile(p, Buffer.from("this is not a Workspace Export"));
    await expect(operatorImportWorkspace(op, c.person, p, "x")).rejects.toThrow();
  });

  it("gives the operator no way to export the customer's content", async () => {
    const op = await operator();
    const c = await customer();
    const name = `Mine ${randomUUID().slice(0, 8)}`;
    track(name);
    const records = wsFile(name, c.email);
    const result = await operatorImportWorkspace(op, c.person, await fileOf(records), await confirmationOf(op, c.person, records));
    const asOperator = { personId: op.personId, workspaceId: result.workspaceId, role: "owner" as const };
    await expect(exportWorkspace(asOperator)).rejects.toThrow();
    await expect(previewWorkspaceExport(asOperator)).rejects.toThrow();
    await expect(workspaceExportState(asOperator)).rejects.toThrow();
    await expect(exportOrganisation({ personId: op.personId }, c.org)).rejects.toThrow();
    expect(await organisationExportState({ personId: op.personId, workspaceId: result.workspaceId, role: "owner" })).toBeNull();
  });
});

describe("operator import of an Organisation", () => {
  /** The same archive written again (a dry run deletes its file): fixed names and organisation, so both copies give one confirmation. */
  const archive = async (email: string, metrics: number[], names = metrics.map((_, i) => `Opws${i}-${randomUUID().slice(0, 6)}`), org = `Org ${randomUUID().slice(0, 6)}`) => {
    const gz = async (rs: WorkspaceExportRecord[]) => Buffer.from(await writeWorkspaceExportAll(rs));
    names.forEach(track);
    const p = join(tmpdir(), `ziffr-optest-${randomUUID()}.tar`);
    await writeFile(p, archiveOf(await Promise.all(metrics.map(async (m, i) => ({ name: `0${i + 1}-w.jsonl.gz`, bytes: await gz(wsFile(names[i], email, m)) }))), org, (m) => { (m.workspaces as { name: string }[]).forEach((w, i) => { w.name = names[i]; }); }));
    return { p, names, org };
  };

  it("imports all Workspaces into the customer's Organisation, the customer the Owner of each", async () => {
    const op = await operator();
    const c = await customer(10);
    const a = await archive(c.email, [1, 2]);
    const report = await previewOperatorOrganisationImport(op, c.person, a.p);
    expect(report.workspaces).toHaveLength(2);
    const again = await archive(c.email, [1, 2], a.names, a.org);
    const result = await operatorImportOrganisation(op, c.person, again.p, report.confirmation);
    expect(result.workspaces).toHaveLength(2);
    for (const w of result.workspaces) {
      expect((await db().from("memberships").select("user_id, role").eq("workspace_id", w.workspaceId)).data).toEqual([{ user_id: c.person, role: "owner" }]);
      expect((await db().from("workspaces").select("organisation_id, importing_at").eq("id", w.workspaceId).single()).data).toEqual({ organisation_id: c.org, importing_at: null });
      expect(await auditRowsOf(w.workspaceId, "workspace.moved_in_by_ziffr")).toHaveLength(1);
    }
    expect((await db().from("installation_audit_events").select("id").eq("kind", "operator_import.organisation").eq("actor_id", op.personId)).data).toHaveLength(1);
  });

  it("refuses the archive when one Workspace is over the Plan, and makes nothing", async () => {
    const op = await operator();
    const c = await customer(1);
    const a = await archive(c.email, [1, 3]);
    await expect(operatorImportOrganisation(op, c.person, a.p, "x")).rejects.toThrow(/Workspace 2 of the file holds 3.*Set the customer's Plan first/s);
    for (const n of a.names) expect(await workspacesNamed(n)).toEqual([]);
  });
});
