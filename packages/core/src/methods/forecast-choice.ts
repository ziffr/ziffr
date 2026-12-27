// The forecast a widget and a Takeaway use (GLOSSARY: Analysis; spec 0041, "Choosing is a rule written down, not a search"):
// Holt's linear trend, or Holt-Winters where the series holds two seasons and, on the last third of it, the typical miss of
// Holt-Winters is smaller (track-record.ts). Pure.
//
// What is returned is what forecast.ts returns for Holt (points with a ~95 % band, the trend per period, the spread), now with
// each point's own spread too (Holt's own model: 1 + Σ c(j)² times the one-step variance, not √h), so a range at another level (80 %) and the chance of reaching a Target can be worked out from it,
// and the choice with the track record that made it.
import { writeNumber } from "@ziffr/figures";
import { nearest, times } from "../exact";
import { forecast, HORIZON, holtSpreadFactor } from "../forecast";
import type { Span } from "../periods";
import type { Point } from "../types";
import { wideReason } from "../work-bound";
import { Z80 } from "./normal-curve";
import { fitHoltWinters, holtWintersOf, type CalibratedPoint } from "./holt-winters";
import { calibratedSpreads, holtMisses, seasonalMisses } from "./range-calibration";
import { chooseMethod, type Candidate, type Choice } from "./track-record";

/** How many of the latest periods a forecast looks at (spec 0041: the series length used is the latest 120 periods). */
export const LATEST_PERIODS = 120;

/** What a widget and a Metric page say where there is no forecast because the values are too fine or too wide to work out exactly (work-bound.ts). */
export const NO_FORECAST_WIDE = "No forecast: the values are too fine or too wide to work out exactly.";

/** Whether `bestForecast` has none for these values for that reason (the latest 120 periods are the ones it looks at). */
export const forecastTooWide = (all: Point[]): boolean => wideReason(all.slice(-LATEST_PERIODS).map((p) => p.value)) !== null;

/** The forecast of the Method chosen, with each point's spread, the trend per period, the one-step spread, and how the Method was chosen. */
export type Projection = { method: Candidate; choice: Choice; points: CalibratedPoint[]; trendPerPeriod: number; sd: number };

/** The forecast `horizon` periods ahead (the default of the span) by the Method the rule chooses, or null with fewer than four
 * values, or values that need more than 40 decimal places or span more than 30 orders of magnitude. (One call takes under a fifth of a second for any values inside those limits; `forecastTakeaway`, which calls it for each far-off check, runs under the work budget.) `seasonal: false` rules the seasonal Method out (a check found that the pattern does not repeat). `season` is the length of a season in periods. */
export function bestForecast(all: Point[], span: Span, season: number, opts: { horizon?: number; seasonal?: boolean } = {}): Projection | null {
  const points = all.slice(-LATEST_PERIODS);
  // Values too wide to work out exactly (work-bound.ts) have no forecast; forecastTakeaway says so in words before it gets here.
  if (forecastTooWide(all)) return null;
  const horizon = opts.horizon ?? HORIZON[span];
  // One seasonal fit for the choice and for the forecast: the same points give the same fit, and it is the costly part.
  const seasonal = opts.seasonal === false ? null : fitHoltWinters(points, span, season);
  const choice: Choice = seasonal ? chooseMethod(points, span, season, seasonal) : { method: "holt", why: "holt-only", holt: null, seasonal: null };
  const fit = choice.method === "holtWinters" ? seasonal : null;
  if (fit?.ok) {
    const run = holtWintersOf(fit.fit, span, horizon);
    const spreads = calibratedSpreads(run.points.map((p) => p.sd), (h) => seasonalMisses(fit.fit, h));
    return { method: "holtWinters", choice, points: run.points.map((p, i) => ({ ...p, modelSd: p.sd, sd: spreads[i] })), trendPerPeriod: run.trendPerPeriod, sd: run.sd };
  }
  const fc = forecast(points, span, horizon);
  if (!fc) return null;
  const model = fc.points.map((_, i) => Math.sqrt(nearest(times(fc.meanSquare, holtSpreadFactor(i + 1)))));
  const spreads = calibratedSpreads(model, (h) => holtMisses(fc.ys, fc.steps, h));
  return { method: "holt", choice, points: fc.points.map((p, i) => ({ ...p, modelSd: model[i], sd: spreads[i] })), trendPerPeriod: fc.trendPerPeriod, sd: fc.sd };
}

/**
 * The forecast's points with the band the Takeaway states: the value and the range it is likely between (80 %, `Z80` spreads either side),
 * the very range forecastTakeaway writes for the same period. A chart draws this band, so that no screen shows one range in the picture and
 * another in the words. (The points' own `lo` and `hi` are a wider 95 % band, kept for the checks that compare ranges with each other.)
 */
export function withTakeawayBand<P extends { value: number; sd: number }>(points: readonly P[]): (P & { lo: number; hi: number })[] {
  return points.map((p) => ({ ...p, lo: p.value - Z80 * p.sd, hi: p.value + Z80 * p.sd }));
}

/**
 * Where a forecast's range goes past a bound that the recorded values never passed: below 0 (any Metric) or, for a percentage, above 100.
 * This is only said, never acted on: a Metric has no setting for what it cannot be, and "no value was ever below 0" does not mean none can
 * be (profit, margins and growth rates go negative; a growth rate passes 100 %). The range itself is left as worked out.
 * The crossing is decided on the ends as they are printed (`decimals` places, the way a value is written), so a note never contradicts the
 * range beside it: a low end of -0.11 printed as "0" does not go below 0. The recorded values are compared the same way: a value of 100.3
 * shown as "100" never passed 100. Pure.
 */
export function rangeCrossings(values: readonly number[], range: { lo: number; hi: number }, percent: boolean, decimals: number): { below: boolean; above: boolean } {
  let [least, most] = [0, 0];
  for (const v of values) [least, most] = [Math.min(least, v), Math.max(most, v)];
  // Written with the same routine as the printed range (its rounding and its places); a minus sign appears only where a digit is not 0.
  // Stryker disable next-line StringLiteral: a style that is not one of the four is written in the first, which is this one, so the text changes nothing
  const printed = (v: number) => Number(writeNumber(v, decimals, "1,234.5", { group: false, minus: "-" }));
  return { below: printed(range.lo) < 0 && printed(least) >= 0, above: percent && printed(range.hi) > 100 && printed(most) <= 100 };
}
