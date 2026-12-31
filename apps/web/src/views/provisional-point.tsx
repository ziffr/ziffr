// A Provisional value (GLOSSARY: Provisional value; spec 0149) as a point of a chart: hollow, on a dashed line from the
// last final value, never part of the values the chart works with. Its words are in the tooltip and beside the chart.
import { provisionalMark, type ShownProvisional } from "@ziffr/core/provisional-words";

/** A chart row that may carry the provisional point. */
export type ProvisionalRow = { period: string; value?: number; prov?: number };

/** Adds the provisional point after the final values and returns whether it is drawn. With `joined` the last final
 * value starts the dashed line. Not drawn where a row already holds a value of that period or a later one. */
export function addProvisionalRow<R extends ProvisionalRow>(rows: R[], p: ShownProvisional | undefined, joined = true): boolean {
  if (!p || !rows.length) return false;
  const last = [...rows].reverse().find((r) => r.value !== undefined);
  if (!last || last.period >= p.period) return false;
  if (joined) last.prov = last.value;
  const same = rows.find((r) => r.period === p.period);
  if (same) same.prov = p.value;
  else {
    rows.push({ period: p.period, prov: p.value } as R);
    rows.sort((a, b) => a.period.localeCompare(b.period));
  }
  return true;
}

/** The provisional point of a chart drawn from a Metric's own periods: its number and words, ready for the tooltip and
 * the accessible name; empty when no point is drawn. */
export function addProvisionalPoint<R extends ProvisionalRow>(rows: R[], p: ShownProvisional | undefined, joined: boolean, words: (value: number) => string): { value?: number; words: string } {
  return p && addProvisionalRow(rows, p, joined) ? { value: p.value, words: `${words(p.value)}, ${provisionalMark(p.asOf)}` } : { words: "" };
}

/** The dot of the provisional line: hollow, and only on the provisional point itself. */
export function provisionalDot(stroke: string, s = 1) {
  return function ProvisionalDot(p: { cx?: number; cy?: number; index?: number; payload?: ProvisionalRow }) {
    return p.cx === undefined || p.cy === undefined || p.payload?.value !== undefined || p.payload?.prov === undefined
      ? <g key={p.index} />
      : <circle key={p.index} data-provisional cx={p.cx} cy={p.cy} r={4 * s} fill="var(--card)" stroke={stroke} strokeWidth={1.5 * s} />;
  };
}
