// Late values on a Metric that adds up, averages, takes the lowest or highest, or keeps all values (GLOSSARY: Correction, Lock, In-period Aggregation, Breakdown;
// spec 0077, ticket #1524). Such a value is a part, not a new figure: accepting its Correction adds it to the total as
// it is at that moment, or keeps it beside the other values. The proposal says which, and holds the Breakdown rows sent
// with it until then. Security: what accepting does holds the period's total, so it is worked out for the Metric Owner
// alone and is never written down or sent.
import { addUp } from "./adding-up";
import { db } from "./db";
import type { BreakdownInput } from "./record-value";
import { openRows, type ValueRead } from "./sealed-columns";
import { FIGURE_WORDS } from "./metric-choices";
import type { Action, PeriodChoice } from "./types";

/** How accepting a late value applies it; a Correction without one replaces the value. */
export type LateApply = "add" | "keep_both" | "one_more";

/** How a late value under this choice is applied, or null when it proposes a new figure. Under Average, Min and Max it
 * is one more value of the period, never the figure itself. */
export function lateApplyOf(choice: PeriodChoice): LateApply | null {
  return choice === "add" || choice === "keep_both" ? choice : FIGURE_WORDS[choice] ? "one_more" : null;
}

/** What the Metric Owner is told when the In-period Aggregation changed after the late value was proposed. */
export function lateRuleChanged(apply: LateApply): string {
  const did = { add: "adds up all values", keep_both: "keeps all values", one_more: "makes its value from all values" }[apply];
  return `This Metric no longer ${did}, so this late value cannot be accepted. Decline it; a new figure can be proposed in the Thread.`;
}

/** What the Metric Owner is told about a late value proposed before such values were added, on a Metric that adds up. */
export const LATE_BEFORE_ADDING = "This late value was sent before late values were added to the total, so accepting it would replace the whole total. Decline it and propose a new figure in the Thread.";

/** The same for Average, Min and Max, where such a proposal would replace the figure. */
export const LATE_BEFORE_COUNTING = "This late value was sent as a new figure, so accepting it would replace the value made from all values. Decline it and propose a new figure in the Thread.";

/** What the owner is told about such an earlier late value under this choice. */
export const lateBeforeWords = (choice: PeriodChoice): string => (choice === "add" ? LATE_BEFORE_ADDING : LATE_BEFORE_COUNTING);

/** Whether a Thread's first message is such an earlier late value: its Action asks about a late value and names the value
 * that was there, its asker sent the proposal, and the proposal does not say how to apply it. Only the first message of
 * the Thread may be asked about: a figure proposed there afterwards, also by the same person, is a new figure. */
export function lateBeforeAdding(choice: PeriodChoice, action: Pick<Action, "kind" | "purpose" | "asker_id" | "observation_id">, first: { author_id: string; correction_apply?: string | null }): boolean {
  return (choice === "add" || Boolean(FIGURE_WORDS[choice])) && action.kind === "question" && action.purpose === "approval" && action.observation_id !== null && first.author_id === action.asker_id && !first.correction_apply;
}

/** Whether a figure proposed without saying how to apply it, in the Thread of a late value that named no value, is one
 * more value of the period (Average, Min and Max), so that accepting it never replaces the figure. */
export function lateFollowUp(choice: PeriodChoice, action: Pick<Action, "kind" | "purpose" | "observation_id">): boolean {
  return Boolean(FIGURE_WORDS[choice]) && action.kind === "question" && action.purpose === "approval" && action.observation_id === null;
}

/** The Breakdown rows sent with a late value, as the proposal keeps them (sealed with the Workspace Key); null for none. */
export function keptRows(rows: BreakdownInput[] | undefined): string | null {
  return rows?.length ? JSON.stringify(rows.map((r) => ({ label: r.label, value: r.value, ...(r.parent ? { parent: r.parent } : {}) }))) : null;
}

/** The rows a proposal kept, checked again as they are read; null when they cannot be read, so nothing is half added. */
export function readKeptRows(stored: unknown): BreakdownInput[] | null {
  if (stored === null || stored === undefined) return [];
  if (typeof stored !== "string") return null;
  let rows: unknown;
  try {
    rows = JSON.parse(stored);
  } catch {
    return null;
  }
  const isRow = (r: unknown) => {
    const row = r as Partial<BreakdownInput> | null;
    return typeof row?.label === "string" && Number.isFinite(row.value) && (row.parent === undefined || typeof row.parent === "string");
  };
  return Array.isArray(rows) && rows.every(isRow) ? (rows as BreakdownInput[]) : null;
}

/** The period's latest value as it is now. */
export type LatestValue = { id: number; value: number | null; entered_by: string | null; submitter_id: string | null };

/** The latest value of one Metric's period, opened, or null when it has none. Callers check who may be told it. */
export async function latestOfPeriod(ws: string, metricId: number, period: string, read: ValueRead): Promise<LatestValue | null> {
  const { data, error } = await db().from("observations").select("id, value, value_sealed, entered_by, submitter_id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  if (error) throw new Error("The value could not be read. Try again in a moment.");
  const [row] = await openRows("observations", ws, (data ?? []) as Record<string, unknown>[], read);
  if (!row) return null;
  return { id: Number(row.id), value: typeof row.value === "number" ? row.value : null, entered_by: (row.entered_by as string | null) ?? null, submitter_id: (row.submitter_id as string | null) ?? null };
}

/** What accepting a late addition makes of the period's value, as record-value.ts will: added to what is there, or in
 * place of it where there is none or it was filled in for the sender (spec 0046). Null when the value there does not open. */
export function afterAdding(latest: LatestValue | null, late: number, authorId: string): { before: number | null; after: number } | null {
  if (!latest) return { before: null, after: late };
  if (latest.value === null) return null;
  const replaces = Boolean(latest.entered_by) && latest.submitter_id === authorId;
  return { before: latest.value, after: replaces ? late : addUp(latest.value, late) };
}
