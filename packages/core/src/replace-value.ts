// Writing a replaced value (GLOSSARY: Correction, Self-check): the one write of the two paths that change a recorded
// value without taking it in again, an accepted Correction and a value its submitter corrects in a Self-check. What
// intake asks (Lock, Submission Rule, the sender's Token) does not apply here. A write counts only when the database
// confirms that it wrote exactly one value, and only while that value is still as it was read, so a change made in
// between is never overwritten; otherwise it throws Ziffr's words and the database's stay in the server log.
// Security: callers decide who may do this; the Workspace, Metric and period they pass bound every read and write.
import { ARCHIVED_CODE, ARCHIVED_REFUSAL } from "./archived-metrics";
import { CALCULATED_CODE, CALCULATED_REFUSAL } from "./calculated-words";
import { CONDENSED_CODE, condensedWords } from "./condensed-values";
import { db } from "./db";
import { openRows, reserveIds, sealRow } from "./sealed-columns";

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
  const [open] = await openRows("observations", workspaceId, [row]);
  const original = open!.original_value ?? open!.value;
  if (typeof original !== "number") throw new Error("This value could not be read.");
  return {
    id: Number(row.id), value: typeof open!.value === "number" ? open!.value : null, original, submitterId: row.submitter_id as string | null,
    stored: row.value_sealed ? { sealed: String(row.value_sealed) } : { plain: String(plain) },
  };
}

/** The database's refusal to write a value, in Ziffr's words, as the error to throw. */
export async function writeRefusal({ workspaceId, metricId, period }: ValuePlace, error: { code?: string; message?: string }): Promise<Error> {
  if (error.code === ARCHIVED_CODE) return new Error(ARCHIVED_REFUSAL);
  if (error.code === CALCULATED_CODE) return new Error(CALCULATED_REFUSAL);
  if (error.code === CONDENSED_CODE) return new Error(await condensedWords(workspaceId, metricId, period));
  console.error("A replaced value was not written:", error.message ?? error.code);
  return new Error(NOT_SAVED);
}

/** Writes a new number over the value as it was read; the first one stays the original. Throws, with nothing written,
 * when it changed or went meanwhile or the database refuses. `bySubmitter` says that the new number is the submitter's
 * own, so the value no longer counts as entered by someone else (GLOSSARY: Filled-in Value). */
export async function replaceValue(place: ValuePlace, was: ValueAsRead, value: number, bySubmitter: boolean): Promise<void> {
  // The new number and the original are sealed for this value's row (the row keeps its id).
  const patch = await sealRow("observations", place.workspaceId, { id: was.id, value, original_value: was.original });
  delete patch.id;
  if (bySubmitter) patch.entered_by = null;
  const target = db().from("observations").update(patch).eq("id", was.id).eq("workspace_id", place.workspaceId).eq("metric_id", place.metricId)
    .eq("period_start", place.period);
  const asRead = "sealed" in was.stored ? target.eq("value_sealed", was.stored.sealed) : target.eq("value", was.stored.plain);
  const { data, error } = await asRead.select("id");
  if (error) throw await writeRefusal(place, error);
  if (data?.length !== 1) {
    // A calculated Metric's value is never "changed meanwhile": it is refused whatever its stored number is, and the
    // trigger only speaks for rows that matched, so the calculated words come before the stale-value ones.
    const { data: m } = await db().from("metrics").select("uses_offered_inputs").eq("id", place.metricId).eq("workspace_id", place.workspaceId).maybeSingle();
    if (m?.uses_offered_inputs === true) throw new Error(CALCULATED_REFUSAL);
    throw new Error(VALUE_CHANGED);
  }
}

/** Records a Correction's number as a value of its own and returns its id. With `onlyIfNone` the period must still
 * hold no value; without it the number is kept beside the others, as a Metric that keeps all values does. */
export async function addCorrectedValue(place: ValuePlace, value: number, submitterId: string, onlyIfNone: boolean): Promise<number> {
  // The new value's id is taken first: its number is sealed for that row.
  const [id] = await reserveIds("observations", 1);
  const row = await sealRow("observations", place.workspaceId, { id, value });
  const { error } = onlyIfNone
    // The one write that looks and records under the period's lock, so a value arriving at the same moment refuses this one.
    ? await db().rpc("record_value", {
      p_metric: place.metricId, p_period: place.period, p_op: "insert", p_new_id: id, p_value: row.value ?? null, p_value_sealed: row.value_sealed ?? null,
      p_submitter: submitterId, p_source: "web_form", p_access_key: null, p_imported: false, p_expect_id: null, p_expect_count: 0, p_expect_value: null, p_expect_rows: null, p_rows: [],
    })
    : await db().from("observations").insert({ ...row, metric_id: place.metricId, period_start: place.period, submitter_id: submitterId, source: "web_form", workspace_id: place.workspaceId });
  // record_value's "changed meanwhile": the period was to have no value, and one arrived.
  if (error?.code === "ZF409") throw new Error(VALUE_CHANGED);
  if (error) throw await writeRefusal(place, error);
  return id!;
}
