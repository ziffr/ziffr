// The one chance count of the correlation-type Methods (GLOSSARY: Takeaway; issue 2488): two Metrics that follow their own past are
// worth fewer independent periods, and rank, partial and lagged correlation and the fit say so as plain correlation does. The false-claim
// rates are in takeaways/chance-rule-simulation.test.ts; this holds the single cases, worked by hand.
import { describe, expect, it } from "vitest";
import { autocorrelations, chanceCount, effectiveCount, ranksOf } from "../effective-count";

// Two Metrics that both climb for three years with a little wobble: they "move together" only because both climb.
const climb = Array.from({ length: 36 }, (_, i) => 100 + 3 * i + (i % 3));
const climb2 = Array.from({ length: 36 }, (_, i) => 50 + 2 * i + (i % 2));

describe("the chance count", () => {
  it("is the effective count over the first third of the delays", () => {
    const [x, y] = [climb, climb2];
    expect(chanceCount(x, y)).toBe(effectiveCount(36, autocorrelations(x, 12), autocorrelations(y, 12)));
    // Two climbing Metrics are worth very few independent months (Bartlett: 36 ÷ (1 + 2 · Σρxρy), the sum about 12 here).
    expect(chanceCount(x, y)).toBeLessThan(6);
  });
  it("is the number of pairs where the Metrics do not follow their own past, and never more", () => {
    // Alternating values have an autocorrelation of −1 at odd delays: the products of the two series' are positive at odd delays and
    // equal at even ones, so a sum can only be at most n; a mixed sum below 0 is not used to claim more than n.
    const alt = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? 1 : -1));
    const lag = Array.from({ length: 12 }, (_, i) => (i % 3 === 0 ? 1 : 0));
    expect(chanceCount(alt, lag)).toBeLessThanOrEqual(12);
    expect(chanceCount([3, 1, 2], [1, 2, 3])).toBe(3);
  });
  it("counts at most the shorter list's length", () => {
    expect(chanceCount(climb, climb2.slice(0, 12))).toBeLessThanOrEqual(12);
  });
  it("ranks a list with ties at the mean of the ranks they cover", () => {
    expect(ranksOf([10, 30, 20, 20])).toEqual([1, 4, 2.5, 2.5]);
    expect(ranksOf([5, 5, 5])).toEqual([2, 2, 2]);
    expect(ranksOf([])).toEqual([]);
    expect(ranksOf([-1, -3, -2])).toEqual([3, 1, 2]);
  });
});
