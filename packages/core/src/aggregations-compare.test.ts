// Comparisons against the reference on the hand-made cases (spec 0022; GLOSSARY: Comparison, Aggregation): both
// values of every Comparison, to date and in full, for every source Period, Aggregation and Fiscal Year start.
import { describe, expect, it } from "vitest";
import { compare, resolverFrom } from "./compare";
import type { Span, YearStart } from "./periods";
import { metric } from "./test/fixtures";
import { dayOf, monthsLater, spanEnd, spanStart, textOf } from "./test/reference/calendar";
import { at, everyCase, LATER, starts, type Source } from "./test/reference/cases";
import { AGGREGATIONS, valueMismatch } from "./test/reference/check";
import { referenceSeries, referenceValueOver } from "./test/reference/combine";
import { referenceChangeOf } from "./test/reference/change";
import { exactOf, exactText, fitsDigits, isNearestDouble } from "./test/reference/exact";
import type { Aggregation, Point } from "./types";

describe("Comparisons against the reference", () => {
  /** What the reference says a Comparison's two values are. */
  function expected(points: Point[], own: Source, aggregation: Aggregation, key: string, full: boolean, ys: YearStart) {
    const latest = [...points].sort((a, b) => (a.period < b.period ? -1 : 1)).at(-1)!.period;
    const last = dayOf(latest);
    const one = (d: number) => referenceValueOver(points, aggregation, textOf(d), textOf(d), 1);
    const grain = ({ dod: "day", wow: "week", mom: "month", qoq: "quarter", hoh: "half" } as Record<string, Span>)[key];
    if (key === "prev" || grain === own) return [one(last), one(spanStart(last - 1, own, ys))];
    if (key === "yoy") return [one(last), one(own === "week" ? last - 364 : monthsLater(last, 12 * -1))];
    if (aggregation === "none") return null;
    // A week is counted in the span holding its Thursday (spec 0108 rule 7).
    const gStart = spanStart(own === "week" ? last + 3 : last, grain, ys);
    let s = gStart;
    let series;
    if (full) {
      // Complete once the next Metric period is counted in a later span.
      const next = spanEnd(last, own, ys) + 1;
      const complete = spanStart(own === "week" ? next + 3 : next, grain, ys) > gStart;
      s = complete ? gStart : spanStart(gStart - 1, grain, ys);
      series = referenceSeries(points, own, grain, aggregation, { yearStart: ys, today: textOf(spanEnd(last, own, ys) + 1) });
    } else {
      series = referenceSeries(points, own, grain, aggregation, { yearStart: ys, today: LATER, alignTo: latest });
    }
    const value = (start: number) => (series.ok ? (series.spans.find((x) => x.period === textOf(start))?.value ?? null) : null);
    return [value(s), value(spanStart(s - 1, grain, ys))];
  }

  it("compares the same values as the reference, for every Comparison, to date and in full", () => {
    for (const { own, ys, c } of everyCase()) {
      if (!c.points.length) continue;
      for (const aggregation of AGGREGATIONS) {
        const m = metric({ period: own, aggregation });
        const r = resolverFrom([m], { revenue: c.points });
        for (const full of [false, true]) {
          for (const cmp of compare(m, r, { yearStart: ys, full })) {
            const where = `${c.name}: ${own}, ${cmp.key}${full ? " in full" : " to date"}, ${aggregation}, ${ys}`;
            const values = expected(c.points, own, aggregation, cmp.key, full, ys);
            if (!values || values[0] === null || values[1] === null) {
              expect(cmp.available, where).toBe(false);
              continue;
            }
            expect(cmp.available, where).toBe(true);
            expect(valueMismatch(cmp.current!, values[0], 2), where).toBeNull();
            expect(valueMismatch(cmp.previous!, values[1], 2), where).toBeNull();
            // The change, its percentage and whether it is good (#126): exact on the two values. Where both spans
            // end within 15 digits the values are exactly the spans', so the change is the exact one's nearest double.
            const change = referenceChangeOf(values[0], values[1], m.polarity);
            const shown = referenceChangeOf(exactOf(cmp.current!), exactOf(cmp.previous!), m.polarity);
            expect(isNearestDouble(cmp.abs!, shown.abs), `${where}: change ${cmp.abs}`).toBe(true);
            expect(shown.pct === null ? cmp.pct === null : isNearestDouble(cmp.pct!, shown.pct), `${where}: % ${cmp.pct}`).toBe(true);
            if (fitsDigits(values[0], 15) && fitsDigits(values[1], 15)) expect(valueMismatch(cmp.abs!, change.abs, 2), where).toBeNull();
            expect(cmp.good, where).toBe(change.good);
          }
        }
      }
    }
  });

  it("compares a weekly Metric's week with the week 52 weeks before", () => {
    const w = metric({ period: "week" });
    const [yoy] = compare(w, resolverFrom([w], { revenue: at(["2025-11-10", "2026-11-09"]) }), { yearStart: 1, keys: ["yoy"] });
    expect(yoy).toMatchObject({ available: true, current: 2.25, previous: 1.25, previousSpan: "Week of 10 Nov 2025" });
  });

  it("names a weekly Metric's month by the weeks it counts", () => {
    const w = metric({ period: "week" });
    // The latest week starts on 23 November 2026, its Thursday is the 26th: November's weeks start on the 2nd and end with that one,
    // October's are those with a Thursday in October (the week of 28 September to the one of 19 October, the same point).
    const r = resolverFrom([w], { revenue: at(starts("2026-09-07", "week", 12, 1)) });
    const [toDate] = compare(w, r, { yearStart: 1, keys: ["mom"] });
    expect(toDate).toMatchObject({ currentSpan: "Week of 2 Nov 2026 to Week of 23 Nov 2026", previousSpan: "Week of 28 Sep 2026 to Week of 19 Oct 2026" });
    const [full] = compare(w, r, { yearStart: 1, keys: ["mom"], full: true });
    expect(full).toMatchObject({ currentSpan: "Week of 2 Nov 2026 to Week of 23 Nov 2026", previousSpan: "Week of 28 Sep 2026 to Week of 26 Oct 2026" });
    expect(exactText(exactOf(toDate.current!))).toBe(String(toDate.current));
    // The week of 30 November counts in December, so December to date is that week alone and November has no week by then.
    const late = resolverFrom([w], { revenue: at(starts("2026-09-07", "week", 13, 1)) });
    const [dec] = compare(w, late, { yearStart: 1, keys: ["mom"] });
    expect(dec).toMatchObject({ available: false, currentSpan: "Week of 30 Nov 2026", previousSpan: "Week of 2 Nov 2026" });
  });
});
