// Effective count (GLOSSARY: Takeaway; spec 0041, ticket 17): how many pairs of independent observations the pairs of two series
// are worth when each series follows its own past, by Bartlett's rule. One place, so the Heads-ups (pair-scan.ts) and the plain
// correlation Takeaway (takeaways/takeaway.ts) allow for it the same way. Pure.

/** The autocorrelations that are allowed for: a third of the pairs, at most 12 (a year of months). */
export const AUTO_LAGS = { oneIn: 3, most: 12 } as const;

const mean = (v: readonly number[]) => v.reduce((s, x) => s + x, 0) / v.length;

/** The autocorrelations of a series at delays 1 to `most` (12 by default): the sum of products of the centred values k places apart, over the
 * sum of squares of the centred values, the mean and the sums taken over the values the series has. 0 at every delay for a series
 * that does not vary or has no value (it is never compared), NaN where the sum of squares is too large for a double. */
export function autocorrelations(values: readonly number[], most: number = AUTO_LAGS.most): number[] {
  const have = values.filter(Number.isFinite);
  const m = mean(have);
  const ss = have.reduce((s, x) => s + (x - m) ** 2, 0);
  return Array.from({ length: most }, (_, i) => {
    let sum = 0;
    // Stryker disable next-line EqualityOperator,ArithmeticOperator: a loop that runs past the end reads undefined, which is not finite and is skipped.
    for (let t = 0; t + i + 1 < values.length; t++) if (Number.isFinite(values[t]) && Number.isFinite(values[t + i + 1])) sum += (values[t] - m) * (values[t + i + 1] - m);
    // A sum of squares too large for a double gives no autocorrelation (NaN), and the delays that read it no result.
    return !Number.isFinite(ss) ? NaN : ss > 0 ? sum / ss : 0;
  });
}

/** How many pairs of independent observations n pairs of two series are worth when each follows its own past: n ÷ (1 + 2·Σ ρx(k)·ρy(k))
 * over the first n ÷ 3 delays (`rx` and `ry` hold how many were worked out), by Bartlett's rule, never more than n (a negative sum is not used to claim more).
 * `rx` and `ry` are the autocorrelations of the two series (autocorrelations). */
export function effectiveCount(n: number, rx: readonly number[], ry: readonly number[]): number {
  let sum = 0;
  const most = Math.min(Math.floor(n / AUTO_LAGS.oneIn), rx.length);
  for (let k = 0; k < most; k++) sum += rx[k] * ry[k];
  return n / Math.max(1, 1 + 2 * sum);
}

/** How many pairs of independent observations the pairs of two lists are worth (`effectiveCount` over the delays a third of the pairs
 * allows): the one count every correlation-type Method reads its chance rule on (plain, rank, partial and lagged correlation, the fit's
 * drivers), so that a Metric following its own past is allowed for the same way everywhere. Why this is the right rule: the variance of
 * a correlation of two series that follow their own past is about (1 + 2 Σ ρx(k)ρy(k)) ÷ n, not 1 ÷ n (Bartlett 1935; Bartlett's formula,
 * as Box and Jenkins use it for cross-correlations), so n pairs are worth n ÷ (1 + 2 Σ ρx(k)ρy(k)) independent ones, and Fisher's z
 * read on that count is right again. Measured (takeaways/chance-rule-simulation.test.ts, 400 pairs per cell): of
 * independent random walks and carry-over 0.8 series at 24 and 36 months, about 1.5 % to 6.5 % get a strength word, against 5 % wanted
 * for white noise and 20 % to 52 % before. It judges chance only: it is a little timid for two series that really share a slow driver. `xs` and `ys` are the paired values, oldest first; `lost` is how many numbers were fitted and taken out of both (season-adjust.ts), which the periods left are worth less by. */
export function chanceCount(xs: readonly number[], ys: readonly number[], lost = 0): number {
  const n = Math.min(xs.length, ys.length);
  // Stryker disable next-line ArithmeticOperator: effectiveCount reads only the first n / 3 of the delays given, so asking for more changes nothing but work.
  const delays = Math.floor(n / AUTO_LAGS.oneIn);
  return Math.max(0, effectiveCount(n, autocorrelations(xs, delays), autocorrelations(ys, delays)) - lost);
}

/** `chanceCount` of two lists of points (their values, oldest first), `lost` being the numbers fitted and taken out of both. */
export function chanceCountOf(xs: readonly { value: number }[], ys: readonly { value: number }[], lost = 0): number {
  return chanceCount(xs.map((p) => p.value), ys.map((p) => p.value), lost);
}

/** The ranks of a list, a tie taking the mean of the ranks it covers (what a rank correlation is a Pearson's r of). */
export function ranksOf(values: readonly number[]): number[] {
  const order = values.map((v, i) => i).sort((p, q) => values[p] - values[q]);
  const out: number[] = [];
  for (let i = 0; i < order.length; ) {
    let j = i;
    // Past the last place `values[order[j + 1]]` is undefined, which is no value's equal, so the loop ends without a bound of its own.
    while (values[order[j + 1]] === values[order[i]]) j++;
    for (let k = i; k <= j; k++) out[order[k]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return out;
}
