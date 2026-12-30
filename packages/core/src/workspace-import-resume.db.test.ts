// Resuming a stopped Workspace import from its checkpoint (spec 0111 ticket 7, #2772; GLOSSARY: Workspace Export, Import).
// A "crash" is made by letting the writer fail after some batches while the undo is held back: the job is then put back as a
// running one whose process died, and the sweep stops it. A resume must end exactly as an uninterrupted import does.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { db } from "./db";
import { writeWorkspaceExportAll } from "./workspace-export-file";
import { endStaleImports, importStatus, resumeWorkspaceImport, startWorkspaceImport, claimUpload, previewWorkspaceImport, uploadPathFor, MAX_RUNNING_IMPORTS, RESUME_WINDOW_SECONDS } from "./workspace-import";
import { openRows } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";

// A stalled process: when armed, the n-th write of values waits here (before it inserts) until the test lets it go, then goes on or fails.
const gate = vi.hoisted(() => ({ armed: false, after: 0, calls: 0, reached: false, fail: false, wait: Promise.resolve(), open: () => undefined as void }));
const crash = vi.hoisted(() => ({ after: null as number | null, calls: 0, keep: false, saved: null as { id: string; checkpoint: unknown; file_digest: string | null } | null }));
vi.mock("./sealed-columns", async (orig) => {
  const real = await orig<typeof import("./sealed-columns")>();
  return { ...real, reserveIds: async (table: Parameters<typeof real.reserveIds>[0], n: number) => {
    if (table === "observations" && gate.armed && gate.calls++ >= gate.after) {
      gate.armed = false;
      gate.reached = true;
      await gate.wait;
      if (gate.fail) throw new Error("the stalled process failed on something else");
    }
    if (table === "observations" && crash.after !== null && crash.calls++ >= crash.after) {
      // A dead process leaves its last checkpoint; a failing one clears it. Keep a copy to put back, so the test can play the dead process.
      const { db } = await import("./db");
      const { data } = await db().from("workspace_imports").select("id, checkpoint, file_digest").not("checkpoint", "is", null).order("updated_at", { ascending: false }).limit(1).maybeSingle();
      crash.saved = data as typeof crash.saved;
      throw new Error("the process stopped");
    }
    return real.reserveIds(table, n);
  } };
});
// A second stalled process (the old one of a resume): when armed, the second read of a file (the writing pass) waits before it hands out the record of a Value Note
// (or of the kind `at` names).
const stall = vi.hoisted(() => ({ armed: false, at: "note", reads: 0, reached: false, wait: Promise.resolve(), open: () => undefined as void }));
vi.mock("./workspace-export-file", async (orig) => {
  const real = await orig<typeof import("./workspace-export-file")>();
  return { ...real, readVerifiedWorkspaceExport: (...a: Parameters<typeof real.readVerifiedWorkspaceExport>) => {
    const it = real.readVerifiedWorkspaceExport(...a);
    if (!stall.armed || stall.reads++ !== 1) return it;
    stall.armed = false;
    return (async function* () {
      for await (const x of it) {
        if (x.record.kind === stall.at) { stall.reached = true; await stall.wait; }
        yield x;
      }
    })();
  } };
});
// The very first update of a job's run token fails when armed (it matches no row, as when the row was ended in that moment).
const noToken = vi.hoisted(() => ({ armed: false }));
vi.mock("./db", async (orig) => {
  const real = await orig<typeof import("./db")>();
  return { ...real, db: () => {
    const client = real.db();
    return new Proxy(client, { get: (t, k, r) => k === "from" ? (table: string) => {
      const q = t.from(table);
      if (table !== "workspace_imports" || !noToken.armed) return q;
      return new Proxy(q, { get: (qt, qk) => qk === "update" ? (patch: Record<string, unknown>) => {
        const keys = Object.keys(patch);
        if (keys.length === 1 && keys[0] === "run_id") { noToken.armed = false; const none = { eq: () => none, in: () => none, select: () => Promise.resolve({ data: [], error: null }) }; return none; }
        return (qt as unknown as Record<string, (x: unknown) => unknown>).update.call(qt, patch);
      } : Reflect.get(qt, qk) });
    } : Reflect.get(t, k, r) });
  } };
});
vi.mock("./workspace-keys", async (orig) => {
  const real = await orig<typeof import("./workspace-keys")>();
  return { ...real, undoImportingWorkspace: async (id: string) => (crash.keep ? false : real.undoImportingWorkspace(id)) };
});

const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
afterEach(async () => {
  crash.after = null; crash.keep = false; gate.armed = false; gate.open(); stall.armed = false; stall.at = "note"; stall.open(); noToken.armed = false;
  for (const id of made.splice(0)) {
    await db().from("observations").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
  }
  for (const c of cleanups.splice(0)) await c();
});

const metricDoc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
/** Five Metrics with 480 monthly values each (2,400 values: five batches of 500), the importer, and one more person who submits and owns. */
const records = (email: string, tweak = 0): WorkspaceExportRecord[] => [
  { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Big" } },
  { kind: "person", id: "me", name: "The importer", email, role: "admin" },
  { kind: "person", id: "ada", name: "Ada", email: "ada@example.com", role: "member" },
  ...[1, 2, 3, 4, 5].map((n): WorkspaceExportRecord => ({ kind: "metric", id: `m${n}`, key: `k${n}`, metric: { ...metricDoc, name: `Metric ${n}` }, owner: "ada", submitters: ["me", "ada"] })),
  ...[1, 2, 3, 4, 5].flatMap((n) => Array.from({ length: 480 }, (_, i): WorkspaceExportRecord => ({ kind: "value", metric: `m${n}`, period: `${1980 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`, value: n * 1000 + i + (n === 5 && i === 479 ? tweak : 0) }))),
];
async function fileOf(rs: WorkspaceExportRecord[], forPerson?: string) {
  const path = forPerson ? uploadPathFor(forPerson) : join(tmpdir(), `ziffr-import-${randomUUID()}`);
  await writeFile(path, await writeWorkspaceExportAll(rs));
  return path;
}
async function importer() {
  const w = await workspace("Home");
  cleanups.push(w.cleanup);
  const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
  return { person: await w.person("owner", { email }), email };
}
/** Per Metric name: how many values and what they add up to, and the invitation's plan of the other person. */
async function shape(ws: string) {
  const { data: ms } = await db().from("metrics").select("id, name").eq("workspace_id", ws).order("id");
  const out: Record<string, { n: number; sum: number }> = {};
  for (const m of await openRows("metrics", ws, (ms ?? []) as Record<string, unknown>[])) {
    const { data } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", ws).eq("metric_id", Number(m.id)).limit(5000);
    const rows = await openRows("observations", ws, (data ?? []) as Record<string, unknown>[], "complete");
    out[String(m.name)] = { n: rows.length, sum: rows.reduce((s, o) => s + Number(o.value), 0) };
  }
  const { data: inv } = await db().from("invitations").select("import_plan").eq("workspace_id", ws);
  const plan = (inv?.[0]?.import_plan ?? {}) as { submits?: unknown[]; owns?: unknown[] };
  return { out, submits: plan.submits?.length, owns: plan.owns?.length };
}
/** An import that wrote `after` batches and whose process then died; the sweep has stopped it. */
async function stopped(person: string, rs: WorkspaceExportRecord[], after: number, everyMs: number) {
  crash.after = after; crash.calls = 0; crash.keep = true;
  const { id, done } = await startWorkspaceImport(person, await fileOf(rs), { checkpointEveryMs: everyMs });
  await done;
  crash.after = null; crash.keep = false;
  if (crash.saved) await db().from("workspace_imports").update({ checkpoint: crash.saved.checkpoint, file_digest: crash.saved.file_digest }).eq("id", crash.saved.id);
  crash.saved = null;
  await db().from("workspace_imports").update({ status: "importing", problem: null, finished_at: null, temp_path: null, updated_at: new Date(Date.now() - 600_000).toISOString() }).eq("id", id);
  await endStaleImports();
  const { data: row } = await db().from("workspace_imports").select("status, workspace_id, checkpoint, file_digest").eq("id", id).single();
  made.push(row!.workspace_id as string);
  return { id, ws: row!.workspace_id as string, row: row! };
}
const asOwner = (person: string, ws: string) => ({ personId: person, workspaceId: ws, role: "owner" as const });

describe("resuming a stopped import", () => {
  it.each([[0], [1e9]])("ends as an uninterrupted import does (checkpoint every %i ms), with no value twice", async (everyMs) => {
    const { person, email } = await importer();
    const whole = await startWorkspaceImport(person, await fileOf(records(email)));
    await whole.done;
    const full = (await importStatus(person, whole.id))!;
    expect(full.status).toBe("done");
    made.push(full.workspaceId!);

    const s = await stopped(person, records(email), 3, everyMs);
    expect(s.row.status).toBe("stopped");
    expect(s.row.checkpoint).toBeTruthy();
    const resumed = await resumeWorkspaceImport(asOwner(person, s.ws), s.id, await fileOf(records(email)), { checkpointEveryMs: everyMs });
    await resumed.done;
    const end = (await importStatus(person, s.id))!;
    expect(end).toMatchObject({ status: "done", problem: null });
    expect(end.workspaceId).toBe(s.ws);
    expect(end.counts).toEqual(full.counts);
    expect((await db().from("workspace_imports").select("file_digest, checkpoint").eq("id", s.id).single()).data).toEqual({ file_digest: null, checkpoint: null });
    expect(await shape(s.ws)).toEqual(await shape(full.workspaceId!));
    expect((await shape(s.ws)).out["Metric 3"]).toEqual({ n: 480, sum: 3000 * 480 + (479 * 480) / 2 });
    // Open for use, nothing left marked.
    expect((await db().from("workspaces").select("importing_at").eq("id", s.ws).single()).data?.importing_at).toBeNull();
  });

  it("writes no forecast twice when the stop came after forecasts that followed the checkpoint", async () => {
    const { person, email } = await importer();
    const month = (ahead: number) => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + ahead, 1)).toISOString().slice(0, 10);
    // Forecasts after the 600th value: behind the first checkpoint (500 values, the only one at this interval) and before the stop.
    const withForecasts = (): WorkspaceExportRecord[] => {
      const rs = records(email);
      const at = rs.findIndex((r) => r.kind === "value") + 600;
      return [...rs.slice(0, at), ...[2, 3].map((n): WorkspaceExportRecord => ({ kind: "value", metric: "m1", period: month(n), value: n, forecast: true })), ...rs.slice(at)];
    };
    const s = await stopped(person, withForecasts(), 3, 1e9);
    const count = async () => (await db().from("forecasts").select("id", { count: "exact", head: true }).eq("workspace_id", s.ws)).count;
    expect(await count()).toBe(2);
    const resumed = await resumeWorkspaceImport(asOwner(person, s.ws), s.id, await fileOf(withForecasts()), { checkpointEveryMs: 1e9 });
    await resumed.done;
    expect(await importStatus(person, s.id)).toMatchObject({ status: "done", problem: null });
    expect(await count()).toBe(2);
  });

  it("refuses a different file, and the same one still works afterwards", async () => {
    const { person, email } = await importer();
    const s = await stopped(person, records(email), 2, 0);
    const other = await fileOf(records(email, 1), person);
    await expect(resumeWorkspaceImport(asOwner(person, s.ws), s.id, other)).rejects.toThrow(/not the file the import started with/);
    expect(existsSync(other)).toBe(false);
    expect((await db().from("workspace_imports").select("status").eq("id", s.id).single()).data?.status).toBe("stopped");
    const again = await resumeWorkspaceImport(asOwner(person, s.ws), s.id, await fileOf(records(email)));
    await again.done;
    expect((await importStatus(person, s.id))?.status).toBe("done");
  });

  it("refuses another person, a non-owner, a key and a place that is not an upload", async () => {
    const { person, email } = await importer();
    const stranger = await importer();
    const s = await stopped(person, records(email), 2, 0);
    const file = () => fileOf(records(email));
    await expect(resumeWorkspaceImport(asOwner(stranger.person, s.ws), s.id, await file())).rejects.toThrow(/no stopped import of yours/);
    await expect(resumeWorkspaceImport({ ...asOwner(person, s.ws), role: "admin" }, s.id, await file())).rejects.toThrow(/no stopped import of yours/);
    await expect(resumeWorkspaceImport({ ...asOwner(person, s.ws), viaKey: true }, s.id, await file())).rejects.toThrow(/not an Access Key/);
    await expect(resumeWorkspaceImport({ ...asOwner(person, s.ws), key: { id: "k", scopes: ["write"] } } as never, s.id, await file())).rejects.toThrow(/not an Access Key/);
    await expect(resumeWorkspaceImport(asOwner(person, s.ws), s.id, "/etc/passwd")).rejects.toThrow(/place an upload is kept/);
    expect((await db().from("workspace_imports").select("status").eq("id", s.id).single()).data?.status).toBe("stopped");
  });

  it("is refused plainly after the sweep undid it, and is not undone before the window ends", async () => {
    const { person, email } = await importer();
    const s = await stopped(person, records(email), 2, 0);
    await db().from("workspace_imports").update({ updated_at: new Date(Date.now() - 3600_000).toISOString() }).eq("id", s.id);
    await endStaleImports();
    expect((await db().from("workspace_imports").select("status").eq("id", s.id).single()).data?.status).toBe("stopped");
    // The saved state holds sums and ranges of the values, so it is sealed: nothing readable in the row.
    const kept = (await db().from("workspace_imports").select("checkpoint").eq("id", s.id).single()).data?.checkpoint as Record<string, unknown>;
    expect(Object.keys(kept)).toEqual(["sealed"]);
    expect(JSON.stringify(kept)).not.toMatch(/figures|ranges|sumAbs/);
    await db().from("workspace_imports").update({ updated_at: new Date(Date.now() - (RESUME_WINDOW_SECONDS + 60) * 1000).toISOString() }).eq("id", s.id);
    await endStaleImports();
    const gone = (await db().from("workspace_imports").select("status, checkpoint").eq("id", s.id).single()).data;
    // The digest of the whole file goes with the checkpoint: it could confirm a guessed file.
    expect((await db().from("workspace_imports").select("file_digest").eq("id", s.id).single()).data?.file_digest).toBeNull();
    expect(gone).toEqual({ status: "failed", checkpoint: null });
    expect((await db().from("workspaces").select("id").eq("id", s.ws).maybeSingle()).data).toBeNull();
    await expect(resumeWorkspaceImport(asOwner(person, s.ws), s.id, await fileOf(records(email)))).rejects.toThrow(/ended and undone/);
  });
  it.each([[false], [true]])("a stalled old process that wakes after the resume writes nothing and undoes nothing (it fails with another error: %s)", async (fail) => {
    const { person, email } = await importer();
    const whole = await startWorkspaceImport(person, await fileOf(records(email)));
    await whole.done;
    const full = (await importStatus(person, whole.id))!;
    made.push(full.workspaceId!);

    // The old process stalls just before its fourth batch; the sweep stops it, the person resumes, and only then does it wake.
    gate.armed = true; gate.after = 3; gate.calls = 0; gate.reached = false; gate.fail = fail;
    gate.wait = new Promise<void>((resolve) => { gate.open = resolve; });
    const old = await startWorkspaceImport(person, await fileOf(records(email)), { checkpointEveryMs: 0 });
    for (let i = 0; i < 1500 && !gate.reached; i++) await new Promise((r) => setTimeout(r, 20));
    expect(gate.reached).toBe(true);
    await db().from("workspace_imports").update({ updated_at: new Date(Date.now() - 600_000).toISOString() }).eq("id", old.id);
    await endStaleImports();
    const { data: row } = await db().from("workspace_imports").select("status, workspace_id").eq("id", old.id).single();
    expect(row?.status).toBe("stopped");
    const ws = row!.workspace_id as string;
    made.push(ws);
    const resumed = await resumeWorkspaceImport(asOwner(person, ws), old.id, await fileOf(records(email)), { checkpointEveryMs: 0 });
    gate.open();
    await Promise.all([resumed.done, old.done]);

    expect(await importStatus(person, old.id)).toMatchObject({ status: "done", problem: null, counts: full.counts });
    expect(await shape(ws)).toEqual(await shape(full.workspaceId!));
    const { count } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws);
    expect(count).toBe(2400);
    // Open for use: the old process neither undid nor ended the resumed run's Workspace.
    expect((await db().from("workspaces").select("importing_at").eq("id", ws).single()).data?.importing_at).toBeNull();
  });

  it("refuses to continue a Workspace that is no longer being imported", async () => {
    const { person, email } = await importer();
    const s = await stopped(person, records(email), 2, 0);
    await db().from("workspaces").update({ importing_at: null }).eq("id", s.ws);
    const file = await fileOf(records(email), person);
    await expect(resumeWorkspaceImport(asOwner(person, s.ws), s.id, file)).rejects.toThrow(/no longer being imported/);
    expect(existsSync(file)).toBe(false);
    expect((await db().from("workspace_imports").select("status").eq("id", s.id).single()).data?.status).toBe("stopped");
  });

  it("claims no job that became part of an Organisation import or whose Workspace was opened after the core's checks", async () => {
    const { person, email } = await importer();
    const s = await stopped(person, records(email), 2, 0);
    const claim = async () => (await db().rpc("resume_workspace_import", { p_job: s.id, p_person: person, p_run: randomUUID(), p_max: 1000, p_temp: "x" }).throwOnError()).data;
    const job = (patch: Record<string, unknown>) => db().from("workspace_imports").update(patch).eq("id", s.id).throwOnError();
    const place = (importing_at: string | null) => db().from("workspaces").update({ importing_at }).eq("id", s.ws).throwOnError();
    for (const [patch, back] of [[{ held_group: true }, { held_group: false }], [{ import_group: randomUUID() }, { import_group: null }]]) {
      await job(patch!);
      expect(await claim()).toBe("gone");
      await job(back!);
    }
    await place(null);
    expect(await claim()).toBe("gone");
    expect((await db().from("workspace_imports").select("status").eq("id", s.id).single()).data?.status).toBe("stopped");
    await place(new Date().toISOString());
    expect(await claim()).toBe("ok");
  });

  it("holds the Installation's limit of running imports when several are resumed at once", async () => {
    const jobs: { person: string; email: string; id: string; ws: string }[] = [];
    for (let n = 0; n <= MAX_RUNNING_IMPORTS; n++) {
      const { person, email } = await importer();
      const s = await stopped(person, records(email), 2, 0);
      jobs.push({ person, email, id: s.id, ws: s.ws });
    }
    const files = await Promise.all(jobs.map((j) => fileOf(records(j.email), j.person)));
    const tries = await Promise.allSettled(jobs.map((j, i) => resumeWorkspaceImport(asOwner(j.person, j.ws), j.id, files[i])));
    const started = tries.flatMap((t) => (t.status === "fulfilled" ? [t.value] : []));
    expect(started).toHaveLength(MAX_RUNNING_IMPORTS);
    const refused = tries.findIndex((t) => t.status === "rejected");
    expect(String((tries[refused] as PromiseRejectedResult).reason)).toMatch(/as many Workspaces as it does at once/);
    expect((await db().from("workspace_imports").select("status").eq("id", jobs[refused].id).single()).data?.status).toBe("stopped");
    await Promise.all(started.map((t) => t.done));
    // With the places free again, the refused one continues.
    const late = await resumeWorkspaceImport(asOwner(jobs[refused].person, jobs[refused].ws), jobs[refused].id, await fileOf(records(jobs[refused].email)));
    await late.done;
    expect((await importStatus(jobs[refused].person, late.id))?.status).toBe("done");
  });

  it("never deletes a file another person's job names when it refuses", async () => {
    const { person, email } = await importer();
    const stranger = await importer();
    const mine = await stopped(person, records(email), 2, 0);
    const theirs = await stopped(stranger.person, records(stranger.email), 2, 0);
    const arriving = await fileOf(records(email, 1));
    await db().from("workspace_imports").update({ temp_path: arriving }).eq("id", theirs.id);
    await expect(resumeWorkspaceImport(asOwner(person, mine.ws), mine.id, arriving)).rejects.toThrow(/not the file the import started with/);
    expect(existsSync(arriving)).toBe(true);
  });

  it("deletes on a refusal only a file made for this person: an older path or another person's is left", async () => {
    const { person, email } = await importer();
    const stranger = await importer();
    const s = await stopped(person, records(email), 2, 0);
    const older = await fileOf(records(email, 1));
    const theirs = await fileOf(records(email, 1), stranger.person);
    await expect(resumeWorkspaceImport(asOwner(person, s.ws), s.id, older)).rejects.toThrow(/not the file the import started with/);
    await expect(resumeWorkspaceImport(asOwner(person, s.ws), s.id, theirs)).rejects.toThrow(/not the file the import started with/);
    expect(existsSync(older)).toBe(true);
    expect(existsSync(theirs)).toBe(true);
    await Promise.all([older, theirs].map((f) => import("node:fs/promises").then((m) => m.rm(f, { force: true }))));
  });

  it("a first start whose run token could not be set ends plainly, not as taken over", async () => {
    const { person, email } = await importer();
    noToken.armed = true;
    const { id, done } = await startWorkspaceImport(person, await fileOf(records(email)));
    await done;
    const status = (await importStatus(person, id))!;
    if (status.workspaceId) made.push(status.workspaceId);
    expect(status).toMatchObject({ status: "failed", workspaceId: null });
    expect(status.problem).toMatch(/could not be started.*Try again/);
  });

  it("a stalled old process cannot drop the resumed run's checkpoint or write a Value Note a second time", async () => {
    const { person, email } = await importer();
    // Version 4: a Value Note is written after the values, and nothing in the database refuses a second one; the person confirms the report first.
    const withLast = (): WorkspaceExportRecord[] => {
      const [h, ...rest] = records(email);
      // Exactly four batches of values: none may be left waiting at the note, or writing them would stop the old process before it gets there.
      let values = 0;
      return [{ ...h, format: "ziffr.workspace-export/4", ziffr: "0.50.0" } as WorkspaceExportRecord, ...rest.filter((r) => r.kind !== "value" || ++values <= 2000), { kind: "note", metric: "m1", period: "1990-01-01", text: "Stock count day", at: "2026-11-01T09:00:00Z" }];
    };
    const confirmation = (await previewWorkspaceImport(person, await claimUpload(person), await fileOf(withLast()))).confirmation;
    const whole = await startWorkspaceImport(person, await fileOf(withLast()), { confirmation });
    await whole.done;
    const full = (await importStatus(person, whole.id))!;
    expect(full.status).toBe("done");
    made.push(full.workspaceId!);

    // The old process stalls after its last checkpoint, just before the note; the sweep stops it, the person resumes, then it wakes.
    stall.armed = true; stall.reads = 0; stall.reached = false;
    stall.wait = new Promise<void>((resolve) => { stall.open = resolve; });
    const old = await startWorkspaceImport(person, await fileOf(withLast()), { confirmation, checkpointEveryMs: 0 });
    for (let i = 0; i < 1500 && !stall.reached; i++) await new Promise((r) => setTimeout(r, 20));
    expect(stall.reached).toBe(true);
    await db().from("workspace_imports").update({ updated_at: new Date(Date.now() - 600_000).toISOString() }).eq("id", old.id);
    await endStaleImports();
    const { data: row } = await db().from("workspace_imports").select("status, workspace_id").eq("id", old.id).single();
    expect(row?.status).toBe("stopped");
    const ws = row!.workspace_id as string;
    made.push(ws);
    const resumed = await resumeWorkspaceImport(asOwner(person, ws), old.id, await fileOf(withLast()), { confirmation, checkpointEveryMs: 0 });
    // The resumed run ends first, so the woken old one could only do harm.
    await resumed.done;
    stall.open();
    await old.done;

    expect(await importStatus(person, old.id)).toMatchObject({ status: "done", problem: null, counts: full.counts });
    expect(await shape(ws)).toEqual(await shape(full.workspaceId!));
    expect((await db().from("value_notes").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(1);
  });

  it("a process whose job was ended before the end of the file writes no Approval and no invitation", async () => {
    const { person, email } = await importer();
    const withApproval = (): WorkspaceExportRecord[] => {
      const [h, ...rest] = records(email);
      let values = 0;
      return [{ ...h, format: "ziffr.workspace-export/4", ziffr: "0.50.0" } as WorkspaceExportRecord, ...rest.filter((r) => r.kind !== "value" || ++values <= 2000), { kind: "approval", metric: "m1", period: "1980-01-01", text: "Approval requested", at: "2026-11-01T09:00:00Z" }];
    };
    const confirmation = (await previewWorkspaceImport(person, await claimUpload(person), await fileOf(withApproval()))).confirmation;
    // It waits just before the end record; the job is ended meanwhile (the Workspace stays, to see what is written into it).
    stall.armed = true; stall.at = "end"; stall.reads = 0; stall.reached = false;
    stall.wait = new Promise<void>((resolve) => { stall.open = resolve; });
    const old = await startWorkspaceImport(person, await fileOf(withApproval()), { confirmation, checkpointEveryMs: 0 });
    for (let i = 0; i < 1500 && !stall.reached; i++) await new Promise((r) => setTimeout(r, 20));
    expect(stall.reached).toBe(true);
    const { data: row } = await db().from("workspace_imports").update({ status: "failed" }).eq("id", old.id).select("workspace_id").single();
    const ws = row!.workspace_id as string;
    made.push(ws);
    stall.open();
    await old.done;

    expect((await db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(0);
    expect((await db().from("invitations").select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count).toBe(0);
  });
});
