// Control chart figures (GLOSSARY: Analysis, Takeaway, Change point; spec 0117, chart 1): what the chart draws for one Metric's values,
// worked out in the core so the widget and the Takeaway card only draw. Pure.
//
// No maths of its own: the usual range is the `usualRange` Method's (10th to 90th percentile of the Metric's own history, from the
// values since a level shift where the Method sets one aside), the shaded stretch is the `changePoint` Method's (from its date to the
// latest period, only where it finds one). A value is marked when it lies outside the usual range (with a stretch, only the values inside it), and nothing else is marked: no
// classic run rules. With fewer than 8 values (the `usualRange` minimum) or any other refusal of the Method, nothing is drawn and
// the answer says why, in the Methods' own words.
import { readSeries } from "../basis";
import { checkSuitability, levelShift } from "../suitability";
import type { Span } from "../periods";
import { verdictLines, type TakeawayContext } from "../takeaways/takeaway";
import type { Point } from "../types";
import { checkedChangePoint } from "./change-point";
import { standing, usualRange, type UsualRange } from "./quantiles";

/** The most points the line keeps; earlier values are counted in `earlier`, not drawn (spec 0117: a full-width card at 390). */
export const CONTROL_MAX_POINTS = 24;

/** What the chart needs, in plain words, for the widget's setup and the chart's own note (spec 0117: never only in documentation). */
export const CONTROL_RESTRICTIONS: readonly string[] = [
  "One Metric.",
  "At least 8 periods of values.",
  "Values that are not all the same.",
  "Few periods without a value.",
];

/** One drawn value: its period, the value, and where it lies against the usual range (`null` within it, so unmarked). */
export type ControlPoint = { period: string; value: number; outside: "below" | "above" | null };

/** The figures of a control chart, or why there is nothing to draw; `restrictions` always comes with it so the chart can list them. */
export type ControlFigures =
  | {
      ok: true;
      span: Span;
      /** The latest `CONTROL_MAX_POINTS` values, oldest first. */
      points: ControlPoint[];
      /** How many earlier values are not drawn (the range still uses them). */
      earlier: number;
      /** The usual range the values are judged against, and the median. */
      range: Pick<UsualRange, "low" | "high" | "median" | "n">;
      /** The stretch the change point Method finds, from its first period to the latest, or `null` where it finds none. */
      stretch: { from: string; to: string } | null;
      /** Where a stretch exists: the first period that is judged against the usual range; earlier values are drawn but not marked. */
      unmarkedBefore: string | null;
      /** Lines from the suitability checks to show above the chart (a gap or a level shift set aside). */
      cautions: string[];
      restrictions: readonly string[];
    }
  | { ok: false; why: string[]; restrictions: readonly string[] };

/** The figures of a control chart for one Metric's values: the usual range, each value's place against it and the change-point stretch. */
export function controlFigures(name: string, points: Point[], span: Span, ctx: TakeawayContext): ControlFigures {
  const rows = readSeries(points);
  const verdict = checkSuitability("usualRange", { series: [{ name, points: rows }], span, canSwitchTo: ["data-after"] });
  const lines = verdictLines(verdict, ctx, 0);
  if (lines.refusals.length > 0) return { ok: false, why: lines.refusals, restrictions: CONTROL_RESTRICTIONS };
  const shifted = verdict.switches.length > 0 ? levelShift(rows, span) : null;
  const history = shifted ? rows.filter((p) => p.period >= shifted.period) : rows;
  const range = usualRange(history, span);
  if (!range) return { ok: false, why: lines.refusals, restrictions: CONTROL_RESTRICTIONS };
  const change = checkedChangePoint(name, rows, span);
  // A change point read past a refusal of its own checks is not trusted, as everywhere else.
  const stretch = change.result.ok && change.result.found && change.verdict.refusals.length === 0 ? { from: change.result.period, to: rows[rows.length - 1].period } : null;
  // With a stretch the usual range is worked out from the months since the change, so only values inside the stretch are judged
  // against it; older values are drawn, not marked (spec 0117 decision 5).
  const marked: ControlPoint[] = rows.map((p) => {
    if (stretch && p.period < stretch.from) return { period: p.period, value: p.value, outside: null };
    const where = standing(range, p.value);
    return { period: p.period, value: p.value, outside: where === "within" ? null : where };
  });
  return {
    ok: true,
    span,
    points: marked.slice(-CONTROL_MAX_POINTS),
    earlier: Math.max(0, marked.length - CONTROL_MAX_POINTS),
    range: { low: range.low, high: range.high, median: range.median, n: range.n },
    stretch,
    unmarkedBefore: stretch ? stretch.from : null,
    cautions: [...lines.cautions, ...lines.notes],
    restrictions: CONTROL_RESTRICTIONS,
  };
}
