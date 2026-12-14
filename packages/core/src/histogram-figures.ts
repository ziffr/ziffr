// The histogram mark of a View Design (GLOSSARY: View Design, Usual range, Period, Unit): one Metric's values sorted into
// equal bins, how many fall in each, which bin holds the latest value and where the usual range sits, worked out once so
// the widget, a Snapshot, a View Link and a deck's picture show the same bars. The view only turns it into bars. Pure: it
// reads the points it is given and nothing else; the same points always give the same bins (no randomness).
//
// Honest rules (spec 0117), said in `alt` (the text alternative) and `note`:
// - Fewer values than the usual range needs (`minimumPeriods("usualRange")`, 8): no bins, one plain line saying why.
// - A value that is not a number is refused, never counted as 0 or dropped: the chart says so instead of guessing.
// - The bins are equal in width and cover the lowest to the highest value. An empty bin stays in the list with count 0, so the
//   shape is true; bars start at 0 and nothing is smoothed.
// - The number of bins is one rule: Freedman-Diaconis' width 2·IQR·n^(-1/3), so a spread that is mostly in the middle gets
//   narrow bins and a long tail does not stretch them; where the quartiles meet (IQR 0) Sturges' 1 + log2(n) instead; at
//   least MIN_BINS, at most the caller's `maxBins` (the phone's width). All values equal: one bin, said so.
// - A value on an inner edge counts in the bin above it; the highest value counts in the last bin.
import { formatValue, type ValueUnit } from "./format";
import type { NumberStyle } from "./number-style";
import { usualRange } from "./methods/quantiles";
import type { Span } from "./periods";
import { minimumPeriods } from "./suitability";
import type { Period } from "./types";

/** The fewest bins a histogram with spread draws: two bars say nothing about shape. */
export const MIN_BINS = 3;
/** The most bins at the default width; the phone gets fewer from `binLimit`. */
export const MAX_BINS = 12;

/** The most bins that read well at a screen's width in px: 12 from 390 up, 8 at 320 and below, between them in steps of one. */
export function binLimit(width: number): number {
  if (!Number.isFinite(width)) return MAX_BINS;
  if (width >= 390) return MAX_BINS;
  if (width <= 320) return 8;
  return 8 + Math.floor(((width - 320) / 70) * (MAX_BINS - 8));
}

/** One bin: its edges, how many values fall in it, its words, and whether it holds the latest value. */
export type HistogramBin = { from: number; to: number; count: number; label: string; latest: boolean };
/** What the histogram draws: bins, the latest value's bin, the usual range's span of bins, the words; or why it draws nothing. */
export type HistogramModel =
  | {
      ok: true;
      bins: HistogramBin[];
      /** How many values the bins add up to. */
      total: number;
      /** The latest value (by period) and the index of its bin. */
      latest: { period: string; value: number; text: string; bin: number };
      /** The usual range (10th to 90th percentile) and the first and last bins it touches. */
      usual: { low: number; high: number; text: string; fromBin: number; toBin: number };
      /** The most any bin counts, the scale's top (bars start at 0). */
      maxCount: number;
      /** True when all values are the same: one bin, no shape to show. */
      constant: boolean;
      /** The unit and period every value shares, listed with the chart so a person sees what it needs. */
      restrictions: string[];
      /** The line under the chart: how many bins and by which rule. */
      note: string;
      /** One sentence with every number on the picture. */
      alt: string;
    }
  | { ok: false; reason: string; restrictions: string[] };

/** What the model is given. Values are as stored: a null or NaN is refused, not skipped. */
export type HistogramInput = {
  name: string;
  by: Period;
  unit: ValueUnit;
  /** How numbers are written (the Workspace's style); used when `write` is not given. */
  numberStyle?: NumberStyle;
  points: { period: string; value: number | null }[];
  /** The most bins to draw (`binLimit(width)`); default MAX_BINS. */
  maxBins?: number;
  write?: (value: number) => string;
};

/** What the chart needs, as the widget setup and the chart's own note list it. */
export function histogramRestrictions(by: Period): string[] {
  return [`Needs at least ${minimumPeriods("usualRange")} ${by}s of values`, `All values are one Metric's, in one unit and one period (${by})`];
}

/** How many bins n values with these quartiles and this spread get: the rule in the module header. */
export function binCount(n: number, q1: number, q3: number, min: number, max: number, maxBins = MAX_BINS): number {
  const cap = Math.max(1, Math.floor(maxBins));
  if (n < 1 || !(max > min)) return 1;
  const iqr = q3 - q1;
  const width = 2 * iqr * Math.pow(n, -1 / 3);
  const wanted = iqr > 0 && width > 0 ? Math.ceil((max - min) / width) : Math.ceil(1 + Math.log2(n));
  return Math.max(Math.min(MIN_BINS, cap), Math.min(cap, wanted));
}

/** The histogram of one Metric's values, or the plain line saying why there is none. */
export function histogramModel(input: HistogramInput): HistogramModel {
  const restrictions = histogramRestrictions(input.by);
  const write = input.write ?? ((v: number) => formatValue(input.unit, v, input.numberStyle ?? "1,234.5"));
  const bad = input.points.filter((p) => typeof p.value !== "number" || !Number.isFinite(p.value));
  if (bad.length > 0) return { ok: false, reason: `${input.name} has ${bad.length === 1 ? "a value" : "values"} that ${bad.length === 1 ? "is" : "are"} not a number, so there is no histogram.`, restrictions };
  // A period twice counts once (the later entry); order is by period, so the latest is the last.
  const byPeriod = new Map<string, number>();
  for (const p of input.points) byPeriod.set(p.period, p.value as number);
  const points = [...byPeriod.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([period, value]) => ({ period, value }));
  const need = minimumPeriods("usualRange");
  const tooFew = { ok: false as const, reason: `Needs at least ${need} periods of values; ${input.name} has ${points.length}.`, restrictions };
  if (points.length < need) return tooFew;
  const values = points.map((p) => p.value + 0);
  const range = usualRange(points, input.by as Span);
  if (!range) return tooFew;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const n = binCount(values.length, range.q1, range.q3, min, max, input.maxBins);
  const step = (max - min) / n;
  const counts = new Array<number>(n).fill(0);
  const binOf = (v: number) => (max === min ? 0 : Math.min(n - 1, Math.max(0, Math.floor((v - min) / step))));
  for (const v of values) counts[binOf(v)]++;
  const last = points[points.length - 1];
  const latestBin = binOf(last.value);
  // Edges are computed from min + i·step, the last pinned to max so rounding never leaves a gap.
  const edge = (i: number) => (i >= n ? max : min + i * step);
  const bins: HistogramBin[] = counts.map((count, i) => ({ from: edge(i), to: edge(i + 1), count, label: max === min ? write(min) : `${write(edge(i))} to ${write(edge(i + 1))}`, latest: i === latestBin }));
  const usualText = `usual ${write(range.low)} to ${write(range.high)}`;
  const constant = max === min;
  const note = constant
    ? `All ${values.length} values are ${write(min)}: one bin.`
    : `${n} equal bins from ${write(min)} to ${write(max)} (Freedman-Diaconis' width, or Sturges' count where the middle half is one value); an empty bin is drawn empty.`;
  const alt = constant
    ? `${input.name}: all ${values.length} values are ${write(min)}. Latest: ${write(last.value)}.`
    : `${input.name}: ${values.length} values in ${n} equal bins from ${write(min)} to ${write(max)}, counts ${counts.join(", ")}. Latest: ${write(last.value)}, in bin ${latestBin + 1}. ${usualText[0].toUpperCase()}${usualText.slice(1)}.`;
  return {
    ok: true,
    bins,
    total: values.length,
    latest: { period: last.period, value: last.value, text: `latest: ${write(last.value)}`, bin: latestBin },
    usual: { low: range.low, high: range.high, text: usualText, fromBin: binOf(range.low), toBin: binOf(range.high) },
    maxCount: Math.max(...counts),
    constant,
    restrictions,
    note,
    alt,
  };
}
