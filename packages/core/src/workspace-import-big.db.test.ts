// The big Workspace import, stopped half way and continued (spec 0111 ticket 7, #2889; GLOSSARY: Workspace Export, Import).
// Too slow for CI, so it runs only by hand: ZIFFR_BIG_IMPORT_VALUES=5000000 pnpm --filter @ziffr/core test:db workspace-import-big
// Passed on a laptop (2026-12-14) with 100,000 values in 43 s, 500,000 in 142 s and 1,000,000 in 355 s. Not yet run with
// 5,000,000: allow well over half an hour.
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { writeWorkspaceExport } from "./workspace-export-file";
import { endStaleImports, importStatus, resumeWorkspaceImport, startWorkspaceImport, uploadPathFor } from "./workspace-import";
import { workspace } from "./test/db-fixtures";

// The writer stops after `after` batches of values, as a dead process would; the last checkpoint is kept to be put back.
const crash = vi.hoisted(() => ({ after: null as number | null, calls: 0, saved: null as { id: string; checkpoint: unknown; file_digest: string | null } | null }));
vi.mock("./sealed-columns", async (orig) => {
  const real = await orig<typeof import("./sealed-columns")>();
  return { ...real, reserveIds: async (table: Parameters<typeof real.reserveIds>[0], n: number) => {
    if (table === "observations" && crash.after !== null && crash.calls++ >= crash.after) {
      const { db } = await import("./db");
      const { data } = await db().from("workspace_imports").select("id, checkpoint, file_digest").not("checkpoint", "is", null).order("updated_at", { ascending: false }).limit(1).maybeSingle();
      crash.saved = data as typeof crash.saved;
      throw new Error("the process stopped");
    }
    return real.reserveIds(table, n);
  } };
});
// The undo of the "dead" process is held back.
const hold = vi.hoisted(() => ({ on: false }));
vi.mock("./workspace-keys", async (orig) => {
  const real = await orig<typeof import("./workspace-keys")>();
  return { ...real, undoImportingWorkspace: async (id: string) => (hold.on ? false : real.undoImportingWorkspace(id)) };
});

const TOTAL = Number(process.env.ZIFFR_BIG_IMPORT_VALUES ?? 0);
/** Daily values a Metric holds: 27 years. */
const PER_METRIC = 10_000;
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
}, 3600_000);

function* records(email: string): Generator<WorkspaceExportRecord> {
  yield { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Huge" } };
  yield { kind: "person", id: "me", name: "The importer", email, role: "admin" };
  const metrics = Math.ceil(TOTAL / PER_METRIC);
  for (let m = 0; m < metrics; m++) yield { kind: "metric", id: `m${m}`, key: `k${m}`, metric: { format: "ziffr.metric/1", name: `Metric ${m}`, period: "day", aggregation: "sum", polarity: "higher" }, owner: "me", submitters: ["me"] };
  for (let i = 0; i < TOTAL; i++) yield { kind: "value", metric: `m${Math.floor(i / PER_METRIC)}`, period: new Date(Date.UTC(1990, 0, 1 + (i % PER_METRIC))).toISOString().slice(0, 10), value: i % 1000 };
}

describe.skipIf(!TOTAL)("a big Workspace import", () => {
  it("stops half way and ends with every value once when continued", async () => {
    const home = await workspace("Home");
    cleanups.push(home.cleanup);
    const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
    const person = await home.person("owner", { email });
    const fileOf = async () => {
      const path = uploadPathFor(person);
      await pipeline(Readable.from(writeWorkspaceExport(records(email))), createWriteStream(path));
      cleanups.push(() => rm(path, { force: true }));
      return path;
    };
    const began = Date.now();
    hold.on = true;
    crash.after = Math.ceil(TOTAL / 1000);
    crash.calls = 0;
    const { id, done } = await startWorkspaceImport(person, await fileOf());
    await done;
    crash.after = null;
    hold.on = false;
    expect(crash.saved, "a checkpoint was saved before the stop").toBeTruthy();
    await db().from("workspace_imports").update({ status: "importing", problem: null, finished_at: null, temp_path: null, checkpoint: crash.saved!.checkpoint, file_digest: crash.saved!.file_digest, updated_at: new Date(Date.now() - 600_000).toISOString() }).eq("id", id);
    await endStaleImports();
    const { data: row } = await db().from("workspace_imports").select("status, workspace_id").eq("id", id).single();
    expect(row?.status).toBe("stopped");
    const ws = row!.workspace_id as string;
    cleanups.push(async () => {
      await db().from("observations").delete().eq("workspace_id", ws);
      await db().from("workspaces").delete().eq("id", ws);
    });

    const resumed = await resumeWorkspaceImport({ personId: person, workspaceId: ws, role: "owner" }, id, await fileOf());
    await resumed.done;
    expect(await importStatus(person, id)).toMatchObject({ status: "done", problem: null, counts: { values: TOTAL } });
    expect((await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(TOTAL);
    console.info(`Imported ${TOTAL} values with one stop in ${Math.round((Date.now() - began) / 1000)} s.`);
  }, 4 * 3600_000);
});
