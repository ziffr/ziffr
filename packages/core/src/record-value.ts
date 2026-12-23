// Recording a value under its Metric's In-period Aggregation (GLOSSARY: In-period Aggregation, Observation, Breakdown, Workspace Key;
// spec 0028 step 2, ticket #248; spec 0022). Values are sealed, so the database can no longer add them up or find a
// Breakdown row to add to: the core reads the period's values, applies the rule itself (adding up exactly, as the
// database's numeric did, see adding-up.ts), seals what it writes for the row it lives in, and hands it to record_value,
// which writes only if the rows are still as the core read them (a compare-and-swap under the same lock as before) and
// raises ZF409 otherwise. The core then reads again, a few times. Security: a value is opened and sealed here and
// nowhere else in this path; the database sees ciphertext (or, where the Workspace seals nothing, the plain number).
import { BREAKDOWN_PARENTS, readParents } from "@ziffr/pack/breakdown-parents";
import { db } from "./db";
import { addUp } from "./adding-up";
import { numberPlace, openRow, reserveIds } from "./sealed-columns";
import { isSealed, normaliseForIndex, workspaceCipher, type WorkspaceCipher } from "./workspace-keys";
import { checkAgainstRange, rangeForWrite } from "./range-hold";
import { isInPeriodAggregation, planFigure } from "./period-aggregation";
import { foldInto, foldKeepsFigure, orderBlocks, partsOf, planFigureBlocks, setBlocksOf, summaryOf, SUMMARY_PARTS, type Summary } from "./raw-fold";
import { rawSettings } from "./raw-settings";
import type { Metric } from "./types";
import { ratingRowOf, ratingValueRefusal } from "./rating-values";
import { scaleOf, takesValue } from "./rating-scale";

/** What recording a value did: the value's id, the outcome, what was there before and what is there now. */
export type Recorded = { /** The value lies outside the Metric's Allowed range and its period waits for Approval (range-hold.ts). */ heldOutsideRange?: boolean; /** The Metric has a range and the value fits it: a hold of the range on the period ended with the write. */ fitsRange?: boolean; observation_id: number; outcome: string; before: number | string | null; after: number | string; earlier: number; /** Who entered the value this one replaced, when that was a Filled-in Value (spec 0046). */ replacedFilledIn?: string | null; /** The same person sent the number that is there again and nothing was written (standsAsSent). */ unchanged?: boolean };

/** A row of a Breakdown as a submission gives it: its label and value, and the label of the row it is a part of when it is (spec 0041, ticket 12). */
export type BreakdownInput = { label: string; value: number; parent?: string | null };

/** A Breakdown the core refuses to write, in words (rows that would stand where they cannot): nothing is recorded. */
export class BreakdownRefused extends Error {
  /** `existing`: the refusal depends on rows already recorded, so its words must not reach anyone who may not read them. */
  constructor(message: string, readonly existing = false) { super(message); }
}
/** The code a refusal by the core carries when it is made of the submitted rows alone, so its words may go back to the sender (the database's own refusals, ZF460 to ZF462, depend on stored rows). */
export const BREAKDOWN_REFUSED = "ZF463";
/** The code of a core refusal that depends on the rows already recorded: the sender is told only that the rows cannot be added. */
export const BREAKDOWN_REFUSED_EXISTING = "ZF464";

/** A recording as takeValue asks for it: the answer, or the database's refusal (its words stay in the server log). */
export type Recording = (workspaceId: string, metric: Metric, period: string, value: number, row: { submitter_id: string | null; source: string; access_key_id: number | null; /** Who entered it, when it is a Filled-in Value for the submitter (spec 0046). */ entered_by?: string | null; /** A person's own submission: the same number sent again writes nothing, so the first one keeps its Undo. */ sameIsNothing?: boolean }, imported: boolean, rows: BreakdownInput[]) => Promise<{ data: Recorded | null; error: { message: string; code?: string } | null }>;

/** How often the core reads the period again when it changed between reading and writing, and for how long: with many
 * writers at the same moment each round lets one through, so a dozen attempts, a little apart, serve a burst of them, and
 * a submission never holds a request for more than a few seconds. */
const ATTEMPTS = 12;
const BUDGET_MS = 5000;
const CONFLICT = "ZF409";
/** The code of a refusal because a Rating would hold something that is no Step (no database code: the core refuses before writing). */
export const NOT_A_STEP_CODE = "rating_not_a_step";
const PURPOSE = "breakdown_rows.label";

type Stored = { id: number; value?: unknown; value_sealed?: unknown; entered_by?: string | null; submitter_id?: string | null };

/** A value as stored, to give back to the database as what the core read: the sealed text, or the plain number as text. */
const asStored = (r: { value?: unknown; value_sealed?: unknown }): string => (typeof r.value_sealed === "string" ? r.value_sealed : String(r.value));

/** A number written for a row (also by a Workspace import, which writes many values at once): sealed for its place where the Workspace seals, as a plain number where it does not. */
export function written(cipher: WorkspaceCipher, table: "observations" | "breakdown_rows" | "raw_records", id: number, v: number): { value: number | null; value_sealed: string | null } {
  if (!cipher.sealing) return { value: v, value_sealed: null };
  const place = numberPlace(table, "value", { id }) as NonNullable<ReturnType<typeof numberPlace>>;
  return { value: null, value_sealed: cipher.seal(place, String(v)) };
}

/** A Breakdown row of the period's latest value, as read: its stored value for the database to check, its opened one to add to. */
type Existing = { id: number; label: string; label_index: string | null; value: number; stored: string; parent: number | null };
/** A row the recording writes: a new one, or one already there that grows. */
type Working = { id: number; fresh: boolean; label: string; index: string | null; value: number; stored: string | null; parent: number | null };

/** A fold for the database: the Raw Records it deletes (the named live values and the old summary's parts) and the new summary's parts, each sealed for the id reserved for it. `older` is the old summary, `folded` the values it takes in, oldest first. */
export async function sealedFold(cipher: WorkspaceCipher, deleteIds: number[], older: Summary | null, folded: readonly number[]) {
  const ids = await reserveIds("raw_records", SUMMARY_PARTS.length);
  const parts = partsOf(foldInto(older, folded)).map((p, i) => ({ id: ids[i], part: p.part, ...written(cipher, "raw_records", ids[i], p.value) }));
  return { delete_ids: deleteIds, parts };
}

/** The Metric's In-period Aggregation as stored (read here, not taken from the Metric the caller holds, which may be older); null when it cannot be read. */
export async function aggregationOf(metricId: number) {
  const { data } = await db().from("metrics").select("in_period_aggregation").eq("id", metricId).maybeSingle();
  return isInPeriodAggregation(data?.in_period_aggregation) ? data.in_period_aggregation : null;
}

/** Whether sending the period's number again would leave nothing to do: the value was not sent back (one waiting for Approval
 * is not sent back), its Workflow is not stuck at "submitted" (a new value tries it again), no hold of the Allowed range
 * ends with it, and it has no Breakdown rows a value without rows would take away. A read that fails says no: the value is written. */
async function standsAsSent(workspaceId: string, metricId: number, period: string, observationId: number): Promise<boolean> {
  const [state, rows] = await Promise.all([
    db().from("period_states").select("state, rejected, unapproved, held_for_range").eq("metric_id", metricId).eq("period_start", period).maybeSingle(),
    db().from("breakdown_rows").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("observation_id", observationId),
  ]);
  if (state.error || rows.error || rows.count) return false;
  const s = state.data;
  return !s || (s.state !== "submitted" && !s.held_for_range && !(s.rejected && !s.unapproved));
}

/** Records a value under its Metric's In-period Aggregation and as a live Raw Record of its period; the figure is made from the
 * period's live Raw Records by the Metric's In-period Aggregation (period-aggregation.ts), in the same transaction. For the demo's preview nothing is written (see submissions.ts). */
export const recordObservation: Recording = async (workspaceId, metric, period, value, row, imported, rows) => {
  const cipher = await workspaceCipher(workspaceId);
  const [[newId], rowIds, aggregation] = await Promise.all([reserveIds("observations", 1), rows.length ? reserveIds("breakdown_rows", rows.length) : Promise.resolve([] as number[]), aggregationOf(metric.id)]);
  if (!aggregation) return { data: null, error: { message: "The Metric's In-period Aggregation did not read." } };
  // A Rating (spec 0122): the Metric is read again here, by id, whatever the caller holds. The number must be a Step and carry no rows; the figure it
  // makes is checked again below, so no way of adding, averaging or keeping a number that is no Step can reach the period.
  const rating = await ratingRowOf(workspaceId, metric.id);
  const scale = rating ? scaleOf(rating.scale) : null;
  if (rating) {
    const refusal = await ratingValueRefusal(rating, workspaceId, value, rows.length > 0, false);
    if (refusal) return { data: null, error: { message: refusal.detail, code: NOT_A_STEP_CODE } };
  }
  // The Metric's Allowed range, read once (it fails closed: a range that cannot be read refuses the write). Without one nothing changes.
  const range = await rangeForWrite(workspaceId, metric.id);
  const started = Date.now();
  for (let attempt = 0; attempt < ATTEMPTS && Date.now() - started < BUDGET_MS; attempt++) {
    // The latest value, and how many the period has (a keep-both period may hold more than a page of them).
    const { data, count } = await db().from("observations").select("id, value, value_sealed, entered_by, submitter_id", { count: "exact" }).eq("workspace_id", workspaceId).eq("metric_id", metric.id).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
    const latest = ((data ?? []) as Stored[])[0] ?? null;
    const earlier = count ?? (latest ? 1 : 0);
    const before = latest ? (openRow(cipher, "observations", latest as Record<string, unknown>).value as number | null) : null;
    const rule = metric.submission_rule;
    // The submitter's own value replaces a Filled-in Value for them, whatever the rule (spec 0046); anyone else's value,
    // and a Filled-in Value, meet the rule as any value does.
    const replacesFilledIn = Boolean(latest?.entered_by) && !row.entered_by && latest!.submitter_id === row.submitter_id;
    // Only adding to the latest value, or telling that it is there, needs it opened: replacing it or keeping it beside
    // another does not, so a value that does not open never blocks its period.
    if (latest && before === null && (rule === "add" || rule === "reject" || replacesFilledIn)) return { data: null, error: { message: "The period's value did not open." } };
    if (latest && rule === "reject" && !replacesFilledIn) return { data: { observation_id: latest.id, outcome: "rejected_duplicate", before, after: before!, earlier }, error: null };
    const op = !latest || (rule === "keep_both" && !replacesFilledIn) ? "insert" : replacesFilledIn || rule === "overwrite" ? "overwrite" : "add";
    // The period's live Raw Records, oldest first (a Raw Record's id is taken after it is read, so a later write has a higher one).
    const { data: rawData } = await db().from("raw_records").select("id, observation_id, value, value_sealed, summary_part, feed_id").eq("workspace_id", workspaceId).eq("metric_id", metric.id).eq("period_start", period).eq("state", "live").order("id");
    const rawRows = ((rawData ?? []) as { id: number; summary_part: string | null; feed_id: string | null }[]).map((r) => ({ id: r.id, part: r.summary_part, feed: r.feed_id, value: openRow(cipher, "raw_records", r as Record<string, unknown>).value }));
    // A Feed's State set is a run of values kept as its summary (feed-state.ts), not the period's fold: it is read apart and joins the values in time order.
    const loose = rawRows.filter((r) => r.feed === null);
    const sets = setBlocksOf(rawRows);
    // What an earlier fold left of the period's older values (a summary that is not whole, or a value that does not open, is not trusted: the stored figure then stands in, as for any live Raw Records that do not make it).
    const summary = summaryOf(loose.filter((r) => r.part !== null));
    const valueRows = loose.filter((r) => r.part === null);
    const opens = summary !== undefined && sets !== undefined && rawRows.every((r) => typeof r.value === "number");
    const withSets = sets !== undefined && sets.length > 0;
    const plan = withSets
      ? planFigureBlocks(aggregation, { stored: before, blocks: opens ? orderBlocks(summary ?? null, valueRows.map((r) => ({ id: r.id, value: r.value as number })), sets) : null, value, replacesFilledIn })
      : planFigure(aggregation, { stored: before, live: opens ? valueRows.map((r) => r.value as number) : null, summary: opens ? summary : null, value, replacesFilledIn });
    const after = plan.after;
    // The second wall: the figure the period ends up with is a Step too, and a Rating's values are never added to one another.
    if (rating && (!scale || op === "add" || !takesValue(scale, Number(after)))) return { data: null, error: { message: "A Rating's figure is one of the Steps of its Scale.", code: NOT_A_STEP_CODE } };
    const [baselineId, rawId] = await reserveIds("raw_records", 2);
    const rawNumber = written(cipher, "raw_records", rawId, value);
    const baseNumber = plan.baseline === null ? null : written(cipher, "raw_records", baselineId, plan.baseline);
    // The write that crosses K folds the oldest values, with the old summary, into the new summary: same transaction, so no reader sees the period half folded.
    // A period with fewer than two values never folds (K is at least 2), so the settings are read only for a longer one.
    // A period that holds a Feed's set is not folded: the fold's summary stands before every value, and the set may be older than some of them.
    const keep = plan.supersede || valueRows.length < 2 || withSets ? Infinity : (await rawSettings(workspaceId, metric.id)).keepNewest;
    const over = valueRows.length + 1 - keep;
    // A fold that would not keep an Average exact (values of very different size) waits, but never past 2K live values: past that it is made anyway,
    // and the Average of that period is then approximate. The summary cannot be made to match the stored figure without giving up its exact total, so the
    // figure the summary makes may differ from the stored one by a rounding step: the NEXT write then takes the stand-in path in planFigure (the mean of the
    // stored figure and the new value, the old Raw Records superseded). Only an Average can do this; the other figures stay exact. A Feed's write is never refused.
    const hardCap = valueRows.length + 1 > 2 * keep;
    const fold = over > 0 && opens && (hardCap || foldKeepsFigure(aggregation, summary ?? null, valueRows.slice(0, over).map((r) => r.value as number), [...valueRows.slice(over).map((r) => r.value as number), value]))
      ? await sealedFold(cipher, [...valueRows.slice(0, over).map((r) => Number(r.id)), ...loose.filter((r) => r.part !== null).map((r) => Number(r.id))], summary ?? null, valueRows.slice(0, over).map((r) => r.value as number))
      : null;
    const raw = {
      id: rawId, value: rawNumber.value, value_sealed: rawNumber.value_sealed, expect_live: rawRows.length, expect_max: rawRows.length ? Number(rawRows[rawRows.length - 1].id) : 0, supersede: plan.supersede,
      baseline: baseNumber && { id: baselineId, value: baseNumber.value, value_sealed: baseNumber.value_sealed },
      fold,
    };
    const outcome = !latest ? "recorded" : op === "insert" ? "kept_both" : op === "overwrite" ? "overwritten" : "added";
    // A value that equals the one it replaces changes nothing. A sealed value is a new ciphertext on every write, so the
    // database's history trigger (which compares the stored text) would count the rewrite as a change and Undo would
    // allow it; the stored text is kept when the opened value is the same, so sealed and plain agree (#2724).
    const sameValue = op !== "insert" && before !== null && before === after && typeof latest!.value_sealed === "string";
    const obs = sameValue ? { value: null, value_sealed: latest!.value_sealed as string } : written(cipher, "observations", op === "insert" ? newId : latest!.id, after);

    let existing: Existing[] = [];
    if (op === "add" && rows.length) {
      const { data: have } = await db().from("breakdown_rows").select("id, label, label_index, value, value_sealed, parent_id").eq("workspace_id", workspaceId).eq("observation_id", latest!.id).order("position").order("id");
      existing = ((have ?? []) as Record<string, unknown>[]).map((r) => {
        const opened = openRow(cipher, "breakdown_rows", r);
        return { id: Number(r.id), label: String(opened.label ?? ""), label_index: (r.label_index as string | null) ?? null, value: opened.value as number, stored: asStored(r), parent: (r.parent_id as number | null) ?? null };
      });
      // A row whose value does not open cannot be added to; the period is left as it is.
      if (existing.some((r) => typeof r.value !== "number")) return { data: null, error: { message: "A row's value did not open." } };
    }
    let planned: Record<string, unknown>[];
    try {
      planned = planRows(cipher, op === "add", existing, rows, rowIds);
    } catch (e) {
      if (e instanceof BreakdownRefused) return { data: null, error: { message: e.message, code: e.existing ? BREAKDOWN_REFUSED_EXISTING : BREAKDOWN_REFUSED } };
      throw e;
    }
    const check = await checkAgainstRange(workspaceId, { metricId: metric.id, period }, range, Number(after), row.submitter_id);
    // The same person's same number again, where it would only replace itself: nothing is written, so the Undo of the first
    // stands. The caller still does what an answer does (an open Prompt is closed, a new note is kept). Not under Average,
    // where one more value of the same size still counts.
    if (row.sameIsNothing && op === "overwrite" && !replacesFilledIn && !imported && !rows.length && aggregation !== "average" && before === value && Number(after) === value && latest!.submitter_id === row.submitter_id && !latest!.entered_by && !check.hold && (await standsAsSent(workspaceId, metric.id, period, latest!.id)))
      return { data: { observation_id: latest!.id, outcome: "overwritten", before, after, earlier, unchanged: true }, error: null };
    const { data: id, error } = await db().rpc("record_value_checked", {
      p_metric: metric.id, p_period: period, p_op: op, p_new_id: newId, p_value: obs.value, p_value_sealed: obs.value_sealed, p_submitter: row.submitter_id, p_source: row.source,
      p_access_key: row.access_key_id, p_imported: imported, p_expect_id: latest?.id ?? null, p_expect_count: earlier, p_expect_value: latest ? asStored(latest) : null,
      p_expect_rows: op === "add" && rows.length ? existing.length : null, p_rows: planned, p_entered_by: row.entered_by ?? null,
      // A value outside the range holds its period in the same transaction; one that fits releases a hold of the range.
      p_hold: check.hold, p_fits: check.fits,
      // The value as a Raw Record of its period, with what the core read of the period's Raw Records (a change in between is a conflict).
      p_raw: raw,
    });
    if (error?.code === CONFLICT) {
      await new Promise((r) => setTimeout(r, 5 + Math.random() * 15 * (attempt + 1)));
      continue;
    }
    if (error) return { data: null, error: { message: error.message, code: error.code } };
    return { data: { observation_id: Number(id), outcome, before, after, earlier, ...(check.hold ? { heldOutsideRange: true } : {}), ...(check.fits ? { fitsRange: true } : {}), ...(replacesFilledIn ? { replacedFilledIn: latest!.entered_by ?? null } : {}) }, error: null };
  }
  return { data: null, error: { message: "The period kept changing." } };
};

/** What to do with a submission's Breakdown rows: under "add", a row is added to the existing one with the same label
 * (by blind index, or by the plain label of a row written before sealing) and rows with the same label in one
 * submission merge; otherwise every row is a new one. A row may name the row of the submission it is a part of (its
 * parent, by name: see readParents); a new row is written under its parent's id, parents before their parts, and a row
 * that is added to keeps the place it has (naming another parent for it is refused, in words). The database writes the
 * list as it is, and holds the same rules itself. */
export function planRows(cipher: WorkspaceCipher, adding: boolean, existing: Existing[], rows: BreakdownInput[], ids: number[]): Record<string, unknown>[] {
  const parents = readParents(rows);
  if (!parents.ok) throw new BreakdownRefused(parents.problem);
  const working: Working[] = existing.map((r) => ({ id: r.id, fresh: false, label: r.label, index: r.label_index, value: r.value, stored: r.stored, parent: r.parent }));
  const have = new Map(existing.map((r) => [r.id, r]));
  // The row each of the submission's rows ended up as: the one it was added to, or its own new one.
  const placed: number[] = [];
  rows.forEach((r, i) => {
    const indexes = cipher.blindIndexes(PURPOSE, r.label);
    const legacy = normaliseForIndex(r.label);
    const hit = adding ? working.find((w) => {
      const e = have.get(w.id);
      if (e) return (e.label_index !== null && indexes.includes(e.label_index)) || (e.label_index === null && !isSealed(e.label) && normaliseForIndex(e.label) === legacy);
      return w.index !== null ? indexes.includes(w.index) : normaliseForIndex(w.label) === legacy;
    }) : undefined;
    if (hit) { hit.value = addUp(hit.value, r.value); placed.push(hit.id); return; }
    working.push({ id: ids[i], fresh: true, label: r.label, index: cipher.blindIndex(PURPOSE, r.label), value: r.value, stored: null, parent: null });
    placed.push(ids[i]);
  });
  const byId = new Map(working.map((w) => [w.id, w]));
  rows.forEach((r, i) => {
    const above = parents.parents[i];
    const w = byId.get(placed[i])!;
    const wanted = above === null ? null : placed[above];
    // A row that is there already stays where it is: a second value for it cannot move it, and one that names no parent for a row that has one would be counted at the top.
    if (!w.fresh && w.parent !== wanted) throw new BreakdownRefused(`“${r.label}” is already in this breakdown and sits somewhere else, so a value cannot be added to it under another parent.`, true);
    if (wanted !== null) w.parent = wanted;
  });
  const levels = levelsOf(working, byId);
  const fresh = working.filter((w) => w.fresh).sort((a, b) => (levels.get(a.id) ?? 1) - (levels.get(b.id) ?? 1) || working.indexOf(a) - working.indexOf(b));
  const touched = working.filter((w) => !w.fresh && w.value !== have.get(w.id)?.value);
  const sealedLabel = (w: Working) => (cipher.sealing ? cipher.seal({ table: "breakdown_rows", column: "label", row: w.id }, w.label) : w.label);
  const number = (w: Working) => written(cipher, "breakdown_rows", w.id, w.value);
  return [
    ...touched.map((w) => ({ op: "update", id: w.id, ...number(w), expect: w.stored })),
    ...fresh.map((w) => ({ op: "insert", id: w.id, label: sealedLabel(w), index: w.index, ...number(w), ...(w.parent === null ? {} : { parent: w.parent }) })),
  ];
}

/** The level of every row (1 for one at the top) once the new rows are in, or a refusal in words when the Breakdown with its parents would be past the limits; a Breakdown without parents is flat and unchecked, as ever. */
function levelsOf(working: Working[], byId: Map<number, Working>): Map<number, number> {
  const levels = new Map<number, number>();
  if (!working.some((w) => w.parent !== null)) return levels;
  if (working.length > BREAKDOWN_PARENTS.rows) throw new BreakdownRefused(`A breakdown with parents has at most ${BREAKDOWN_PARENTS.rows} rows; with this one it would have ${working.length}.`, true);
  for (const w of working) {
    let level = 1;
    for (let at = w.parent; at !== null; at = byId.get(at)!.parent) level++;
    if (level > BREAKDOWN_PARENTS.depth) throw new BreakdownRefused(`“${w.label}” would be ${level} levels down; a breakdown has at most ${BREAKDOWN_PARENTS.depth} levels.`, true);
    levels.set(w.id, level);
  }
  return levels;
}
