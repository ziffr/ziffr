// Correcting for the number of pairs tried (GLOSSARY: Heads-up; spec 0041, "Heads-ups"): when many pairs of Metrics are
// looked at, some look related by chance. The Benjamini-Hochberg step-up rule keeps the share of the pairs reported that are
// only luck at or below a chosen rate `q` (10 % for Heads-ups), however many pairs were looked at. Pure.
//
// With m chances sorted p(1) ≤ … ≤ p(m), find the largest k with p(k) ≤ q·k ÷ m and report every pair whose chance is at or
// below p(k); report none if there is no such k. A chance that is not a number counts as 1 (never reported, still one of
// the m pairs looked at), one below 0 as 0, one above 1 as 1. Checked against an independent implementation by the adjusted
// chances (the same rule the other way round) and SciPy's `scipy.stats.false_discovery_control` (fixtures/heads-up.py).

const unit = (p: number) => (Number.isNaN(p) ? 1 : Math.min(1, Math.max(0, p)));

// The chances smallest first. As plain numbers in one block: a Workspace of 100 Metrics has thousands of pairs, sorted on every view of Home.
const inOrder = (ps: readonly number[]) => Float64Array.from(ps, unit).sort();

/** Which of the chances `ps` are reported at the rate `q` (above 0, at most 1): the step-up rule of Benjamini and Hochberg.
 * Throws a RangeError for a `q` that is not in that range. The answer is in the order of `ps`. */
export function benjaminiHochberg(ps: readonly number[], q: number): boolean[] {
  if (!(q > 0 && q <= 1)) throw new RangeError("The rate must be above 0 and at most 1.");
  const m = ps.length;
  const sorted = inOrder(ps);
  let cut = -1;
  // The largest rank k (from 1) whose chance is within q·k ÷ m; q·k ÷ m as q·k then ÷ m, the one rounding of the rule.
  for (let k = 1; k <= m; k++) if (sorted[k - 1] <= (q * k) / m) cut = sorted[k - 1];
  // No rank qualified: `cut` is −1, below every chance.
  return ps.map((p) => unit(p) <= cut);
}

/** The adjusted chances of the same rule: the smallest rate at which each pair would be reported, min over the pairs at or
 * above its rank of m·p ÷ rank, at most 1 (what SciPy gives with `method="bh"`). A pair is reported at `q` when its adjusted
 * chance is at most `q`. In the order of `ps`. */
export function adjustedChances(ps: readonly number[]): number[] {
  const m = ps.length;
  const sorted = inOrder(ps);
  // The adjusted chance per distinct chance: equal chances share the one of the highest rank among them, which comes first here.
  const of = new Map<number, number>();
  let running = 1;
  for (let k = m; k >= 1; k--) {
    running = Math.min(running, sorted[k - 1] * (m / k));
    if (!of.has(sorted[k - 1])) of.set(sorted[k - 1], running);
  }
  return ps.map((p) => of.get(unit(p))!);
}

/** Which of the chances `ps` are reported when the chance of reporting even one pair that is only luck has to stay at or below
 * `alpha` (Holm's step-down rule), whatever the other pairs show: the smallest is held to alpha ÷ m, the next to
 * alpha ÷ (m − 1), and so on up to the first that does not get under its bar. For a list every entry of which is read as a
 * finding of its own (the Correlation matrix). In the order of `ps`. */
export function holm(ps: readonly number[], alpha: number): boolean[] {
  if (!(alpha > 0 && alpha <= 1)) throw new RangeError("The rate must be above 0 and at most 1.");
  const m = ps.length;
  const order = ps.map((p, i) => ({ p: unit(p), i })).sort((x, y) => x.p - y.p);
  const out: boolean[] = ps.map(() => false);
  for (let k = 0; k < m && order[k].p <= alpha / (m - k); k++) out[order[k].i] = true;
  return out;
}
