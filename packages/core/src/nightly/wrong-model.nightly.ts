// Every Method that makes a claim or states a range, run on series its model was not made for (GLOSSARY: Method, Takeaway, Heads-up;
// docs/guides/how-we-know-the-numbers-are-right.md). Two things are measured, per Method, kind of series (sim.ts: random walks, carry-over,
// season plus trend, heavy tails, series that cannot go below zero) and length (12, 24, 36, 60 periods):
//  - the false-alarm rate: of pairs of Metrics that have nothing to do with each other (or one series with no change in it), how often the Method
//    says there is something (a strength word other than "can't tell from these numbers"; a change point found). The rule is one in twenty: the ceiling is 7 %.
//  - the range coverage: how often the next values land inside the range the Method states as "likely between" (four in five), or the true gap
//    of 0 inside the range of a "Did it work" on a series that did not change. Near 80 %: the band is in sim.ts (`coverageBand`).
// It calls only the Methods' public functions, the ones the app calls. It is run by `pnpm --filter @ziffr/core test:nightly`, seeded (the seed is printed).
import { describe, expect, it } from "vitest";
import { basisFor, changes } from "../basis";
import { resolverFrom } from "../compare";
import { correlate } from "../correlation";
import { JANUARY } from "../periods";
import { afterDate } from "../methods/before-after";
import { changePoint } from "../methods/change-point";
import { bestForecast, withTakeawayBand } from "../methods/forecast-choice";
import { laggedTakeaway } from "../methods/lagged-correlation";
import { partialTakeaway } from "../methods/partial-correlation";
import { spearmanTakeaway } from "../methods/spearman";
import { correlationTakeaway, type Takeaway, type TakeawayContext } from "../takeaways/takeaway";
import { metric } from "../test/fixtures";
import type { Point } from "../types";
import { KNOWN_FAULTS } from "./known-faults";
import { alarmCeiling, coverageBand, drawsOf, judge, KINDS, LENGTHS, monthly, report, RUNS, SEED, table, type Cell, type Kind } from "./sim";

const ctx: TakeawayContext = { style: "1,234.5" };
const cells: Cell[] = [];
const claimed = (t: Takeaway) => t.kind === "answer" && t.strength !== null && t.strength !== "cant-tell";
let counter = 0;
const draws = () => drawsOf(SEED * 1_000_003 + ++counter * 7919);

/** Runs `runs` series of a kind at a length through a check that says yes or no (or null where the Method refused: not counted), and adds the cell. */
// A run may say it carried a caution of its own (`warned`): the Method said in words that its rule does not hold for this series. Such runs
// are not counted against the rate (a warned claim is not a silent one), and how many there were is printed beside it.
type Run = boolean | null | { yes: boolean; warned: boolean };
function measure(method: string, check: Cell["check"], kind: Kind, n: number, once: (d: ReturnType<typeof draws>) => Run) {
  let [yes, counted, warnedRuns, refused] = [0, 0, 0, 0];
  for (let i = 0; i < RUNS; i++) {
    const r = once(draws());
    if (r === null) { refused++; continue; }
    if (typeof r === "object" && r.warned) { warnedRuns++; continue; }
    counted++;
    if (typeof r === "object" ? r.yes : r) yes++;
  }
  const rate = counted ? yes / counted : NaN;
  const [low, high] = coverageBand(RUNS);
  // With fewer than 30 runs that were not warned, a rate says nothing (the Method warned about nearly all of them): the cell is not judged.
  const judged = counted >= Math.min(30, RUNS);
  const ok = !judged || (check === "false alarm" ? rate <= alarmCeiling(RUNS) : rate >= low && rate <= high);
  cells.push({ method, check, kind: kind.name, n, runs: counted, rate, ok, note: [refused ? `${refused} refused` : "", warnedRuns ? `${warnedRuns} warned in words` : ""].concat(judged ? [] : ["too few unwarned runs, not judged"]).filter(Boolean).join(", ") || undefined });
}

// Two independent Metrics of one kind, put on the basis the app chooses for them (basisFor), as the pickers and recipes do.
function pair(kind: Kind, n: number, d: ReturnType<typeof draws>) {
  const [a, b] = [monthly(kind.make(n, d)), monthly(kind.make(n, d))];
  const basis = basisFor(a, b, "month");
  return { basis, a: basis === "changes" ? changes(a, "month") : a, b: basis === "changes" ? changes(b, "month") : b, raw: [a, b] as const };
}

describe("false alarms on Metrics that have nothing to do with each other (ceiling 7 % for a 5 % rule)", () => {
  it("Pearson's correlation", () => {
    const [ma, mb] = [metric({ id: 1, slug: "a", name: "A", period: "month", decimals: 2 }), metric({ id: 2, slug: "b", name: "B", period: "month", decimals: 2 })];
    for (const kind of KINDS) for (const n of LENGTHS) measure("correlation", "false alarm", kind, n, (d) => {
      const [a, b] = [monthly(kind.make(n, d)), monthly(kind.make(n, d))];
      const c = correlate(ma, mb, resolverFrom([ma, mb], { a, b }), { yearStart: JANUARY });
      return claimed(correlationTakeaway(ma, mb, c, ctx));
    });
  });
  it("rank correlation", () => {
    for (const kind of KINDS) for (const n of LENGTHS) measure("rank correlation", "false alarm", kind, n, (d) => {
      const p = pair(kind, n, d);
      return claimed(spearmanTakeaway("A", "B", p.a, p.b, "month", p.basis, ctx));
    });
  });
  it("partial correlation (one other Metric held the same)", () => {
    for (const kind of KINDS) for (const n of LENGTHS) measure("partial correlation", "false alarm", kind, n, (d) => {
      const [a, b, c] = [monthly(kind.make(n, d)), monthly(kind.make(n, d)), monthly(kind.make(n, d))];
      return claimed(partialTakeaway({ a: "A", b: "B", held: ["C"] }, a, b, [c], "month", ctx));
    });
  });
  it("lagged correlation (the best of up to 6 delays)", () => {
    for (const kind of KINDS) for (const n of LENGTHS) measure("lagged correlation", "false alarm", kind, n, (d) => {
      const p = pair(kind, n, d);
      return claimed(laggedTakeaway("A", "B", p.a, p.b, "month", p.basis, ctx));
    });
  });
  it("change point (a series with no change in it; a one-in-twenty rule over all dates tried)", () => {
    for (const kind of KINDS) for (const n of LENGTHS) measure("change point", "false alarm", kind, n, (d) => {
      const r = changePoint(monthly(kind.make(n, d)), "month");
      return r.ok ? { yes: r.found, warned: r.carries } : null;
    });
  });
});

describe("the range holds as often as it says (four in five)", () => {
  // Series of n + 3 values of one process: the Method sees the first n, the next three are what happens.
  for (const [h, name] of [[1, "forecast, 1 period ahead"], [3, "forecast, 3 periods ahead"]] as const) {
    it(name, () => {
      for (const kind of KINDS) for (const n of LENGTHS) measure("forecast", "range coverage", { ...kind, name: `${kind.name}, ${h} ahead` }, n, (d) => {
        const values = kind.make(n + 3, d);
        const best = bestForecast(monthly(values.slice(0, n)), "month", 12, { horizon: 3 });
        if (!best) return null;
        // TODO(#2510, forecast bounds): once it is on main, pass the Metric's bounds as the Takeaway does: `withTakeawayBand(best.points, forecastBounds(metric, series))`
        // (methods/forecast-choice.ts), so the cannot-go-below-zero kind is measured with the range cut at zero. Until then this measures the uncut range.
        const p = withTakeawayBand(best.points)[h - 1];
        return values[n + h - 1] >= p.lo && values[n + h - 1] <= p.hi;
      });
    });
  }
  it("Did it work: the range of the gap holds the true gap of 0 when nothing changed", () => {
    for (const kind of KINDS) for (const n of LENGTHS) measure("before and after", "range coverage", kind, n, (d) => {
      // The last 3 periods are "after": the date is the first of them. The series is one process, so the true gap is 0.
      const all: Point[] = monthly(kind.make(n, d));
      const r = afterDate(all, "month", all[n - 3].period);
      // Where no range is said (too few earlier misses to check one), there is nothing to hold: counted as refused.
      return r.ok && r.ranged ? { yes: r.lo <= 0 && r.hi >= 0, warned: r.carries } : null;
    });
  });
});

describe("what the night found", () => {
  it("every cell is in tolerance, or belongs to a known fault; no known fault is left that no longer shows", () => {
    report(table("Methods on data their model was not made for", cells, KNOWN_FAULTS, SEED));
    const { unexplained, stale } = judge(cells, KNOWN_FAULTS);
    expect(unexplained.map((c) => `${c.method} / ${c.check} / ${c.kind} / ${c.n} periods: ${(c.rate * 100).toFixed(1)} % (seed ${SEED}); no known fault covers it, or it is worse than the one that does`)).toEqual([]);
    expect(stale.map((f) => `known fault #${f.issue} (${f.method} / ${f.kind} / ${f.n} periods: ${f.why}) no longer shows: remove it from known-faults.ts`)).toEqual([]);
  });
});
