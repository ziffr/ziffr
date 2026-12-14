// The Showcase service's job runner (GLOSSARY: Showcase, Showcase File, Showcase Partner; spec 0101 ticket 6 part B, decisions 14 and
// 18 to 22): each call of the job route claims ONE job (or continues a running one) and runs ONE bounded step of the Runner's plan,
// then writes where it stands into the job row, so a killed call is picked up by the next. Kinds: apply (build from the stored
// file), verify (read back against the file and the brief's coverage map), reset (take down, then build again), delete (take down,
// then the record). A cancel takes down what was built, so no half-built Workspace stays.
// SECURITY: runs the Runner on outside input as the service's own Runner person (showcase-runner-actor.ts), never a person. The stored
// file passes the very check `check` runs before anything is built; every Runner call names only the Showcase id of the job row,
// whose database steps are keyed on that mark. Nothing here takes a Showcase from a request: the route has no body. An error is
// recorded in plain words (never a path, a stack or database text); the real one goes to the server log with the job's id.
// The rule for what a Showcase CLAIMS (quotas, showcase_claimed): the larger of what is built and what its stored file makes. A failed
// or cancelled build keeps that claim from the stored file, so a Partner cannot dodge a quota by cancelling. The claim ends when the
// Showcase is deleted (the delete job ends with the record). A reset builds the same file, so its claim does not change.
import { Refused } from "./actor";
import { db } from "./db";
import { checkBundleBytes } from "./showcase-api";
import { applyWorkspace, finishApply, RUNNER_VERSION, teardownSome, verifyShowcase, type ShowcaseWorkspaceReport } from "./showcase-runner";
import { showcaseRunnerActor } from "./showcase-runner-actor";
import { liveVersionDigest, recordShowcaseVersion, type ShowcaseVersionSource } from "./showcase-versions";
import { ShowcaseRefused, showcasesAreOn } from "./showcase-switch";
import type { ExpandedShowcase } from "@ziffr/showcase";
import type { CompileContext } from "./showcase-compile";

/** What the caller of one tick may tune (tests do; the route does not). */
export type TickOptions = { maxRunning?: number; stale?: string; lease?: string; stepMs?: number; teardownPerStep?: number; beforeStep?: (kind: string) => Promise<void> };
/** What one tick answers: counts and words only, no id of anything built. */
export type TickResult = { ran: boolean; kind?: string; state?: string; done?: number; total?: number; step?: string };

type Progress = { done: number; total: number; step: string };
type Phase = "teardown" | "build" | "finish" | "verify" | "remove";
type Cursor = { day: string; phase: Phase; next: number; reports: ShowcaseWorkspaceReport[]; then: "build" | "remove" | null };
type Claimed = { job_id: string; showcase_uuid: string; showcase_id: string; partner_id: string; kind: string; cursor: Cursor | null; cancel_requested: boolean; resumed: boolean; lease_token: string };
type Outcome = { cursor: Cursor | null; progress: Progress; finished?: { state: "done" | "cancelled"; report: unknown } };

const SHOWCASE_ID = /^[a-z][a-z0-9-]{0,39}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ["apply", "verify", "reset", "delete"];
/** The most a step may take; the job route may run for 60 seconds. */
export const STEP_MS = 50_000;
/** The most Workspaces taken down in one step. */
const TEAR_PER_STEP = 5;

class StepTooSlow extends Error {}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const today = () => new Date().toISOString().slice(0, 10);

/** The words a person may read for a failure: a refusal says what it says, anything else is the same short sentence. */
function plainError(e: unknown): string {
  if (e instanceof StepTooSlow) return "One step of the build took too long and was given up. Queue it again; what was built so far is taken over.";
  if (e instanceof ShowcaseRefused || e instanceof Refused) return clip(e.message, 400);
  return "The build stopped on a problem Ziffr did not expect. Queue it again; if it happens again, tell Ziffr.";
}

async function bounded<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new StepTooSlow()), ms); });
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); }
}

/** The stored file of a Showcase (for the Partner's own reads of it too), checked again as `check` checks it: a file that no longer passes (a newer check) builds nothing. */
export async function storedFile(showcaseUuid: string): Promise<{ file: ExpandedShowcase; files: ReadonlyMap<string, Uint8Array>; digest: string; bytes: Uint8Array; type: string }> {
  const { data, error } = await db().from("showcase_bundles").select("bytes, content_type, digest").eq("showcase_uuid", showcaseUuid).maybeSingle();
  if (error) throw new Error("The stored file could not be read.");
  if (!data) throw new ShowcaseRefused("This Showcase has no file to build from. Upload the Showcase File first.");
  const hex = String(data.bytes);
  const bytes = new Uint8Array(Buffer.from(hex.startsWith("\\x") ? hex.slice(2) : hex, "hex"));
  const checked = checkBundleBytes(bytes, data.content_type as string);
  if (!checked.ok || !checked.expanded || !checked.files) throw new ShowcaseRefused("The stored file does not pass the check any more. Fix it and upload it again.");
  return { file: checked.expanded, files: checked.files, digest: data.digest as string, bytes, type: data.content_type as string };
}

/** "N of M requirements built" for a file with a brief: a requirement counts as built when the coverage map points at results
 * (not at a named gap) and what stands equals the file. Null when the file carries no brief. */
export function coverageLine(file: ExpandedShowcase, equal: boolean): string | null {
  const brief = (file as { brief?: { requirements?: { id: string }[]; coverage?: { ref: string; results?: string[]; gap?: string }[] } }).brief;
  const requirements = brief?.requirements ?? [];
  if (!brief || requirements.length === 0) return null;
  const lines = new Map((brief.coverage ?? []).map((c) => [c.ref, c]));
  const covered = requirements.filter((r) => (lines.get(r.id)?.results?.length ?? 0) > 0).length;
  const gaps = requirements.filter((r) => lines.get(r.id)?.gap !== undefined).length;
  const built = equal ? covered : 0;
  return `${built} of ${requirements.length} requirements built${gaps ? `; ${gaps} named as gaps the format cannot express` : ""}${equal ? "" : "; what stands does not equal the file"}.`;
}

/** The Version a rollback job restores, as its source names it (decision 18); null for any other source. Only a whole number counts. */
function restoredFromOf(source: unknown): number | null {
  const s = source as { kind?: unknown; restoredFrom?: unknown } | null;
  return s?.kind === "rollback" && typeof s.restoredFrom === "number" && Number.isInteger(s.restoredFrom) && s.restoredFrom >= 1 ? s.restoredFrom : null;
}

const setShowcase = async (id: string, patch: Record<string, unknown>) => {
  const { error } = await db().from("showcases").update(patch).eq("id", id);
  if (error) throw new Error("The Showcase could not be updated.");
};
const forgotten = { state: "new", built_digest: null, build_day: null, runner_version: null };

/** Runs one step of one claimed job and answers where it stands. Throws on a failure; the caller records it. */
async function step(job: Claimed, opts: TickOptions, deadline: number): Promise<Outcome> {
  if (!SHOWCASE_ID.test(job.showcase_id) || !KINDS.includes(job.kind)) throw new ShowcaseRefused("This job is not one the service knows.");
  const kind = job.kind;
  const day = job.cursor && DAY.test(String(job.cursor.day)) ? job.cursor.day : today();
  const actor = await showcaseRunnerActor();
  let cursor: Cursor = job.cursor && typeof job.cursor.phase === "string"
    ? { day, phase: job.cursor.phase, next: Math.max(0, Number(job.cursor.next) || 0), reports: Array.isArray(job.cursor.reports) ? job.cursor.reports : [], then: job.cursor.then ?? null }
    : { day, phase: kind === "apply" ? "build" : kind === "verify" ? "verify" : "teardown", next: 0, reports: [], then: kind === "reset" ? "build" : kind === "delete" ? "remove" : null };
  // A cancel stops at this step (decision 22) and takes nothing down: a check changed nothing, and a build or a reset that had
  // started leaves the Showcase `incomplete`, which the next apply or a delete puts right. A Showcase is never emptied by a
  // cancel, so a working one is not destroyed before a rebuild has made the next. A delete is finished anyway, since a
  // half-deleted Showcase helps no one.
  if (job.cancel_requested && kind !== "delete") {
    const started = (kind === "apply" || kind === "reset") && job.cursor !== null;
    if (started) await setShowcase(job.showcase_uuid, { state: "incomplete" });
    return { cursor: null, progress: { done: 0, total: 1, step: started ? "Cancelled; the Showcase is incomplete" : "Cancelled" }, finished: { state: "cancelled", report: { incomplete: started } } };
  }
  await opts.beforeStep?.(kind);
  // The time is up for this call: nothing more is written (its job is failed once this work has really ended).
  const late = () => { if (Date.now() > deadline) throw new StepTooSlow(); };

  if (kind === "reset" && job.cursor === null) {
    // A reset takes everything down first, so the stored file is checked BEFORE that: one a newer check rejects leaves the live
    // Showcase as it is, marked `needs attention` with the reason (decision 26), and the job fails in plain words.
    try { await storedFile(job.showcase_uuid); } catch (e) {
      if (e instanceof ShowcaseRefused) await db().from("showcases").update({ state: "needs_attention", attention: clip(e.message, 300) }).eq("id", job.showcase_uuid).eq("state", "ready");
      throw e;
    }
  }

  if (cursor.phase === "teardown") {
    late();
    const { left } = await teardownSome(actor, job.showcase_id, opts.teardownPerStep ?? TEAR_PER_STEP, () => Date.now() > deadline);
    const progress = { done: 0, total: 1, step: left > 0 ? `Taking down the Workspaces (${left} left)` : "Taken down" };
    if (left > 0) return { cursor, progress };
    if (cursor.then === "remove") return { cursor: { ...cursor, phase: "remove" }, progress: { done: 0, total: 1, step: "Removing the record" } };
    await setShowcase(job.showcase_uuid, forgotten);
    return { cursor: { ...cursor, phase: "build", next: 0, then: null }, progress: { done: 1, total: 2, step: "Taken down; building again" } };
  }

  if (cursor.phase === "remove") {
    // The record goes only now, after the teardown: a Showcase that still has Workspaces or an Organisation is refused by the database.
    late();
    // What a visitor or a Builder made for this Showcase goes first: Access Words, sessions, sign-in links and the visit log carry only its id (no
    // foreign key), so the record's deletion would leave them behind. The bundle and the jobs go with the record.
    for (const table of ["showcase_visit_sessions", "showcase_visit_links", "showcase_access_words", "showcase_visit_log"]) {
      const { error: gone } = await db().from(table).delete().eq("showcase_id", job.showcase_id);
      if (gone) throw new ShowcaseRefused("What visitors had for this Showcase could not be removed, so its record is kept. Queue the delete again.");
    }
    const { error } = await db().from("showcases").delete().eq("id", job.showcase_uuid);
    if (error) throw new ShowcaseRefused("The Showcase still has something built, so its record is kept. Queue the delete again.");
    return { cursor: null, progress: { done: 1, total: 1, step: "Deleted" }, finished: { state: "done", report: { deleted: true } } };
  }

  const { file, files, digest, bytes, type } = await storedFile(job.showcase_uuid);
  const ctx: CompileContext = { now: new Date(`${cursor.day}T12:00:00Z`), readFile: (p) => files.get(p) };
  const n = file.workspaces.length;
  const extra = kind === "reset" ? 1 : 0;

  if (cursor.phase === "verify") {
    late();
    const report = await verifyShowcase(actor, job.showcase_id, file, ctx);
    const { data: s } = await db().from("showcases").select("state").eq("id", job.showcase_uuid).single();
    if (!report.ok && s?.state === "ready") await setShowcase(job.showcase_uuid, { state: "needs_attention" });
    if (report.ok && s?.state === "needs_attention") await setShowcase(job.showcase_uuid, { state: "ready" });
    const differences = report.differences.slice(0, 20).map((d) => ({ path: clip(d.path, 200), expected: clip(d.expected, 200), found: clip(d.found, 200) }));
    return { cursor: null, progress: { done: 1, total: 1, step: "Checked" }, finished: { state: "done", report: { ok: report.ok, total: report.total, differences, differenceCount: report.differences.length, coverage: coverageLine(file, report.ok) } } };
  }

  if (cursor.phase === "build") {
    if (cursor.next === 0) {
      // Nothing to do when what stands was built from this file, today, by this Runner (decision 20); the Workspaces are counted too.
      const { data: s } = await db().from("showcases").select("state, built_digest, build_day, runner_version").eq("id", job.showcase_uuid).single();
      const { data: here } = await db().from("workspaces").select("id, importing_at").eq("showcase_id", job.showcase_id);
      if (kind === "apply" && s?.state === "ready" && s.built_digest === digest && s.build_day === cursor.day && s.runner_version === RUNNER_VERSION && (here ?? []).length === n && (here ?? []).every((w) => w.importing_at === null)) {
        return { cursor: null, progress: { done: n + 1, total: n + 1, step: "Already built today" }, finished: { state: "done", report: { unchanged: true, workspaces: n } } };
      }
      await setShowcase(job.showcase_uuid, { state: "building" });
    }
    if (cursor.next < n) {
      late();
      const made = await applyWorkspace(actor, job.showcase_id, file, ctx, cursor.next, job.resumed);
      const next = cursor.next + 1;
      return { cursor: { ...cursor, next, reports: [...cursor.reports, made], phase: next >= n ? "finish" : "build" }, progress: { done: extra + next, total: extra + n + 1, step: `Built Workspace ${next} of ${n}` } };
    }
    cursor = { ...cursor, phase: "finish" };
  }

  // finish: the Offers, the offered widgets and the read-back that must equal the file.
  late();
  const report = await finishApply(actor, job.showcase_id, file, ctx, cursor.reports);
  await setShowcase(job.showcase_uuid, { state: "ready", built_digest: digest, build_day: cursor.day, runner_version: RUNNER_VERSION, attention: null });
  const counts = { built: 0, rebuilt: 0, unchanged: 0 };
  for (const w of report.workspaces) counts[w.action]++;
  // An apply of a file that is not the live Version's is a new Showcase Version; the same file again (a new day's rebuild) is not,
  // and a reset is never one (spec 0102 decision 15).
  if (kind === "apply" && (await liveVersionDigest(job.showcase_uuid)) !== digest) {
    try {
      const { data: made } = await db().from("showcase_jobs").select("created_by, source, provenance").eq("id", job.job_id).maybeSingle();
      await recordShowcaseVersion(actor, { showcaseUuid: job.showcase_uuid, digest, runnerVersion: RUNNER_VERSION, file, type, bytes, state: "live", result: { workspaces: counts, offers: report.offers }, by: (made?.created_by as string | null) ?? null, ...(made?.source ? { source: made.source as ShowcaseVersionSource, provenance: made.provenance as "verified" | "stated", restoredFrom: restoredFromOf(made.source) } : {}) });
    } catch (e) {
      // The Showcase is built and ready: a history that could not be written must not turn a working build into a failed one.
      console.error(`Showcase job ${job.job_id}: the Showcase Version was not recorded:`, e instanceof Error ? e.message : "unknown");
    }
  }
  return { cursor: null, progress: { done: extra + n + 1, total: extra + n + 1, step: "Built" }, finished: { state: "done", report: { workspaces: counts, offers: report.offers, todo: report.todo.slice(0, 20).map((t) => clip(t, 300)), coverage: coverageLine(file, true) } } };
}

/** Claims and runs one step of one job, if any is due. Safe to call at once from several places: the claim is under a lock and a
 * job is held by one call at a time. Answers what happened in counts and words; never throws for a job's own failure. */
export async function showcaseJobTick(opts: TickOptions = {}): Promise<TickResult> {
  if (!(await showcasesAreOn())) return { ran: false };
  const { data, error } = await db().rpc("showcase_job_claim", { p_stale: opts.stale ?? "5 minutes", p_lease: opts.lease ?? "2 minutes", p_max_running: opts.maxRunning ?? 2 });
  if (error) throw new Error("The Showcase jobs could not be claimed.");
  const claimed = (Array.isArray(data) ? data[0] : data) as Claimed | undefined;
  if (!claimed) {
    // Idle: once a minute, the old jobs and upload entries go.
    if (new Date().getUTCSeconds() < 10) await db().rpc("showcase_jobs_cleanup");
    return { ran: false };
  }
  // The call that holds the job (its lease token) is the only one that may write to it: a call that stalled past its lease finds
  // the token changed and its write matches no row.
  const mine = () => db().from("showcase_jobs");
  const fail = async (e: unknown) => {
    console.error(`Showcase job ${claimed.job_id} (${claimed.kind}) failed:`, e instanceof Error ? e.message : "unknown");
    const words = plainError(e);
    // The file of a failed apply is read before the job is marked failed: once it is, a new upload may be queued and replace it.
    const stored = claimed.kind === "apply" ? await storedFile(claimed.showcase_uuid).catch(() => null) : null;
    const { data: held } = await mine().update({ state: "failed", error: words, finished_at: new Date().toISOString(), lease_until: null, lease_token: null, heartbeat_at: new Date().toISOString() }).eq("id", claimed.job_id).eq("lease_token", claimed.lease_token).select("id");
    // A Showcase whose build failed says so; one whose delete failed stays as it was. Only if this call still held the job.
    if ((held ?? []).length > 0 && (claimed.kind === "apply" || claimed.kind === "reset")) await db().from("showcases").update({ state: "failed" }).eq("id", claimed.showcase_uuid).neq("state", "needs_attention");
    // A failed apply is kept in the history too, with its words (spec 0102 decision 15); the live Version stays as it was.
    if ((held ?? []).length > 0 && stored) {
      try {
        const f = stored;
        const { data: made } = await db().from("showcase_jobs").select("created_by").eq("id", claimed.job_id).maybeSingle();
        await recordShowcaseVersion(await showcaseRunnerActor(), { showcaseUuid: claimed.showcase_uuid, digest: f.digest, runnerVersion: RUNNER_VERSION, file: f.file, type: f.type, bytes: f.bytes, state: "failed", result: { error: words }, by: (made?.created_by as string | null) ?? null });
      } catch { /* the history is a help; a failure to write it must not hide the build's own failure */ }
    }
    return words;
  };
  const ms = opts.stepMs ?? STEP_MS;
  const deadline = Date.now() + ms;
  const work = step(claimed, opts, deadline);
  let outcome: Outcome;
  try {
    outcome = await bounded(work, ms);
  } catch (e) {
    if (e instanceof StepTooSlow) {
      // The work cannot be stopped from outside, so it may still be writing: the job stays held (its lease runs on) and is marked
      // failed only once that work has really ended. Its checks of the deadline end it at the next write.
      work.then(() => undefined, () => undefined).then(() => fail(e)).catch(() => undefined);
      const words = plainError(e);
      return { ran: true, kind: claimed.kind, state: "failed", step: words };
    }
    const words = await fail(e);
    return { ran: true, kind: claimed.kind, state: "failed", step: words };
  }
  const now = new Date().toISOString();
  if (outcome.finished) {
    // A delete job outlives the record it belongs to (the job keeps the name; the claim also ends such a job if this call died first).
    await db().from("showcase_jobs").update({ state: outcome.finished.state, progress: outcome.progress, cursor: null, report: outcome.finished.report, finished_at: now, heartbeat_at: now, lease_until: null, lease_token: null }).eq("id", claimed.job_id).eq("lease_token", claimed.lease_token);
    // A reset that ended keeps its report on the Showcase: what was rebuilt and how long it took (decision 26), for its status.
    if (claimed.kind === "reset" && outcome.finished.state === "done") {
      const { data: j } = await db().from("showcase_jobs").select("started_at").eq("id", claimed.job_id).maybeSingle();
      const rep = outcome.finished.report as { workspaces?: unknown } | null;
      const seconds = j?.started_at ? Math.max(0, Math.round((Date.now() - new Date(j.started_at as string).getTime()) / 1000)) : null;
      await db().from("showcases").update({ last_reset_at: now, reset_report: { workspaces: rep?.workspaces ?? null, seconds }, nightly_skips: 0 }).eq("id", claimed.showcase_uuid);
    }
    return { ran: true, kind: claimed.kind, state: outcome.finished.state, ...outcome.progress };
  }
  await db().from("showcase_jobs").update({ progress: outcome.progress, cursor: outcome.cursor, heartbeat_at: now, lease_until: null, lease_token: null }).eq("id", claimed.job_id).eq("lease_token", claimed.lease_token);
  return { ran: true, kind: claimed.kind, state: "running", ...outcome.progress };
}
