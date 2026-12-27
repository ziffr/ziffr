// Writing a replaced value (GLOSSARY: Correction, Self-check): the one write of the two paths that change a recorded
// value without taking it in again, an accepted Correction and a value its submitter corrects in a Self-check. What
// intake asks (Lock, In-period Aggregation, the sender's Token) does not apply here. A write counts only when the database
// confirms that it wrote exactly one value, and only while that value is still as it was read, so a change made in
// between is never overwritten; otherwise it throws Ziffr's words and the database's stay in the server log.
// Security: callers decide who may do this; the Workspace, Metric and period they pass bound every read and write.
import { kitLockRefusal } from "./kit-lock.js";
import { ARCHIVED_CODE, ARCHIVED_REFUSAL } from "./archived-metrics";
import { CALCULATED_CODE, CALCULATED_REFUSAL } from "./calculated-words";
import { CONDENSED_CODE, condensedWords } from "./condensed-values";
import { db } from "./db";
import { openRows, reserveIds, sealRow } from "./sealed-columns";
import { written } from "./record-value";
import { assertStepFor } from "./rating-values";
import { RAW_ALLOWANCE_CODE, RAW_ALLOWANCE_WORDS, tellOwnersAllowanceReached } from "./raw-allowance";
import { workspaceCipher } from "./workspace-keys";

/** What a person is told when a replaced value could not be written, or not confirmed as written. */
export const NOT_SAVED = "The Correction could not be saved. Try again in a moment.";
/** What a person is told when the value to replace is no longer as it was read, or no longer there. */
export const VALUE_CHANGED = "This value changed meanwhile. Nothing was corrected.";

/** The Metric and period a replaced value belongs to. */
export type ValuePlace = { workspaceId: string; metricId: number; period: string };

/** A recorded value as read before it is replaced. */
export type ValueAsRead = {
  id: number;
  /** The number it holds, or null when only its original opened. */
  value: number | null;
  /** The first number recorded, which stays the original whatever replaces it. */
  original: number;
  submitterId: string | null;
  /** The number as stored (sealed, or its exact digits), which the write requires it still to be. */
  stored: { sealed: string } | { plain: string };
};

/** The value to replace, as it is now; null when this period of the Metric holds no such value. Throws when it cannot
 * be read. */
export async function readForReplacing({ workspaceId, metricId, period }: ValuePlace, observationId: number): Promise<ValueAsRead | null> {
  // `plain` is the number's own digits: as a JSON number it may lose some, and would then never match again.
  const { data, error } = await db().from("observations").select("id, value, value_sealed, original_value, original_value_sealed, submitter_id, plain:value::text")
    .eq("id", observationId).eq("workspace_id", workspaceId).eq("metric_id", metricId).eq("period_start", period).maybeSingle();
  if (error) {
    console.error("A value to replace could not be read:", error.message);
    throw new Error(NOT_SAVED);
  }
  if (!data) return null;
  const { plain, ...row } = data as unknown as Record<string, unknown>;
  const [open] = await openRows("observations", workspaceId, [row], "complete");
  const original = open!.original_value ?? open!.value;
  if (typeof original !== "number") throw new Error("This value could not be read.");
  return {
    id: Number(row.id), value: typeof open!.value === "number" ? open!.value : null, original, submitterId: row.submitter_id as string | null,
    stored: row.value_sealed ? { sealed: String(row.value_sealed) } : { plain: String(plain) },
  };
}

/** The database's refusal to write a value, in Ziffr's words, as the error to throw. */
export async function writeRefusal({ workspaceId, metricId, period }: ValuePlace, error: { code?: string; message?: string }): Promise<Error> {
  const kit = kitLockRefusal(error);
  if (kit) return kit;
  if (error.code === ARCHIVED_CODE) return new Error(ARCHIVED_REFUSAL);
  if (error.code === CALCULATED_CODE) return new Error(CALCULATED_REFUSAL);
  if (error.code === CONDENSED_CODE) return new Error(await condensedWords(workspaceId, metricId, period));
  // A Correction into an empty period is a growing write: the allowance may refuse it, and the Owners are told once.
  if (error.code === RAW_ALLOWANCE_CODE) {
    await tellOwnersAllowanceReached(workspaceId);
    return new Error(RAW_ALLOWANCE_WORDS);
  }
  console.error("A replaced value was not written:", error.message ?? error.code);
  return new Error(NOT_SAVED);
}

/** The Raw Record a Correction writes: the period's figure after it, as the period's one live Raw Record (the database voids the live ones first, under the period's lock). */
async function correctionRecord(workspaceId: string, value: number) {
  const [id] = await reserveIds("raw_records", 1);
  const sealed = written(await workspaceCipher(workspaceId), "raw_records", id, value);
  return { id, value: sealed.value, value_sealed: sealed.value_sealed };
}

/** The period's figure once `id` holds `value`: the latest value of the period (where every value is kept, the corrected
 * one may be an earlier one, which changes no figure), and which value that was. Where the figure is another value's,
 * `expect` names how that value was stored, so the write refuses when it was corrected meanwhile (it keeps its id). */
async function figureAfter({ workspaceId, metricId, period }: ValuePlace, id: number, value: number): Promise<{ figure: number; expect: Record<string, number | string> }> {
  const { data, error } = await db().from("observations").select("id, value, value_sealed, plain:value::text")
    .eq("workspace_id", workspaceId).eq("metric_id", metricId).eq("period_start", period)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    console.error("The period's latest value could not be read:", error.message);
    throw new Error(NOT_SAVED);
  }
  if (!data) throw new Error(VALUE_CHANGED);
  if (Number(data.id) === id) return { figure: value, expect: { expect_latest: id } };
  const { plain, ...row } = data as unknown as Record<string, unknown>;
  const [open] = await openRows("observations", workspaceId, [row], "complete");
  if (typeof open!.value !== "number") throw new Error("This value could not be read.");
  return {
    figure: open!.value,
    expect: { expect_latest: Number(row.id), ...(row.value_sealed ? { expect_latest_sealed: String(row.value_sealed) } : { expect_latest_plain: String(plain) }) },
  };
}

/** Writes a new number over the value as it was read; the first one stays the original. Throws, with nothing written,
 * when it changed or went meanwhile or the database refuses. `bySubmitter` says that the new number is the submitter's
 * own, so the value no longer counts as entered by someone else (GLOSSARY: Filled-in Value). The period's live Raw Records
 * are voided and the period's figure after the change (not the corrected number, where a newer value stands) is written as
 * one live Raw Record in the same transaction (spec 0110, ticket 3), so the figure stays what its live Raw Records make. */
export async function replaceValue(place: ValuePlace, was: ValueAsRead, value: number, bySubmitter: boolean): Promise<void> {
  // A Rating takes a Step through a Correction as through any way in (spec 0122).
  await assertStepFor(place.workspaceId, place.metricId, value);
  // The new number and the original are sealed for this value's row (the row keeps its id).
  const patch = await sealRow("observations", place.workspaceId, { id: was.id, value, original_value: was.original });
  const { figure, expect } = await figureAfter(place, was.id, value);
  const raw = { ...await correctionRecord(place.workspaceId, figure), ...expect };
  const { data, error } = await db().rpc("correct_value_checked", {
    p_workspace: place.workspaceId, p_metric: place.metricId, p_period: place.period, p_mode: "replace", p_id: was.id,
    p_value: patch.value ?? null, p_value_sealed: patch.value_sealed ?? null, p_original: patch.original_value ?? null, p_original_sealed: patch.original_value_sealed ?? null,
    p_expect_sealed: "sealed" in was.stored ? was.stored.sealed : null, p_expect_plain: "plain" in was.stored ? was.stored.plain : null,
    p_clear_entered_by: bySubmitter, p_submitter: null, p_raw: raw,
  });
  if (error) throw await writeRefusal(place, error);
  if (Number(data) !== 1) {
    // A calculated Metric's value is never "changed meanwhile": it is refused whatever its stored number is, and the
    // trigger only speaks for rows that matched, so the calculated words come before the stale-value ones.
    const { data: m } = await db().from("metrics").select("uses_offered_inputs").eq("id", place.metricId).eq("workspace_id", place.workspaceId).maybeSingle();
    if (m?.uses_offered_inputs === true) throw new Error(CALCULATED_REFUSAL);
    throw new Error(VALUE_CHANGED);
  }
}

/** Records a Correction's number as a value of its own and returns its id. With `onlyIfNone` the period must still
 * hold no value; without it the number is kept beside the others, as a Metric that keeps all values does. Either way the
 * corrected figure is the period's one live Raw Record (the others are voided), in the same transaction. */
export async function addCorrectedValue(place: ValuePlace, value: number, submitterId: string, onlyIfNone: boolean): Promise<number> {
  await assertStepFor(place.workspaceId, place.metricId, value);
  // The new value's id is taken first: its number is sealed for that row.
  const [id] = await reserveIds("observations", 1);
  const row = await sealRow("observations", place.workspaceId, { id, value });
  const raw = await correctionRecord(place.workspaceId, value);
  const { error } = onlyIfNone
    // The one write that looks and records under the period's lock, so a value arriving at the same moment refuses this one.
    // It also clears a sent-back period's mark, as intake does; accepting the Correction clears it anyway.
    ? await db().rpc("record_value_checked", {
      p_metric: place.metricId, p_period: place.period, p_op: "insert", p_new_id: id, p_value: row.value ?? null, p_value_sealed: row.value_sealed ?? null,
      p_submitter: submitterId, p_source: "web_form", p_access_key: null, p_imported: false, p_expect_id: null, p_expect_count: 0, p_expect_value: null, p_expect_rows: null, p_rows: [],
      p_raw: { ...raw, expect_live: 0, expect_max: 0, supersede: false, baseline: null },
    })
    : await db().rpc("correct_value_checked", {
      p_workspace: place.workspaceId, p_metric: place.metricId, p_period: place.period, p_mode: "beside", p_id: id, p_value: row.value ?? null, p_value_sealed: row.value_sealed ?? null,
      p_original: null, p_original_sealed: null, p_expect_sealed: null, p_expect_plain: null, p_clear_entered_by: false, p_submitter: submitterId, p_raw: raw,
    });
  // record_value's "changed meanwhile": the period was to have no value, and one arrived.
  if (error?.code === "ZF409") throw new Error(VALUE_CHANGED);
  if (error) throw await writeRefusal(place, error);
  return id!;
}
