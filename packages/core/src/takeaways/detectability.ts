// How small a step Ziffr can see on a person's months, and how many more months would help (GLOSSARY: Takeaway, Change point; spec 0109, ticket 2). Pure.
// "Seen" means in at least 4 of 5 series. Three families, each held to its Method by a seeded run (detectability.test.ts; the heavy run is the Methods nightly):
//   - the change point: a table made by simulation (detectability-table.ts), because its bar is not a closed form (a best date out of many, with a carry-over allowance);
//   - Did it work: a closed form, the gap's 95 % bar plus the point of Student's t curve that 4 in 5 gaps of that size reach, times the spread of a gap about the trend;
//   - a link (correlation, rank, partial, lagged, a driver): a closed form on Fisher's z, atanh(r) · √(n − 3) = the bar + 0.84.
// And the cut points of "how sure": found by how far past its bar a result is (the false-alarm rate at that point, by simulation or the curve itself), nothing by the
// smallest step seen, the usual range by how well 10th and 90th percentiles are known from n values, the forecast by its own record against a range that holds no
// better than a coin. The "what would help" functions never give a larger number for more periods of the same statistics, are capped (`HELP_CAP`), and give
// `null` where no function exists (the line then says "More months will help." with no number). All the cut points are recorded in docs/guides/methods.md, "How small a step Ziffr can see".
import { tQuantile } from "../methods/t-curve";
import { CHANGE_POINT_SEEN_STEP } from "./detectability-table";
import { HELP_CAP } from "./judging-words";

/** The normal curve's 97.5 % point: the bar of a result read at 5 %. */
export const BAR_Z = 1.959963984540054;
/** The normal curve's 80 % point: a result this many spreads above its bar is seen in 4 series of 5. */
export const SEEN_Z = 0.8416212335729143;
/** A "clear step" is one of this many times the usual ups and downs. Set by the table of the change point (spec 0109 asked for about 3, which only 60 periods see; at 5 a history of 36 periods sees it, and at 24 months a step of 7 is seen: the bar of the rest of the check, see the Methods guide). */
export const CLEAR_STEP = 5;
/** A result that claims nothing is "Quite sure" only where the check sees a step this many times the usual ups and downs or less (60 periods for the change point). */
export const QUITE_STEP = 3;
/** A link is "clear" at this |r| (the bar of the word "strong", strength.ts), and "Quite sure" about "nothing" where the check sees a link of this |r| or less (the middle of "moderate"). */
export const CLEAR_LINK_R = 0.7;
/** A link of this |r| (the middle of "moderate") is what "Quite sure" about "nothing" must be able to see. */
export const QUITE_LINK_R = 0.5;
/** The weakest link that has a word at all (strength.ts): a link under it is never seen, however many pairs there are. */
export const WEAKEST_LINK_R = 0.2;

/** The normal curve's point that leaves 1 % in each tail (2 % in all: the false-alarm rate of "Fairly sure"). */
const Z_FAIRLY = 2.3263478740408408;
/** The normal curve's point that leaves 0.2 % in each tail (0.4 % in all: that of "Quite sure"). */
const Z_QUITE = 2.878161739;

/** Cut points of "how sure" for a found result, as times its bar (1 is the bar, a false alarm in 1 in 20 where nothing changed). "Fairly sure" from the point at which a series with no change is found
 * in at most 2 series of 100 (1 in 50), "Quite sure" at 4 in 1000 (1 in 250). The change point's are measured (the worst of four kinds of series with nothing in them, at 12, 24, 36 and 48 periods, 2,000
 * series a cell: 2.0 % at 1.20, 1.5 % at 1.25, 0.5 % at 1.50 and 0.30 % at 1.55 to 1.60, so 1.25 and 1.60); a link's are the normal curve's. A gap's depend on the degrees of freedom (`gapFoundFrom`). */
export const CHANGE_POINT_FOUND_FROM = { fairly: 1.25, quite: 1.6 } as const;
/** A link's cut points: the normal curve's points above, over its 97.5 % point that is the bar of one look. */
export const LINK_FOUND_FROM = { fairly: Z_FAIRLY / BAR_Z, quite: Z_QUITE / BAR_Z } as const;

/** A gap's cut points for `df` degrees of freedom: the ratios of Student's t points that leave 1 % and 0.2 % in each tail to the 97.5 % point that is its bar. */
export function gapFoundFrom(df: number): { fairly: number; quite: number } {
  const bar = tQuantile(0.975, df);
  const [fairly, quite] = [tQuantile(0.99, df) / bar, tQuantile(0.998, df) / bar];
  // A degree of freedom the curve is not worked out for gives NaN: the careful side is the normal curve's.
  return { fairly: Number.isFinite(fairly) ? fairly : LINK_FOUND_FROM.fairly, quite: Number.isFinite(quite) ? quite : LINK_FOUND_FROM.quite };
}

/** The smallest step (in usual ups and downs) the change point sees in 4 series of 5 on `periods` periods the series is worth: the table's row at or under it (under 8, the 8-period row). */
export function changePointSeenStep(periods: number): number {
  let step = CHANGE_POINT_SEEN_STEP[0][1];
  if (!(periods >= CHANGE_POINT_SEEN_STEP[0][0])) return step;
  for (const [n, s] of CHANGE_POINT_SEEN_STEP) if (n <= periods) step = s;
  return step;
}

/** The fewest periods at which the change point sees a step of `target` usual ups and downs in 4 series of 5, or null where even the longest row cannot (a step under 2). */
export function changePointSeesFrom(target: number): number | null {
  const row = CHANGE_POINT_SEEN_STEP.find(([, s]) => s <= target);
  return row ? row[0] : null;
}

/** The smallest gap (in the usual ups and downs of the values about the trend) that Did it work sees in 4 series of 5: a trend fitted to `before` periods, the mean of `since` periods after it.
 * The bar of a claim is t(97.5 %) · s · √(1/m + 1/n + reach² ÷ Sxx) with reach = (n + m) ÷ 2 and Sxx = n(n² − 1) ÷ 12 for periods one after another (before-after.ts); a gap of that bar plus
 * t(80 %) · the same spread is above the bar in 4 series of 5. Null where the trend has too few periods (under 3) or none since. */
export function gapSeenStep(before: number, since: number): number | null {
  if (!(before >= 3 && since >= 1)) return null;
  const df = before - 2;
  const reach = (before + since) / 2;
  const factor = 1 / since + 1 / before + (reach * reach) / ((before * (before * before - 1)) / 12);
  const step = (tQuantile(0.975, df) + tQuantile(0.8, df)) * Math.sqrt(factor);
  return Number.isFinite(step) ? step : null;
}

/** How many times its own bar a gap must be to be seen in 4 series of 5, for `df` degrees of freedom: 1 + t(80 %) ÷ t(97.5 %). Never over the normal curve's 1.4294 (rises to it with df), which is the careful side for a df it cannot be worked out for. */
export function gapSeenRatio(df: number): number {
  const ratio = 1 + tQuantile(0.8, df) / tQuantile(0.975, df);
  return Number.isFinite(ratio) ? ratio : 1 + SEEN_Z / BAR_Z;
}

/** The smallest |r| a link is seen at in 4 series of 5 over `n` pairs, for a bar of `bar` (1.96 for one look, higher for the best of several): tanh((bar + 0.84) ÷ √(n − 3)), never under the weakest word (0.2). Null under 4 pairs. */
export function linkSeenR(n: number, bar: number = BAR_Z): number | null {
  if (!(n >= 4)) return null;
  return Math.max(WEAKEST_LINK_R, Math.tanh((bar + SEEN_Z) / Math.sqrt(n - 3)));
}

/** The fewest values from which a usual range is "fairly" and "quite" sure of where a value lies against it: the number of values at which the range of the middle 80 % holds between 65 and 95 of every 100 further values
 * (±15 points) in 4 histories of 5, and in 9 of 10 (seeded, `rangeKnownRate`: 21 values give 0.802, 32 give 0.906, the worse of a normal and a skewed Metric). Fewer than 21 values: "too early". These are the measured points, not what the product uses: judging.ts answers from 12, at the lowest sureness, and is quite sure from 24, and docs/guides/reading-a-takeaway.md says how exact that is. */
export const USUAL_RANGE_FROM = { fairly: 21, quite: 32 } as const;

/** A usual range's step of "how sure" by the number of values it is drawn from (1 under `fairly`). */
export function usualRangeStep(n: number): 1 | 2 | 3 {
  return n >= USUAL_RANGE_FROM.quite ? 3 : n >= USUAL_RANGE_FROM.fairly ? 2 : 1;
}

/** The chance (0 to 1) that `held` or more of `tested` periods fall inside a range that holds no better than a coin: the binomial tail at ½, exact. */
export function coinTail(tested: number, held: number): number {
  if (!(tested >= 1) || held <= 0) return 1;
  if (held > tested) return 0;
  let [term, sum] = [1, 0]; // C(tested, k) built up from k = 0, as doubles (tested stays small)
  const rows: number[] = [];
  for (let k = 0; k <= tested; k++) {
    rows.push(term);
    term = (term * (tested - k)) / (k + 1);
  }
  for (let k = held; k <= tested; k++) sum += rows[k];
  return sum / 2 ** tested;
}

/** A forecast's step of "how sure" from its own record, the range of 4 in 5 held `held` times in `tested` periods: "Quite sure" where a range that held no better than a coin would show so good a record
 * in at most 1 case in 20, "Fairly sure" at most 1 in 5, else 1. (A range that does what it says, 4 in 5, reaches "Fairly sure" or better about 2 times in 3 on 8 periods: `detectability.test.ts`.) No record, or nothing tested: 1. */
export function forecastRecordStep(record: { tested: number; held: number } | null): 1 | 2 | 3 {
  if (!record || !(record.tested >= 1)) return 1;
  const tail = coinTail(record.tested, record.held);
  return tail <= 0.05 ? 3 : tail <= 0.2 ? 2 : 1;
}

/** More periods that would help, as `helpLine` (judging-words.ts) reads them: a number of further periods (0 where it is already enough); above `HELP_CAP`, or `Infinity` where a result this small can never be seen, the
 * line says "A change this small will not show, even with more months." and gives no number; `null` where the statistics needed are not there to work from (the line then says "More months will help." with no number). */
export type More = number | null;

/** Change point: the further periods after which the check would see a step of `target` usual ups and downs (the observed step where it is smaller than the clear step, else the clear step), from the `have` periods
 * it is worth now. The table never rises with more periods, so this never grows with `have`. Null where `target` is under what the longest row sees. */
export function changePointMore(have: number, target: number = CLEAR_STEP): More {
  const from = changePointSeesFrom(target);
  if (!(have >= 0) || !(target >= 0)) return null;
  if (from === null) return Infinity;
  return Math.max(0, Math.ceil(from - have));
}

/** Did it work: the further periods since the date after which the check would see a gap of `size` usual ups and downs about the trend, with `before` periods behind the trend and `since` now. The gap's bar narrows with the periods
 * since and then widens again as the trend is run on further, so the answer is the first `since` from here that sees it (0 if now), and `Infinity` (the cap text) where none within `HELP_CAP` further periods does. Never larger for more periods already since. */
export function gapMore(before: number, since: number, size: number): More {
  if (!(before >= 3 && since >= 1 && size >= 0)) return null;
  for (let more = 0; more <= HELP_CAP; more++) {
    const seen = gapSeenStep(before, since + more);
    if (seen !== null && seen <= size) return more;
  }
  return Infinity;
}

/** A link: the further pairs after which the check would see a link of |r| `r`, over `n` pairs now, for a bar of `bar`: n' = 3 + ((bar + 0.84) ÷ atanh|r|)². `Infinity` for an |r| at or under the weakest word; null for an |r| that is not a number or under 4 pairs. */
export function linkMore(n: number, r: number, bar: number = BAR_Z): More {
  const a = Math.abs(r);
  if (!(a <= 1) || !(n >= 4)) return null;
  if (a <= WEAKEST_LINK_R) return Infinity;
  return a === 1 ? 0 : Math.max(0, Math.ceil(3 + ((bar + SEEN_Z) / Math.atanh(a)) ** 2 - n));
}
