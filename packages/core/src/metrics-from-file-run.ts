// Creating many Metrics from a Metric File (GLOSSARY: Metric File; spec 0115, "The operation", "Running it twice", "Plan
// limit behaviour", "Audit Log"): the preview, which reads and writes nothing, and the run, which makes each row through the
// one single-create path (`createMetric`) so the file and the New metric form cannot drift. Only an Owner or Admin of the
// Workspace may do either; an Organisation Admin who is not a Member of it gets nothing and never reads content. The server
// reads the file itself both times, never a preview from the browser. The file never creates a person, never invites, and
// sends no message and no first Prompt; an Owner email that matches no Member means the uploader owns the Metric.
import { personBlockedIn } from "./user-block";
import { createHash } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { assertCan } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { createMetric, metricEffects, type MetricEffects } from "./metrics";
import { readMetricFile, type MetricFileReading, type MetricFileRowOk } from "./metrics-from-file";
import { otherNameKey } from "./other-names";
import { visibleMetricIds } from "./access";
import { peopleIn } from "./submissions";
import { trialLimitsNow } from "./trial-limits-in-effect";
import { trialEndsAt, trialLimitMessage } from "./trials";
import { getMetrics } from "./workspace-data";
import { graceNow, LimitReached, limitOf, metricCount, metricsAllowed } from "./workspace-limits";

/** The one answer for a name that is taken: it names no Metric, owner or id, so it tells the uploader nothing beyond "this name is in use". */
export const METRIC_NAME_TAKEN = "A Metric with this name already exists.";

/** What the preview says about one row of the file. */
export type MetricFilePreviewState = "will_make" | "needs_owner" | "problem" | "exists" | "same_name";

/** One row of the preview: the file's own words about itself and what would happen to it. `waits` is true for a row that
 * would be made but lies beyond the Plan's room, so the run would stop before it. */
export type MetricFilePreviewRow = { row: number; name: string; state: MetricFilePreviewState; message: string; notes: string[]; waits: boolean };

/** The preview of a Metric File, or why none of the file is read. Counts and the file's own rows only. */
export type MetricFilePreview =
  | {
    ok: true;
    /** A fingerprint of the bytes, so the screen can tell the person is confirming the file they looked at; the run reads the file again regardless. */
    previewKey: string;
    rows: MetricFilePreviewRow[];
    counts: { total: number; willMake: number; needOwner: number; problem: number; exists: number; sameName: number };
    /** How many more Metrics the Plan allows right now, or null for no limit. */
    room: number | null;
    unknownColumns: string[];
  }
  | { ok: false; reason: string; message: string };

/** How one row went in a run. */
export type MetricFileRunState = "made" | "made_needs_owner" | "skipped_exists" | "skipped_same_name" | "not_made" | "limit_reached";

/** The result for one row. `metricId` and `slug` are given only for a Metric the uploader owns (and so sees). */
export type MetricFileRunRow = { row: number; name: string; ok: boolean; state: MetricFileRunState; message: string; notes: string[]; metricId?: number; slug?: string };

/** The result of a run. `needOwner` counts the Metrics that fell back to the uploader; `needOwnerMetrics` lists them. */
export type MetricFileRunResult =
  | {
    ok: true;
    made: number; skipped: number; failed: number; needOwner: number; stoppedAtLimit: boolean;
    needOwnerMetrics: { row: number; name: string; metricId: number; slug: string }[];
    results: MetricFileRunRow[];
  }
  | { ok: false; reason: string; message: string };

/** Refuses anyone but an Owner or Admin of the Workspace, as a person, in this Workspace. The membership is read again, so an
 * Organisation Admin who is not a Member, or a role that was claimed, gets nothing. */
async function assertMayUseMetricFile(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  if (actor.key || actor.viaKey || !actor.personId || !actor.workspaceId) throw new Forbidden();
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
  assertCan(actor, "create");
  const { data } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  if (!data || (data.role !== "owner" && data.role !== "admin")) throw new Forbidden();
}

/** The row's people and names resolved against this Workspace alone, one read for the whole file. */
type Plan = {
  reading: Extract<MetricFileReading, { ok: true }>;
  previewKey: string;
  rows: (MetricFilePreviewRow & { ok?: MetricFileRowOk; ownerId?: string; submitterIds?: string[] })[];
  room: number | null;
};

/** Where Members may own things and who may be named as a Submitter, by lower-case email: this Workspace only, so nothing
 * is said about a person elsewhere on the Installation. */
async function peopleByEmail(actor: Actor): Promise<{ owners: Map<string, string>; submitters: Map<string, string> }> {
  const ws = actor.workspaceId;
  const [people, { data: memberships }] = await Promise.all([peopleIn(ws, { contactDetails: true }), db().from("memberships").select("user_id, role").eq("workspace_id", ws)]);
  const mayOwn = new Set((memberships ?? []).filter((m) => m.role !== "guest").map((m) => m.user_id as string));
  const owners = new Map<string, string>();
  const submitters = new Map<string, string>();
  // A person blocked in the Organisation (spec 0114) may not own: left out like a non-Member, so the file says nothing
  // about who is blocked. A block that cannot be read counts as blocked.
  const blocked = new Set<string>();
  await Promise.all([...mayOwn].map(async (id) => { if (await personBlockedIn(id, ws).catch(() => true)) blocked.add(id); }));
  for (const p of people) {
    const email = String(p.email ?? "").trim().toLowerCase();
    if (!email) continue;
    if (!submitters.has(email)) submitters.set(email, p.id);
    if (mayOwn.has(p.id) && !blocked.has(p.id) && !p.contact && !owners.has(email)) owners.set(email, p.id);
  }
  return { owners, submitters };
}

/** How many more Metrics the Plan allows now (the Workspace Limit with its grace rules, and a trial's own limit), or null. */
async function roomLeft(actor: Actor, cap: number): Promise<number | null> {
  const ws = actor.workspaceId;
  const [limit, count, grace, { data }, trial] = await Promise.all([
    limitOf(ws), metricCount(ws), graceNow(),
    db().from("workspaces").select("over_limit_since, last_grace_started_at").eq("id", ws).maybeSingle(),
    trialEndsAt(ws),
  ]);
  let room: number | null = null;
  if (limit) {
    const since = data?.over_limit_since ? new Date(data.over_limit_since as string) : null;
    const last = data?.last_grace_started_at ? new Date(data.last_grace_started_at as string) : null;
    room = metricsAllowed(count, limit.metrics, since, new Date(), last, grace, cap);
  }
  if (trial && trial.getTime() > Date.now()) room = Math.min(room ?? Infinity, Math.max(0, trialLimitsNow().metrics - count));
  return room;
}

/** Reads the file and decides each row for this Workspace, without writing anything. */
async function plan(actor: Actor, file: string | Uint8Array): Promise<Plan | { ok: false; reason: string; message: string }> {
  await assertMayUseMetricFile(actor);
  const reading = readMetricFile(file);
  if (!reading.ok) return { ok: false, reason: reading.reason, message: reading.message };
  const bytes = typeof file === "string" ? new TextEncoder().encode(file) : file;
  const previewKey = createHash("sha256").update(bytes).digest("hex");
  const ws = actor.workspaceId;
  const [{ owners, submitters }, all] = await Promise.all([peopleByEmail(actor), getMetrics(ws)]);
  // Only Metrics the uploader may see (Archived ones too) can make a name "taken", by the visibility read the Metrics list uses.
  // An Owner or Admin does not see every Metric, so a name held only by a hidden Metric must not answer "exists" (rule 3 of
  // AGENTS.md); such a row is made, as the form would, and `createMetric` only de-duplicates the slug.
  const seen = await visibleMetricIds(ws, actor.personId, all);
  const taken = new Set(all.filter((m) => seen.has(m.id)).map((m) => otherNameKey(String(m.name).trim())));
  const firstByName = new Map<string, number>();
  const made: Plan["rows"] = [];
  for (const r of reading.rows) {
    if (!r.ok) { made.push({ row: r.row, name: r.name, state: "problem", message: r.message, notes: [], waits: false }); continue; }
    const key = otherNameKey(r.name);
    if (taken.has(key)) { made.push({ row: r.row, name: r.name, state: "exists", message: METRIC_NAME_TAKEN, notes: [], waits: false }); continue; }
    const earlier = firstByName.get(key);
    if (earlier !== undefined) { made.push({ row: r.row, name: r.name, state: "same_name", message: `Same name as row ${earlier}.`, notes: [], waits: false }); continue; }
    firstByName.set(key, r.row);
    const notes = [...r.notes];
    const ownerId = r.ownerEmail ? owners.get(r.ownerEmail) : undefined;
    let submitterIds: string[] | undefined;
    if (r.submitterEmails) {
      submitterIds = [];
      for (const e of r.submitterEmails) {
        const id = submitters.get(e);
        if (id) { if (!submitterIds.includes(id)) submitterIds.push(id); } else notes.push(`${e} is not a Member or Contact of this Workspace, so they were left out.`);
      }
      if (!submitterIds.length) { submitterIds = undefined; notes.push("Nobody named under Who submits is here, so you submit."); }
    }
    // The uploader named as the owner is no case of "needs an owner"; nobody found means the uploader owns it and it is listed.
    const needsOwner = ownerId === undefined;
    const other = ownerId !== undefined && ownerId !== actor.personId;
    if (needsOwner) notes.push(r.ownerEmail ? `${r.ownerEmail} is not a Member of this Workspace, so you own it.` : "No owner email, so you own it.");
    made.push({ row: r.row, name: r.name, state: needsOwner ? "needs_owner" : "will_make", message: needsOwner ? "Will be made; you own it until you hand it over." : "Will be made.", notes, waits: false, ok: r, ownerId: other ? ownerId : undefined, submitterIds });
  }
  const room = await roomLeft(actor, 1000);
  if (room !== null) {
    let seen = 0;
    for (const r of made) if (r.state === "will_make" || r.state === "needs_owner") r.waits = ++seen > room;
  }
  return { reading, previewKey, rows: made, room };
}

/** Shows what a Metric File would do, for an Owner or Admin, and makes and sends nothing. Counts and the file's own rows only:
 * a name that is taken is answered with the same words whoever owns the Metric. Throws `Forbidden` for anyone else. */
export async function previewMetricsFromFile(actor: Actor, file: string | Uint8Array): Promise<MetricFilePreview> {
  const p = await plan(actor, file);
  if (!("rows" in p)) return p;
  const count = (s: MetricFilePreviewState) => p.rows.filter((r) => r.state === s).length;
  return {
    ok: true, previewKey: p.previewKey, room: p.room, unknownColumns: p.reading.unknownColumns,
    rows: p.rows.map(({ row, name, state, message, notes, waits }) => ({ row, name, state, message, notes, waits })),
    counts: { total: p.rows.length, willMake: count("will_make"), needOwner: count("needs_owner"), problem: count("problem"), exists: count("exists"), sameName: count("same_name") },
  };
}

/** The effects of a Metric made from a file: its first Version says so, and nobody is sent a first Prompt (the first request
 * goes out in the usual round, so forty Metrics do not send forty at once). */
const fileEffects: MetricEffects = {
  recordCreated: (metricId, by, message) => metricEffects.recordCreated(metricId, by, message === "Created" ? "Created from a file" : message),
  promptSubmitter: async () => false,
};

/** Makes the Metrics of a Metric File, row by row, for an Owner or Admin. The file is read again here; `confirmedPreviewKey`,
 * when given, only checks that it is the file that was previewed. Each row goes through `createMetric`, so every rule of the
 * form holds; one that fails never hides the others, and the first row the Plan refuses ends the run (it and the rest that
 * would have been made say "limit reached"). Writes one Audit Log line per Metric and one summary with counts only. */
export async function createMetricsFromFile(actor: Actor, file: string | Uint8Array, confirmedPreviewKey?: string): Promise<MetricFileRunResult> {
  const p = await plan(actor, file);
  if (!("rows" in p)) return p;
  if (confirmedPreviewKey !== undefined && confirmedPreviewKey !== p.previewKey) return { ok: false, reason: "changed", message: "That is not the file you looked at. Choose it and preview it again." };
  const results: MetricFileRunRow[] = [];
  const needOwnerMetrics: { row: number; name: string; metricId: number; slug: string }[] = [];
  let stopped = false;
  for (const r of p.rows) {
    const base = { row: r.row, name: r.name, notes: r.notes };
    if (r.state === "problem") { results.push({ ...base, ok: false, state: "not_made", message: r.message }); continue; }
    if (r.state === "exists") { results.push({ ...base, ok: false, state: "skipped_exists", message: METRIC_NAME_TAKEN }); continue; }
    if (r.state === "same_name") { results.push({ ...base, ok: false, state: "skipped_same_name", message: r.message }); continue; }
    if (stopped) { results.push({ ...base, ok: false, state: "limit_reached", message: "Not made: the limit was reached." }); continue; }
    const ok = r.ok!;
    const mine = r.ownerId === undefined;
    try {
      const made = await createMetric(actor, { ...ok.input, submitters: r.submitterIds ?? [actor.personId] }, fileEffects, { ...(mine ? {} : { ownerId: r.ownerId }), fromFile: true });
      if (r.state === "needs_owner") {
        needOwnerMetrics.push({ row: r.row, name: r.name, metricId: made.id, slug: made.slug });
        results.push({ ...base, ok: true, state: "made_needs_owner", message: "Made. You own it until you hand it over.", metricId: made.id, slug: made.slug });
      } else results.push({ ...base, ok: true, state: "made", message: "Made.", ...(mine ? { metricId: made.id, slug: made.slug } : {}) });
    } catch (e) {
      if (e instanceof LimitReached || (e instanceof Error && e.message === trialLimitMessage("ZF430"))) {
        stopped = true;
        results.push({ ...base, ok: false, state: "limit_reached", message: e.message });
      } else results.push({ ...base, ok: false, state: "not_made", message: e instanceof Forbidden || e instanceof Refused ? e.message : "Could not be made. Try again." });
    }
  }
  const count = (s: MetricFileRunState) => results.filter((x) => x.state === s).length;
  const made = results.filter((x) => x.ok).length;
  const skipped = count("skipped_exists") + count("skipped_same_name");
  const failed = count("not_made");
  const out = { ok: true as const, made, skipped, failed, needOwner: needOwnerMetrics.length, stoppedAtLimit: stopped, needOwnerMetrics, results };
  // The Metrics exist, so a summary line that cannot be written is logged without data and never throws the results away.
  try {
    await audit(actor, { kind: "metrics.created_from_file", object: { type: "workspace", id: actor.workspaceId }, details: { asked: results.length, made, skipped, failed, need_owner: out.needOwner, stopped_at_limit: stopped } });
  } catch (e) {
    console.error("metrics.created_from_file: summary audit write failed", e instanceof Error ? e.message : "unknown");
  }
  return out;
}
