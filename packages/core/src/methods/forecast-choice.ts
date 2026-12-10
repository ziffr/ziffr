// The forecast a widget and a Takeaway use (GLOSSARY: Analysis; spec 0041, "Choosing is a rule written down, not a search"):
// Holt's linear trend, or Holt-Winters where the series holds two seasons and, on the last third of it, the typical miss of
// Holt-Winters is smaller (track-record.ts). Pure.
//
// What is returned is what forecast.ts returns for Holt (points with a ~95 % band, the trend per period, the spread), now with
// each point's own spread too (Holt's own model: 1 + Σ c(j)² times the one-step variance, not √h), so a range at another level (80 %) and the chance of reaching a Target can be worked out from it,
// and the choice with the track record that made it.
import { nearest, times } from "../exact";
import { forecast, HORIZON, holtSpreadFactor } from "../forecast";
import type { Span } from "../periods";
import type { Point } from "../types";
import { wideReason } from "../work-bound";
import { Z80 } from "./normal-curve";
import { holtWinters, type SeasonalPoint } from "./holt-winters";
import { chooseMethod, type Candidate, type Choice } from "./track-record";

/** How many of the latest periods a forecast looks at (spec 0041: the series length used is the latest 120 periods). */
export const LATEST_PERIODS = 120;

/** What a widget and a Metric page say where there is no forecast because the values are too fine or too wide to work out exactly (work-bound.ts). */
export const NO_FORECAST_WIDE = "No forecast: the values are too fine or too wide to work out exactly.";

/** Whether `bestForecast` has none for these values for that reason (the latest 120 periods are the ones it looks at). */
export const forecastTooWide = (all: Point[]): boolean => wideReason(all.slice(-LATEST_PERIODS).map((p) => p.value)) !== null;

/** The forecast of the Method chosen, with each point's spread, the trend per period, the one-step spread, and how the Method was chosen. */
export type Projection = { method: Candidate; choice: Choice; points: SeasonalPoint[]; trendPerPeriod: number; sd: number };

/** The forecast `horizon` periods ahead (the default of the span) by the Method the rule chooses, or null with fewer than four
 * values, or values that need more than 40 decimal places or span more than 30 orders of magnitude. (One call takes under a fifth of a second for any values inside those limits; `forecastTakeaway`, which calls it for each far-off check, runs under the work budget.) `seasonal: false` rules the seasonal Method out (a check found that the pattern does not repeat). `season` is the length of a season in periods. */
export function bestForecast(all: Point[], span: Span, season: number, opts: { horizon?: number; seasonal?: boolean } = {}): Projection | null {
  const points = all.slice(-LATEST_PERIODS);
  // Values too wide to work out exactly (work-bound.ts) have no forecast; forecastTakeaway says so in words before it gets here.
  if (forecastTooWide(all)) return null;
  const horizon = opts.horizon ?? HORIZON[span];
  const choice: Choice = opts.seasonal === false ? { method: "holt", why: "holt-only", holt: null, seasonal: null } : chooseMethod(points, span, season);
  // The seasonal Method was chosen only after a run that worked, on the same points.
  const run = choice.method === "holtWinters" ? holtWinters(points, span, season, horizon) : null;
  if (run?.ok) return { method: "holtWinters", choice, points: run.points, trendPerPeriod: run.trendPerPeriod, sd: run.sd };
  const fc = forecast(points, span, horizon);
  if (!fc) return null;
  return { method: "holt", choice, points: fc.points.map((p, i) => ({ ...p, sd: Math.sqrt(nearest(times(fc.meanSquare, holtSpreadFactor(i + 1)))) })), trendPerPeriod: fc.trendPerPeriod, sd: fc.sd };
}

/** What a forecast cannot go beyond: the lowest and the highest value the Metric can take, or null where it has no such end. */
export type ForecastBounds = { lo: number | null; hi: number | null };

/**
 * What a Metric cannot be, read from how it is kept and what it has been (a Metric has no "cannot be negative" setting): a percentage
 * (format percent, or the unit %) lies from 0 to 100, a Metric added up over a period (aggregation sum) is 0 or more. Each end holds
 * only where no recorded value ever broke it, so a Metric that can be negative, or can pass 100, is never cut. An average or a last
 * value says nothing about what it cannot be. Pure.
 */
export function forecastBounds(metric: { format?: string; unit?: string; aggregation?: string }, values: readonly number[]): ForecastBounds {
  const none: ForecastBounds = { lo: null, hi: null };
  if (values.length === 0) return none;
  const [least, most] = [Math.min(...values), Math.max(...values)];
  if (metric.format === "percent" || metric.unit === "%") return { lo: least >= 0 ? 0 : null, hi: most <= 100 ? 100 : null };
  if (metric.aggregation === "sum") return { lo: least >= 0 ? 0 : null, hi: null };
  return none;
}

/** Whether a value is beyond a bound (below its lowest or above its highest). */
export const beyond = (value: number, bounds: ForecastBounds): "below" | "above" | null => (bounds.lo !== null && value < bounds.lo ? "below" : bounds.hi !== null && value > bounds.hi ? "above" : null);

/**
 * The range a forecast states for one value: `Z80` spreads either side (the 80 % range), cut at the bounds, and never leaving the value out.
 * The Takeaway's sentence and every chart take it from here, so one range in the picture and in the words.
 */
export function bandOf(value: number, sd: number, bounds: ForecastBounds = { lo: null, hi: null }): { lo: number; hi: number } {
  const [lo, hi] = [value - Z80 * sd, value + Z80 * sd];
  return { lo: bounds.lo === null ? lo : Math.min(value, Math.max(lo, bounds.lo)), hi: bounds.hi === null ? hi : Math.max(value, Math.min(hi, bounds.hi)) };
}

/**
 * The forecast's points with the band the Takeaway states: the value and the range it is likely between (80 %, `Z80` spreads either side,
 * cut at the `bounds` the Metric has), the very range forecastTakeaway writes for the same period. A chart draws this band, so that no
 * screen shows one range in the picture and another in the words. (The points' own `lo` and `hi` are a wider 95 % band, kept for the
 * checks that compare ranges with each other.)
 */
export function withTakeawayBand<P extends { value: number; sd: number }>(points: readonly P[], bounds?: ForecastBounds): (P & { lo: number; hi: number })[] {
  return points.map((p) => ({ ...p, ...bandOf(p.value, p.sd, bounds) }));
}
