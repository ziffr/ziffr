// Export Runs (GLOSSARY: Export Run; spec 0132, ticket #3516): one run of a Scheduled Export writes `values`, `metrics` and a
// manifest, stored sealed with the Workspace Key and deleted after their time.
// SECURITY: a run is nobody's. It holds what every Member sees and Offered Metrics whose Offer reaches beyond members, judged at
// every run with no person's rights, the maker's least of all. What may no longer be seen is deleted: at once by the database
// (export or Metric deleted or Archived, Share or Offer removed, Workspace closed) and by the job's sweep for the rest; every
// read judges again. Anything that cannot be checked refuses. Refusals name nothing; no value or name is written to a log.
import { holdOf } from "./held-sending";
import { createHash } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { audit, auditOrRefuse } from "./audit-log";
import { inCondensed, partOfCondensed, valueOfParts } from "./condensed-parts";
import { condensedFor } from "./condensed-values";
import { db } from "./db";
import { assertFewEnough, byteMeter, TooMuch } from "./export-bounds";
import { lastChanged } from "./export-changed";
import { lastDue } from "./export-due";
import { mailFailedPushes, pushExportRuns, settleExportPushes } from "./export-push";
import { PUSH_PROBLEM_WORDS } from "./export-destinations";
import { exportFiles, pieces, type ExportFile, type LeftOut, type MetricLine, type ValueRow } from "./export-files";
import { offeredBeyondMembers, type ExportedOffer } from "./offered-metrics";
import type { MailTransport } from "./mail";
import { periodEnd } from "./periods";
import { assertManagesExports, METRICS_PER_EXPORT, seenByEveryMember, storedScheduledExports, type ExportFormat, type ScheduledExport } from "./scheduled-exports";
import { EXPORT_KEEP_HOURS, EXPORT_MAX_MB, exportNumber } from "./scheduled-export-settings";
import { settingsInEffect } from "./settings-in-effect";
import { readParts, unapprovedTotals } from "./total-parts";
import { trialEnded } from "./trials";
import type { BreakdownRow, Metric } from "./types";
import { NOT_FINAL_STATES } from "./value-state";
import { isSealed, workspaceCipher } from "./workspace-keys";
import { allRows, getBreakdowns, getMetrics, getSeriesOf, mustRead, withInputs } from "./workspace-data";

/** The most Run now a Workspace takes in an hour, so that stored copies cannot be piled up. */
export const RUN_NOW_PER_HOUR = 20;
/** The most runs a list answers with. */
export const EXPORT_RUNS_SHOWN = 200;
const CHUNK = 100;
const UNREAD = "The export could not be read.";
const NOT_FOUND = "That file was not found.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One Export Run as Owners and Admins see it: facts about the run, no Metric's name and no value. */
export type ExportRun = {
  id: string; exportId: string; exportName: string; number: number; trigger: "schedule" | "now"; status: "running" | "ready" | "failed";
  failure: "too_large" | "withdrawn" | "interrupted" | "error" | null; reason: string | null; format: ExportFormat;
  createdAt: string; finishedAt: string | null; expiresAt: string; size: number | null; rows: number | null; metrics: number | null; leftOut: number | null;
  files: { name: string; rows: number; size: number; sha256: string }[]; filesDeletedAt: string | null; filesDeletedReason: string | null;
  /** Where the run stands on its way to the export's storage; null when it is not pushed. */
  push: { state: "waiting" | "pushed" | "failed" | "cancelled"; attempts: number; pushedAt: string | null; problem: string | null } | null;
  /** When a program first fetched a file of this run with an Access Key; null while none has. */
  fetchedAt: string | null;
};

type RunRow = Record<string, unknown>;

const REASONS = {
  too_large: (mb: unknown) => mb
    ? `The files would be larger than ${mb} MB, the most one run may hold. Nothing was written. Choose fewer Metrics.`
    : "There are too many Metrics or values for one run. Nothing was written. Choose fewer Metrics.",
  withdrawn: () => "What the files would hold may no longer be given out. Nothing was kept.",
  interrupted: () => "The run stopped before it was done.",
  error: () => "Ziffr could not write the files. Try Run now, or wait for the next run.",
};

function toRun(r: RunRow): ExportRun {
  const failure = (r.failure as ExportRun["failure"]) ?? null;
  return {
    id: r.id as string, exportId: r.export_id as string, exportName: r.export_name as string, number: r.number as number, trigger: r.due_at ? "schedule" : "now",
    status: r.status as ExportRun["status"], failure, reason: failure ? REASONS[failure](r.limit_mb) : null, format: r.format as ExportFormat,
    createdAt: r.created_at as string, finishedAt: (r.finished_at as string | null) ?? null, expiresAt: r.expires_at as string,
    size: r.size_bytes === null ? null : Number(r.size_bytes), rows: (r.row_count as number | null) ?? null, metrics: (r.metric_count as number | null) ?? null,
    leftOut: (r.left_out_count as number | null) ?? null, files: (r.files as ExportRun["files"] | null) ?? [],
    filesDeletedAt: (r.files_deleted_at as string | null) ?? null, filesDeletedReason: (r.files_deleted_reason as string | null) ?? null,
    push: r.push_state ? {
      state: r.push_state as NonNullable<ExportRun["push"]>["state"], attempts: r.push_attempts as number, pushedAt: (r.pushed_at as string | null) ?? null,
      problem: r.push_problem ? PUSH_PROBLEM_WORDS[r.push_problem as string] ?? null : null,
    } : null,
    fetchedAt: (r.fetched_at as string | null) ?? null,
  };
}

/** Of these Metrics of the Workspace, those a run may give out: every Member sees each, none is withheld for its inputs (ADR
 * 0009), and every Total it is or reads is open or adds up only Metrics every Member sees. Judged over all Metrics, chosen or
 * not. */
export async function givable(ws: string, all: readonly Metric[], ids: readonly number[]): Promise<{ ok: Set<number>; seen: Set<number> }> {
  const seen = await seenByEveryMember(ws, all);
  const parts = all.some((m) => m.total) ? await readParts(ws) : {};
  const byId = new Map(all.map((m) => [m.id, m]));
  const fine = (id: number) => {
    const m = byId.get(id);
    return Boolean(m) && !m!.inputs_withheld && (!m!.total || m!.total.open || (parts[id] ?? []).every((p) => seen.has(p.part)));
  };
  return { ok: new Set(ids.filter((id) => seen.has(id) && withInputs(all, [id]).every(fine))), seen };
}

/** What a run may give out now of these ids: the Workspace's own Metrics (givable) and the Offers beyond members. */
async function allowedNow(ws: string, ids: number[], all: readonly Metric[]): Promise<Set<number>> {
  const own = new Set(all.map((m) => m.id));
  const allowed = (await givable(ws, all, ids.filter((id) => own.has(id)))).ok;
  const foreign = ids.filter((id) => !own.has(id));
  if (foreign.length) for (const [id, offered] of Object.entries(await offeredBeyondMembers(ws, foreign, false))) if (offered) allowed.add(Number(id));
  return allowed;
}

/** The chosen Metrics of a Scheduled Export, its Tags resolved to the Metrics that carry them now; TooMuch over the most one
 * export may hold. */
async function chosenIds(ws: string, exp: ScheduledExport): Promise<number[]> {
  const ids = new Set(exp.metricIds);
  for (let from = 0; exp.tagIds.length; from += 1000) {
    const { data } = await mustRead(db().from("metric_tags").select("metric_id").eq("workspace_id", ws).in("tag_id", exp.tagIds).order("metric_id").order("tag_id").range(from, from + 999), UNREAD);
    for (const t of data ?? []) ids.add((t as { metric_id: number }).metric_id);
    if (ids.size > METRICS_PER_EXPORT || (data ?? []).length < 1000) break;
  }
  if (ids.size > METRICS_PER_EXPORT) throw new TooMuch(false);
  return [...ids].sort((a, b) => a - b);
}

/** Breakdown rows as lines, a part named after its whole. */
const lines = (rows: readonly BreakdownRow[], above = ""): { label: string; value: number }[] =>
  rows.flatMap((r) => [{ label: above + r.label, value: r.value }, ...lines(r.parts ?? [], `${above}${r.label} / `)]);

/** The recorded, final values of the Workspace's own Metrics, as `values` rows. `seen` is what every Member sees: a Total is
 * worked out from those parts only. */
async function ownValues(ws: string, all: Metric[], shown: Metric[], seen: Set<number>, meter: (lines: readonly object[]) => void): Promise<ValueRow[]> {
  if (!shown.length) return [];
  const ids = shown.map((m) => m.id);
  const inputs = withInputs(all, ids);
  const series = await getSeriesOf(ws, all, ids, {}, { sees: (id) => seen.has(id) });
  // While there is Demo Data, Condensed Values may be made of made-up ones, so none is written.
  const demo = (await holdOf(ws)).demo;
  const [condensed, unapproved, breakdowns, changed] = await Promise.all([
    demo ? ({} as Awaited<ReturnType<typeof condensedFor>>) : condensedFor(ws, ids, UNREAD),
    unapprovedTotals(ws, shown.map((metric) => ({ metric, points: series[metric.slug] ?? [] }))),
    getBreakdowns(ws, shown.filter((m) => !m.formula).map((m) => m.id)),
    lastChanged(ws, inputs),
  ]);
  // Read after the values, so a value that arrived while they were read is not written before it is approved.
  const waiting = new Set<string>();
  // The Metrics with any made-up value. prev and change carry one into later periods, so no calculation from them is written.
  const invented = new Set<number>();
  for (let at = 0; at < inputs.length; at += CHUNK) {
    const some = inputs.slice(at, at + CHUNK);
    const states = await allRows<{ metric_id: number; period_start: string }>((from, to) =>
      mustRead(db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", some).in("state", [...NOT_FINAL_STATES]).order("metric_id").order("period_start").range(from, to), UNREAD));
    for (const s of states) waiting.add(`${s.metric_id} ${s.period_start}`);
    // A made-up value, and whatever is calculated from one, never goes into a file.
    const madeUp = await allRows<{ metric_id: number; period_start: string }>((from, to) =>
      mustRead(db().from("observations").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", some).eq("made_up", true).order("id").range(from, to), UNREAD));
    for (const s of madeUp) { waiting.add(`${s.metric_id} ${s.period_start}`); invented.add(s.metric_id); }
  }
  const out: ValueRow[] = [];
  for (const m of shown) {
    const used = withInputs(all, [m.id]);
    if (demo && m.formula && used.some((id) => invented.has(id))) continue;
    const open = new Set(unapproved[m.id] ?? []);
    const spans = condensed[m.id] ?? [];
    const base = { metric: m.slug, unit: m.unit ?? "" };
    const from = out.length;
    for (const p of series[m.slug] ?? []) {
      if (p.value === null || p.value === undefined || inCondensed(spans, p.period) || open.has(p.period) || used.some((id) => waiting.has(`${id} ${p.period}`))) continue;
      const at = used.map((id) => changed[id]?.[p.period] ?? "").sort().at(-1) ?? "";
      const row = { ...base, period_start: p.period, period_end: periodEnd(p.period, m.period), changed_at: at };
      out.push({ ...row, value: p.value, breakdown: "" });
      for (const b of lines(breakdowns[m.id]?.[p.period] ?? [])) out.push({ ...row, value: b.value, breakdown: b.label });
    }
    for (const c of spans) {
      const value = valueOfParts(m.aggregation, [partOfCondensed(c)], c.of);
      if (value !== undefined) out.push({ ...base, period_start: c.period, period_end: periodEnd(c.period, c.into), value, breakdown: "", changed_at: "" });
    }
    meter(out.slice(from));
  }
  return out;
}

/** The `values` rows of one Offered Metric: its source's final values, as an Offer carries them. */
export function offeredValues(id: number, m: ExportedOffer): ValueRow[] {
  return m.series.filter((p) => p.value !== null && p.value !== undefined).flatMap((p) => {
    const row = { metric: `offered-${id}`, period_start: p.period, period_end: periodEnd(p.period, m.period), unit: m.unit ?? "", changed_at: m.changed[p.period] ?? "" };
    return [{ ...row, value: p.value, breakdown: "" }, ...lines(m.breakdowns[p.period] ?? []).map((b) => ({ ...row, value: b.value, breakdown: b.label }))];
  });
}

type Run = { id: string; number: number; createdAt: string };
type Built = { files: ExportFile[]; metricIds: number[]; rows: number; leftOut: number };

/** Writes the files of a run from what may be given out now. Records which Metrics they hold before reading a value, so that a
 * change while they are read deletes them. */
async function build(ws: string, exp: ScheduledExport, run: Run, maxBytes: number): Promise<Built | "withdrawn"> {
  const ids = await chosenIds(ws, exp);
  const all = await getMetrics(ws);
  const own = all.filter((m) => ids.includes(m.id));
  const { ok, seen } = await givable(ws, all, own.map((m) => m.id));
  const shown = own.filter((m) => ok.has(m.id));
  const foreign = ids.filter((id) => !own.some((m) => m.id === id));
  const offered = foreign.length ? await offeredBeyondMembers(ws, foreign, false) : {};
  const taken = [...shown.map((m) => m.id), ...foreign.filter((id) => offered[id])];
  const inputs = withInputs(all, shown.map((m) => m.id));
  const held = [...new Set([...taken, ...inputs])].map((metric_id) => ({ run_id: run.id, metric_id, workspace_id: ws, exported: taken.includes(metric_id) }));
  for (let at = 0; at < held.length; at += 500) {
    const { error } = await db().from("export_run_metrics").insert(held.slice(at, at + 500));
    if (error) throw new Error("The run could not be written.");
  }
  // A name is given only where every Member would still see the Metric were it not Archived.
  const hidden = own.filter((m) => !ok.has(m.id));
  const named = await seenByEveryMember(ws, hidden.map((m) => ({ ...m, archived_at: null })));
  const leftOut: LeftOut[] = [
    ...hidden.map((m) => ({ metric_id: m.id, ...(named.has(m.id) ? { name: m.name } : {}), reason: m.archived_at ? "archived" as const : "not_shared" as const })),
    ...foreign.filter((id) => !offered[id]).map((metric_id) => ({ metric_id, reason: "not_offered" as const })),
  ];
  await assertFewEnough(inputs, foreign.filter((id) => offered[id]));
  const meter = byteMeter(maxBytes);
  const metrics: MetricLine[] = shown.map((m) => ({ metric: m.slug, name: m.name, description: m.description ?? "", unit: m.unit ?? "", period: m.period, decimals: m.decimals }));
  meter(metrics);
  const values = await ownValues(ws, all, shown, seen, meter);
  const carried = foreign.length ? await offeredBeyondMembers(ws, foreign.filter((id) => offered[id]), true) : {};
  for (const [key, data] of Object.entries(carried)) {
    if (!data) return "withdrawn";
    const m = data as ExportedOffer;
    const rows = offeredValues(Number(key), m);
    meter(rows);
    for (const r of rows) values.push(r);
    metrics.push({ metric: `offered-${key}`, name: m.name, description: m.description ?? "", unit: m.unit ?? "", period: m.period, decimals: m.decimals });
  }
  // Judged again after reading: what was taken away meanwhile is not written.
  const still = await allowedNow(ws, taken, await getMetrics(ws));
  if (taken.some((id) => !still.has(id))) return "withdrawn";
  const files = exportFiles({ exportId: exp.id, number: run.number, at: run.createdAt, format: exp.format }, values, metrics, leftOut);
  return { files, metricIds: taken, rows: values.length, leftOut: leftOut.length };
}

async function store(ws: string, runId: string, files: ExportFile[]): Promise<void> {
  const cipher = await workspaceCipher(ws);
  for (const f of files) {
    let seq = 0;
    for (const piece of pieces(f.text)) {
      const content = cipher.seal({ table: "export_run_chunks", column: "content", row: place(runId, f.name, seq) }, piece);
      const { error } = await db().from("export_run_chunks").insert({ run_id: runId, workspace_id: ws, file: f.name, seq, content });
      if (error) throw new Error("The files could not be stored.");
      seq += 1;
    }
  }
}

/** The place a chunk's seal is bound to: its run, file and number. */
const place = (runId: string, file: string, seq: number) => `${runId}_${file.replace(".", "-")}_${seq}`;

async function failRun(ws: string, runId: string, failure: NonNullable<ExportRun["failure"]>, limitMb?: number): Promise<void> {
  await db().from("export_run_chunks").delete().eq("workspace_id", ws).eq("run_id", runId);
  await db().from("export_runs").update({ status: "failed", failure, limit_mb: limitMb ? Math.ceil(limitMb) : null, finished_at: new Date().toISOString() }).eq("workspace_id", ws).eq("id", runId).eq("status", "running");
}

/** Takes a run (once per due time) and writes its files. Answers the run's id, or why none was taken. */
async function start(ws: string, exp: ScheduledExport, due: Date | null, by: string | null): Promise<{ runId: string } | { why: string }> {
  const settings = await settingsInEffect();
  const expires = new Date(Date.now() + exportNumber(EXPORT_KEEP_HOURS, settings) * 3_600_000);
  const { data, error } = await db().rpc("claim_export_run", { p_workspace: ws, p_export: exp.id, p_due: due?.toISOString() ?? null, p_by: by, p_expires: expires.toISOString(), p_per_hour: RUN_NOW_PER_HOUR });
  if (error) throw new Error("The run could not be started.");
  const claim = data as { why?: string; id?: string; number?: number; created_at?: string };
  if (!claim.id) return { why: claim.why ?? "gone" };
  const run = { id: claim.id, number: claim.number!, createdAt: new Date(claim.created_at!).toISOString() };
  const limit = exportNumber(EXPORT_MAX_MB, settings);
  try {
    const built = await build(ws, exp, run, limit * 1024 * 1024);
    if (built === "withdrawn") { await failRun(ws, run.id, "withdrawn"); return { runId: run.id }; }
    const size = built.files.reduce((sum, f) => sum + f.size, 0);
    // Never cut short: over the limit nothing is stored.
    if (size > limit * 1024 * 1024) { await failRun(ws, run.id, "too_large", limit); return { runId: run.id }; }
    await store(ws, run.id, built.files);
    const done = await db().from("export_runs").update({
      status: "ready", finished_at: new Date().toISOString(), size_bytes: size, row_count: built.rows, metric_count: built.metricIds.length, left_out_count: built.leftOut,
      files: built.files.map(({ name, rows, size: bytes, sha256 }) => ({ name, rows, size: bytes, sha256 })),
    }).eq("workspace_id", ws).eq("id", run.id).eq("status", "running").is("files_deleted_at", null).select("id");
    if (done.error) throw new Error("The run could not be finished.");
    // Something in the files was taken away while they were written.
    if (!done.data?.length) await failRun(ws, run.id, "withdrawn");
  } catch (e) {
    if (e instanceof TooMuch) { await failRun(ws, run.id, "too_large", e.bytes ? limit : undefined); return { runId: run.id }; }
    console.error("Export Run failed:", run.id, e instanceof Error ? e.name : "unknown");
    await failRun(ws, run.id, "error");
  }
  return { runId: run.id };
}

async function runRow(ws: string, id: unknown): Promise<RunRow | null> {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const { data, error } = await db().from("export_runs").select("*").eq("workspace_id", ws).eq("id", id).maybeSingle();
  if (error) throw new Error(UNREAD);
  return data;
}

/** Runs a Scheduled Export at once, for an Owner or Admin, and answers the run. */
export async function runScheduledExportNow(actor: Actor, id: string): Promise<ExportRun> {
  assertManagesExports(actor);
  const ws = actor.workspaceId;
  const [exp] = typeof id === "string" && UUID.test(id) ? await storedScheduledExports(ws, id) : [];
  if (!exp) throw new Forbidden("That Scheduled Export was not found.");
  if (await trialEnded(ws)) throw new Refused("The trial of this Workspace is over or the Workspace is closed, so nothing is exported.");
  await audit(actor, { kind: "scheduled_export.run_now", object: { type: "scheduled_export", id: exp.id, name: exp.name } });
  const started = await start(ws, exp, null, actor.personId);
  if ("why" in started) {
    if (started.why === "busy") throw new Refused("This Scheduled Export is running now. Wait until it is done.");
    if (started.why === "limit") throw new Refused(`Run now can be used ${RUN_NOW_PER_HOUR} times an hour in a Workspace. Try again later.`);
    throw new Forbidden("That Scheduled Export was not found.");
  }
  return toRun((await runRow(ws, started.runId))!);
}

/** The Export Runs of the Workspace, newest first (all, or one Scheduled Export's), for its Owners and Admins. */
export async function listExportRuns(actor: Actor, exportId?: string): Promise<ExportRun[]> {
  assertManagesExports(actor);
  if (exportId !== undefined && !(typeof exportId === "string" && UUID.test(exportId))) return [];
  let query = db().from("export_runs").select("*").eq("workspace_id", actor.workspaceId);
  if (exportId) query = query.eq("export_id", exportId);
  const { data, error } = await query.order("created_at", { ascending: false }).order("number", { ascending: false }).limit(EXPORT_RUNS_SHOWN);
  if (error) throw new Error(UNREAD);
  return (data ?? []).map(toRun);
}

/** A Scheduled Export whose program seems to have stopped fetching: `number` is the newest run whose time ran out unfetched. */
export type UnfetchedExport = { exportId: string; number: number; expiredAt: string };

/** For the Owners' and Admins' warning (spec 0132: Ziffr shows whether each run was fetched, and warns if none has been for a
 * while). Only exports that have a key which fetches them (not revoked; an ended one still counts, that is a common cause).
 * Warns once a run made while such a key existed ran out of time unfetched and no run since was fetched. */
export async function listUnfetchedExports(actor: Actor, now = new Date()): Promise<UnfetchedExport[]> {
  assertManagesExports(actor);
  const ws = actor.workspaceId;
  const keys = await db().from("access_keys").select("export_id, created_at").eq("workspace_id", ws).is("revoked_at", null).not("export_id", "is", null);
  if (keys.error) throw new Error(UNREAD);
  const since = new Map<string, number>();
  for (const k of keys.data ?? []) since.set(k.export_id as string, Math.min(since.get(k.export_id as string) ?? Infinity, Date.parse(k.created_at as string)));
  const out: UnfetchedExport[] = [];
  for (const exp of await storedScheduledExports(ws)) {
    const from = since.get(exp.id);
    if (from === undefined) continue;
    const { data, error } = await db().from("export_runs").select("number, expires_at, fetched_at").eq("workspace_id", ws).eq("export_id", exp.id).eq("status", "ready").order("number", { ascending: false }).limit(EXPORT_RUNS_SHOWN);
    if (error) throw new Error(UNREAD);
    for (const r of data ?? []) {
      if (r.fetched_at) break;
      const expires = Date.parse(r.expires_at as string);
      if (expires > now.getTime()) continue;
      if (expires > from) out.push({ exportId: exp.id, number: r.number as number, expiredAt: r.expires_at as string });
      break;
    }
  }
  return out;
}

/** One file of a ready run of this Workspace, checked as every way out must: not expired or deleted, the Workspace still open and
 * everything in it still to be given out (else the files are deleted now). Null for every reason alike. No person is asked: the
 * caller (the API, a push) has decided who may have the Workspace's files. */
export async function openExportRunFile(workspaceId: string, runId: string, name: string): Promise<{ name: string; content: string; sha256: string } | null> {
  const run = await runRow(workspaceId, runId);
  if (!run || run.status !== "ready" || run.files_deleted_at || Date.parse(run.expires_at as string) <= Date.now()) return null;
  const file = ((run.files as ExportRun["files"] | null) ?? []).find((f) => f.name === name);
  if (!file || (await trialEnded(workspaceId))) return null;
  const held = await allRows<{ metric_id: number }>((from, to) =>
    mustRead(db().from("export_run_metrics").select("metric_id").eq("workspace_id", workspaceId).eq("run_id", run.id as string).eq("exported", true).order("metric_id").range(from, to), UNREAD));
  const ids = held.map((h) => h.metric_id);
  const allowed = await allowedNow(workspaceId, ids, await getMetrics(workspaceId));
  if (ids.length !== run.metric_count || ids.some((id) => !allowed.has(id))) {
    await drop([run.id as string], "not_visible");
    return null;
  }
  const cipher = await workspaceCipher(workspaceId);
  const parts: string[] = [];
  for (let from = 0; ; from += 20) {
    const { data, error } = await db().from("export_run_chunks").select("seq, content").eq("workspace_id", workspaceId).eq("run_id", run.id as string).eq("file", file.name).order("seq").range(from, from + 19);
    if (error) throw new Error(UNREAD);
    for (const c of data ?? []) {
      const stored = c.content as string;
      const plain = cipher.sealing && !isSealed(stored) ? null : cipher.open({ table: "export_run_chunks", column: "content", row: place(run.id as string, file.name, c.seq as number) }, stored);
      if (plain === null) return null;
      parts.push(plain);
    }
    if ((data ?? []).length < 20) break;
  }
  const content = parts.join("");
  // What does not match what was written is not given out.
  return createHash("sha256").update(content, "utf8").digest("hex") === file.sha256 ? { name: file.name, content, sha256: file.sha256 } : null;
}

/** One file of a run for an Owner or Admin of the Workspace; written in the Audit Log before it is handed over. */
export async function readExportRunFile(actor: Actor, runId: string, name: string): Promise<{ name: string; content: string; sha256: string }> {
  assertManagesExports(actor);
  const found = await openExportRunFile(actor.workspaceId, runId, name);
  if (!found) throw new Forbidden(NOT_FOUND);
  const run = (await runRow(actor.workspaceId, runId))!;
  await auditOrRefuse(actor, { kind: "scheduled_export.file_read", object: { type: "scheduled_export", id: run.export_id as string, name: run.export_name as string }, details: { run: run.number as number, file: found.name } });
  return found;
}

async function drop(runIds: string[], reason: string): Promise<void> {
  const { error } = await db().rpc("drop_export_files", { p_runs: runIds, p_reason: reason });
  if (error) throw new Error("The files could not be deleted.");
}

/** Deletes what is past its time, ends runs that stopped half way, and deletes the files of runs holding what may no longer be
 * given out (the cases the database cannot see by itself: a Group, an Offer's maker, a trial's end). Answers how many. */
async function sweep(now: Date): Promise<number> {
  const stuck = await db().from("export_runs").select("id, workspace_id").eq("status", "running").lt("created_at", new Date(now.getTime() - 30 * 60_000).toISOString()).limit(500);
  if (stuck.error) throw new Error(UNREAD);
  for (const r of stuck.data ?? []) await failRun(r.workspace_id as string, r.id as string, "interrupted");
  const live = await allRows<{ id: string; workspace_id: string; expires_at: string; status: string }>((from, to) =>
    mustRead(db().from("export_runs").select("id, workspace_id, expires_at, status").is("files_deleted_at", null).neq("status", "failed").order("id").range(from, to), UNREAD));
  const expired = live.filter((r) => Date.parse(r.expires_at) <= now.getTime()).map((r) => r.id);
  let dropped = expired.length;
  if (expired.length) await drop(expired, "expired");
  const rest = live.filter((r) => r.status === "ready" && !expired.includes(r.id));
  for (const ws of new Set(rest.map((r) => r.workspace_id))) {
    const runs = rest.filter((r) => r.workspace_id === ws).map((r) => r.id);
    try {
      if (await trialEnded(ws)) { await drop(runs, "workspace_closed"); dropped += runs.length; continue; }
      const held: { run_id: string; metric_id: number }[] = [];
      for (let at = 0; at < runs.length; at += CHUNK) {
        const some = runs.slice(at, at + CHUNK);
        held.push(...(await allRows<{ run_id: string; metric_id: number }>((from, to) =>
          mustRead(db().from("export_run_metrics").select("run_id, metric_id").eq("workspace_id", ws).in("run_id", some).eq("exported", true).order("run_id").order("metric_id").range(from, to), UNREAD))));
      }
      const allowed = await allowedNow(ws, [...new Set(held.map((h) => h.metric_id))], await getMetrics(ws));
      const gone = [...new Set(held.filter((h) => !allowed.has(h.metric_id)).map((h) => h.run_id))];
      if (gone.length) { await drop(gone, "not_visible"); dropped += gone.length; }
    } catch (e) {
      // Every read judges again, so a sweep that could not look gives nothing out; the next one looks again.
      console.error("Export files could not be checked:", ws, e instanceof Error ? e.name : "unknown");
    }
  }
  return dropped;
}

/** The job (POST /api/jobs/exports): deletes what must go, runs every Scheduled Export whose latest due time has not been run,
 * pushes what waits for its storage and tells the Owners of what was given up. Safe to call as often as wanted and at the same
 * moment from several places. Stops starting runs after `budgetMs`. */
export async function runDueExports(now = new Date(), budgetMs = 240_000, transport?: MailTransport): Promise<{ run: number; dropped: number; failed: number; pushed: number; mailed: number }> {
  const began = Date.now();
  const dropped = await sweep(now);
  // Never earlier than the clock: a run made during this call is due for its push at once.
  const clock = () => new Date(Math.max(now.getTime(), Date.now()));
  await settleExportPushes(clock());
  // Retries first, but with half the time at most, so that neither they nor the new runs starve the other.
  let { pushed } = await pushExportRuns(clock(), began + budgetMs / 2);
  const rows = await allRows<{ id: string; workspace_id: string; created_at: string; updated_at: string }>((from, to) =>
    mustRead(db().from("scheduled_exports").select("id, workspace_id, created_at, updated_at").order("id").range(from, to), UNREAD));
  let run = 0;
  let failed = 0;
  for (const row of rows) {
    if (Date.now() - began > budgetMs) break;
    try {
      const [exp] = await storedScheduledExports(row.workspace_id, row.id);
      if (!exp) continue;
      const due = lastDue(exp.schedule, exp.timeZone, now, new Date(row.updated_at), new Date(row.created_at));
      if (!due || (await trialEnded(row.workspace_id))) continue;
      const started = await start(row.workspace_id, exp, due, null);
      if ("runId" in started) run += 1;
    } catch (e) {
      failed += 1;
      console.error("A Scheduled Export could not be run:", row.id, e instanceof Error ? e.name : "unknown");
    }
  }
  pushed += (await pushExportRuns(clock(), began + budgetMs)).pushed;
  await settleExportPushes(clock());
  return { run, dropped, failed, pushed, mailed: (await mailFailedPushes(transport)).mailed };
}
