// A Takeaway says when an approved value outside a Metric's Allowed range is part of the numbers (GLOSSARY: Allowed range, Takeaway;
// spec 0107, ticket #2615). Nothing is altered or cut: such a value is official and counts like any other, so the note only tells a
// reader why a result may look extreme. A Metric with no range, or none of whose values lie outside it, adds nothing. Pure.
import { formatValue } from "../format";
import { hasRange, judgeAgainstRange, rangeOf, rangeWords } from "../allowed-range";
import type { Metric, Point } from "../types";
import { sayIn, type Takeaway, type TakeawayContext } from "./takeaway";

/** The note lines for each Metric whose recorded values lie outside its Allowed range, in the order given. `latest` is a Metric's own
 * values, one per period. Only the Metric's own name and values are quoted, and only for Metrics the caller already holds for the person. */
export function outsideRangeNotes(metrics: readonly Metric[], pointsOf: (m: Metric) => readonly Point[], ctx: TakeawayContext): string[] {
  const seen = new Set<number>();
  const lines: string[] = [];
  for (const m of metrics) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    const range = rangeOf(m);
    if (!hasRange(range)) continue;
    const outside = pointsOf(m).filter((p) => judgeAgainstRange(range, p.value).verdict !== "inside");
    if (outside.length === 0) continue;
    const latest = outside[outside.length - 1];
    const slots = { name: m.name, value: { value: latest.value, unit: m }, from: latest.period, span: m.period, range: rangeWords(range, (n) => formatValue(m, n, ctx.style)) };
    lines.push(outside.length === 1 ? sayIn("outside-allowed-one", slots, ctx) : sayIn("outside-allowed-many", { ...slots, n: outside.length }, ctx));
  }
  return lines;
}

/** The Takeaway with those lines added to its notes; the very same Takeaway when there are none, and a refusal (which has no numbers) as it is. */
export function withOutsideRangeNotes(t: Takeaway, lines: string[]): Takeaway {
  return lines.length === 0 || t.kind !== "answer" ? t : { ...t, notes: [...t.notes, ...lines] };
}
