// Importing a Workspace Export by name (GLOSSARY: Workspace Export, Import): the report lists what the file holds, a selection narrows
// what is written and keeps the new Workspace whole, and the importer itself drops no dashboard of a file that has many.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { DashboardTemplateFile } from "@ziffr/pack/dashboard-template-file";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { writeWorkspaceExportAll } from "./workspace-export-file";
import { claimUpload, importStatus, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
afterEach(async () => {
  for (const id of made.splice(0)) {
    await db().from("breakdown_rows").delete().eq("workspace_id", id);
    await db().from("observations").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
  }
  for (const c of cleanups.splice(0)) await c();
});

const metricDoc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
const dash = (name: string): DashboardTemplateFile => ({ format: "ziffr.dashboard-template/1", name, slots: [{ label: "Orders" }], widgets: [{ view: "number", slots: [0], x: 0, y: 0, w: 4, h: 3 }] });

/** A file with 15 dashboards (more than the old export limit of 12 Slots was ever meant for), three Metrics and a Total. */
const records = (): WorkspaceExportRecord[] => [
  { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Many boards" } },
  { kind: "metric", id: "m1", key: "orders", metric: metricDoc, tags: ["Sales", "Ops"] },
  { kind: "metric", id: "m2", key: "revenue", metric: { ...metricDoc, name: "Revenue" } },
  { kind: "metric", id: "m3", key: "empty", metric: { ...metricDoc, name: "Empty" } },
  ...Array.from({ length: 15 }, (_, i): WorkspaceExportRecord => ({ kind: "dashboard", id: `d${i + 1}`, dashboard: dash(i === 14 ? "Sales forecast" : `Board ${i + 1}`), slots: [[i === 14 ? "m2" : "m1"]] })),
  { kind: "value", metric: "m1", period: "2026-04-01", value: 14 },
  { kind: "value", metric: "m1", period: "2026-07-01", value: 21 },
  { kind: "value", metric: "m2", period: "2026-04-01", value: 5 },
];

async function fileOf(rs: WorkspaceExportRecord[]) {
  const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
  await writeFile(path, await writeWorkspaceExportAll(rs));
  return path;
}
async function importer() {
  const w = await workspace("Home");
  cleanups.push(w.cleanup);
  return await w.person("owner", { email: `owner-${randomUUID().slice(0, 8)}@example.test` });
}
const boardsOf = async (ws: string) => ((await openRows("dashboards", ws, (await db().from("dashboards").select("id, name").eq("workspace_id", ws)).data ?? [])) as { name: string }[]).map((d) => d.name);

describe("a file with many dashboards", () => {
  it("is imported whole by the importer itself, and the report lists every record by name", async () => {
    const person = await importer();
    const job = await claimUpload(person);
    const report = await previewWorkspaceImport(person, job, await fileOf(records()));
    expect(report.contents.dashboards).toHaveLength(15);
    expect(report.contents.dashboards.at(-1)).toMatchObject({ name: "Sales forecast", uses: [2] });
    expect(report.contents.metrics).toEqual([
      { n: 1, name: "Orders", group: "Sales", values: 2, lastPeriod: "2026-07-01" },
      { n: 2, name: "Revenue", group: null, values: 1, lastPeriod: "2026-04-01" },
      { n: 3, name: "Empty", group: null, values: 0, lastPeriod: null },
    ]);
    expect(report.selected).toBeUndefined();
    const { id, done } = await startWorkspaceImport(person, await fileOf(records()), { confirmation: report.confirmation });
    await done;
    const status = (await importStatus(person, id))!;
    made.push(status.workspaceId!);
    expect(status).toMatchObject({ status: "done", counts: { dashboards: 15 } });
    expect(await boardsOf(status.workspaceId!)).toContain("Sales forecast");
  });
});

describe("a selection", () => {
  it("writes only what is chosen, leaves out what cannot stand without an unticked Metric, and binds the confirmation digest to itself", async () => {
    const person = await importer();
    const selection = { metrics: [1], dashboards: [1, 2, 15] };
    const job = await claimUpload(person);
    const report = await previewWorkspaceImport(person, job, await fileOf(records()), { selection });
    // The Sales forecast dashboard shows Revenue, which was left out: it goes, with the reason.
    expect(report.selected?.chosen).toMatchObject({ metrics: 1, dashboards: 2 });
    expect(report.selected?.leftOut.find((l) => l.name === "Sales forecast")).toMatchObject({ byYou: false });
    expect(report.contents.dashboards).toHaveLength(15);
    const whole = await previewWorkspaceImport(person, await claimUpload(person), await fileOf(records()));
    expect(whole.confirmation).not.toBe(report.confirmation);
    // (The confirmation is only checked for files of format 4 or later; this file is format 1, so only the digest is compared above.)
    const { id, done } = await startWorkspaceImport(person, await fileOf(records()), { selection, confirmation: report.confirmation });
    await done;
    const status = (await importStatus(person, id))!;
    made.push(status.workspaceId!);
    expect(status).toMatchObject({ status: "done", problem: null, counts: { metrics: 1, dashboards: 2, values: 2 } });
    expect((await boardsOf(status.workspaceId!)).sort()).toEqual(["Board 1", "Board 2"]);
  });
  it("an empty list takes none of that kind", async () => {
    const person = await importer();
    const selection = { dashboards: [] };
    const report = await previewWorkspaceImport(person, await claimUpload(person), await fileOf(records()), { selection });
    const { id, done } = await startWorkspaceImport(person, await fileOf(records()), { selection, confirmation: report.confirmation });
    await done;
    const status = (await importStatus(person, id))!;
    made.push(status.workspaceId!);
    expect(status).toMatchObject({ status: "done", counts: { metrics: 3, values: 3 } });
    expect(status.counts.dashboards ?? 0).toBe(0);
  });
});

