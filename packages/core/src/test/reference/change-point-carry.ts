// Reference for the change point's allowance for carry-over (issue 2497; GLOSSARY: Analysis, Takeaway). It works the first autocorrelation of the
// misses out again from the lines `referenceLine` solves by Cramer's rule, on exact fractions, and decides the chance rule on the periods the
// series is worth, written out as the rule is stated in docs/guides/methods.md (it shares nothing with src/methods/ but types):
//   ρ = 0.8 · ρ(one line through everything) + 0.2 · ρ(the two lines of the best date), kept between 0 and 1;
//   the n − 4 periods the lines leave free are worth (n − 4) · (1 − ρ) ÷ (1 + ρ);
//   a change is found when it clears the plain chance rule AND ln(SSE₀ ÷ SSE₁) · (that worth) > 2 · ln(20 · dates tried).
import { fraction, minus, nearestDoubleOf, plus, ZERO, type Exact } from "./exact";
import { referenceChange, referenceLine } from "./before-after";

const times = (a: Exact, b: Exact) => fraction(a.num * b.num, a.den * b.den);

/** r₁ of misses given with their place in the calendar: Σ eₜ·eₜ₊₁ (pairs one place apart only) ÷ Σ eₜ², the double nearest the exact value; 0 with no misses at all. */
function firstAutocorrelation(x: readonly number[], miss: readonly Exact[]): number {
  let [along, all] = [ZERO, ZERO];
  miss.forEach((e, i) => {
    all = plus(all, times(e, e));
    if (i > 0 && x[i] - x[i - 1] === 1) along = plus(along, times(miss[i - 1], e));
  });
  return all.num === 0n ? 0 : nearestDoubleOf(fraction(along.num * all.den, along.den * all.num));
}

const residuals = (x: readonly number[], y: readonly Exact[], line: { intercept: Exact; slope: Exact }) => x.map((v, i) => minus(y[i], plus(line.intercept, times(line.slope, fraction(BigInt(v), 1n)))));

/** The carry-over the change point allows for (0 to 1), the periods it makes the series worth and whether the date is found once that is allowed for, for the series and `referenceChange` of it. */
export function referenceCarry(x: readonly number[], y: readonly Exact[]) {
  const change = referenceChange(x, y);
  const [k, n] = [change.index, change.n];
  const oneLine = firstAutocorrelation(x, residuals(x, y, referenceLine(x, y)));
  const twoLines = firstAutocorrelation(x, [...residuals(x.slice(0, k), y.slice(0, k), change.left), ...residuals(x.slice(k), y.slice(k), change.right)]);
  const carry = Math.min(1, Math.max(0, 0.8 * oneLine + 0.2 * twoLines));
  const effective = 4 + ((n - 4) * (1 - carry)) / (1 + carry);
  // Where nothing carries over the plain rule stands as it is; otherwise the gain, in logs, must also beat the bar on the periods worth.
  const kept = change.sse0.num === 0n ? 1 : nearestDoubleOf(fraction(change.sse1.num * change.sse0.den, change.sse1.den * change.sse0.num));
  const gain = -Math.log(kept) * (effective - 4);
  return { carry, effective, found: change.found && (carry === 0 || gain > 2 * Math.log(20 * change.tries)), plain: change.found };
}
