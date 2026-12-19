// Streak, the pure rules (GLOSSARY: Streak, Target, Attainment; spec 0126): for one Metric with a Target, the last 12 finished periods as marks, the run
// of periods on target that ends the latest verdict and the longest run ever. No database and no Actor: it works only on the finished values and the targets the
// caller already holds for this viewer (a live page, a Snapshot or a frozen View Link hand over their own), so a viewer never gets a verdict they could not work out.
//
// A period is judged by the Target in effect FOR THAT PERIOD (the Target Series, else the Target Range, as Attainment picks it), so a Target that changed on the way
// judges each period by what was asked then. Met is a value on target. Close is a value off target whose Attainment, by the Metric's own method, still reads 100 %
// when written as the screens write it (a whole percent); no new threshold exists. A period with no value, or with a value and no Target, gets no verdict: it neither
// ends a run nor counts as a miss.
import { attainment, targetFor } from "./compare";
import type { AttainmentMethod } from "./attainment-method";
import { shiftPeriod, type Span, type YearStart, periodStart } from "./periods";
import { targetStatus } from "./format";
import type { Metric, Point } from "./types";

/** How many finished periods the marks show. */
export const STREAK_PERIODS = 12;
/** Most Metrics one Streak widget draws. */
export const STREAK_MAX = 12;

/** What one period says: on target, close to it, off it, or nothing (no value, or no Target to judge it by). */
export type Verdict = "met" | "close" | "missed" | "none";

/** One finished period of the marks. `why` says what is missing where there is no verdict. */
export type StreakMark = { period: string; verdict: Verdict; why?: "no value" | "no target" };

/** A run of periods on target: how many in a row, and the first and last period start. */
export type Run = { length: number; from: string; to: string };

/** The streak of one Metric. `current` is null when the latest period with a verdict was not met. */
export type StreakFacts = { marks: StreakMark[]; current: Run | null; longest: Run | null; empty: number };

/** Whether a Metric has anything to judge by: a Target Range or a Target Series. */
export const hasTarget = (m: Pick<Metric, "target_min" | "target_max">, targets: readonly Point[] | undefined): boolean => m.target_min !== null || m.target_max !== null || !!targets?.length;

/** The verdict on one value against the Target in effect for its period. */
export function verdictOf(m: Metric, value: number, period: string, targets: readonly Point[] | undefined, method: AttainmentMethod): Verdict {
  const t = targetFor(m, period, targets);
  const status = targetStatus({ target_min: t.min, target_max: t.max }, value);
  if (status === null) return "none";
  if (status === "on") return "met";
  const a = attainment(m, value, t, method);
  // Written as the screens write it: a whole percent, so 99.6 % reads 100 % and is close; 99.4 % reads 99 % and is missed.
  return a !== null && Math.round(a) >= 100 ? "close" : "missed";
}

/**
 * The streak of one Metric from its FINAL values: the caller leaves out values awaiting Approval and the period under way. `today` is the day the widget counts from (a Snapshot's own
 * day, never the day it is looked at); the marks are the 12 periods before the one that day is in.
 */
export function streakOf(m: Metric, finished: readonly Point[], targets: readonly Point[] | undefined, ctx: { today: string; yearStart: YearStart; method: AttainmentMethod }): StreakFacts {
  const span = m.period as Span;
  const running = periodStart(ctx.today, span, ctx.yearStart);
  const byPeriod = new Map(finished.filter((p) => p.period < running && Number.isFinite(p.value)).map((p) => [p.period, p.value]));
  const verdict = (period: string): Verdict => (byPeriod.has(period) ? verdictOf(m, byPeriod.get(period)!, period, targets, ctx.method) : "none");
  const marks: StreakMark[] = [];
  for (let i = STREAK_PERIODS; i >= 1; i--) {
    const period = shiftPeriod(running, span, -i);
    const v = verdict(period);
    marks.push(v === "none" ? { period, verdict: v, why: byPeriod.has(period) ? "no target" : "no value" } : { period, verdict: v });
  }
  // Runs are read over the periods that HAVE a value, oldest first: a period without one is not between two verdicts in a way that matters, it is skipped.
  let current = null as Run | null;
  let longest = null as Run | null;
  let open = null as Run | null;
  for (const period of [...byPeriod.keys()].sort()) {
    const v = verdict(period);
    if (v === "none") continue;
    open = v === "met" ? { length: (open?.length ?? 0) + 1, from: open?.from ?? period, to: period } : null;
    if (open && (!longest || open.length >= longest.length)) longest = open;
    current = open;
  }
  return { marks, current, longest, empty: marks.filter((x) => x.verdict === "none").length };
}
