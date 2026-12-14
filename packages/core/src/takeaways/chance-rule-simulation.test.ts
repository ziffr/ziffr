// The chance rule of the correlation-type Methods, by simulation (GLOSSARY: Takeaway; issue 2488): rank correlation, partial correlation,
// lagged correlation and the fit's "What moves B?" must put a strength word on two Metrics that have nothing to do with each other in
// about 5 % of the cases, also where the Metrics follow their own past (random walks, month-to-month carry-over of 0.8), at 24 and at 36
// months. Before 2488 they read the chance rule on the raw count of periods and did so for 20 to 52 % of such pairs. White noise must
// stay at about 5 % (the fix must not make the Methods timid), and a real shared driver must still be found "strong" or "moderate".
// The pull-request size (400 pairs a cell, 200 for the planted ones) runs everywhere; the full size (2,000 and 500) runs where
// NUMBERS_RUNS is 1,000 or more (the nightly `numbers` job), as strength-simulation.test.ts does. Seeded: the same answer every time.
// Not run by the mutation testing (it takes a minute and tests no line on its own).
import { describe, expect, it } from "vitest";
import { falseWordRate, METHODS, powerRate } from "../test/reference/chance-simulation";

const FULL = Number(process.env.NUMBERS_RUNS) >= 1000;
const PAIRS = FULL ? 2000 : 400;
const PLANTED = FULL ? 500 : 200;
const SIZES = [24, 36];
/** The most a rate may be for independent Metrics: the rule allows 5 %, and a rate read from a sample scatters (400 pairs: ±1.1 points). */
const CEILING = FULL ? 0.065 : 0.07;

describe(`independent Metrics that follow their own past (${PAIRS} pairs per cell, seeded)`, () => {
  const cells = METHODS.flatMap((m) => ["walk", "ar0.8"].flatMap((family) => SIZES.map((n): [string, string, number] => [m, family, n])));
  it.each(cells)("%s on %s over %i months: a strength word for at most 7 percent of the pairs", (method, family, n) => {
    const rate = falseWordRate(method as (typeof METHODS)[number], family, n, PAIRS);
    expect(rate, `${(100 * rate).toFixed(1)} %`).toBeLessThanOrEqual(CEILING);
  }, 240_000);
});

describe(`white noise stays at about 5 % (${PAIRS} pairs per cell)`, () => {
  const cells = METHODS.flatMap((m) => SIZES.map((n): [string, number] => [m, n]));
  it.each(cells)("%s over %i months: between 2 and 8 percent", (method, n) => {
    const rate = falseWordRate(method as (typeof METHODS)[number], "white", n, PAIRS);
    expect(rate, `${(100 * rate).toFixed(1)} %`).toBeLessThanOrEqual(0.08);
    // Not timid: a rule that said nothing about white noise would also pass the ceiling above.
    expect(rate, `${(100 * rate).toFixed(1)} %`).toBeGreaterThanOrEqual(0.02);
  }, 240_000);
});

describe(`two Metrics with a real shared driver are still found (${PLANTED} pairs per cell)`, () => {
  const cells = METHODS.flatMap((m) => SIZES.map((n): [string, number] => [m, n]));
  it.each(cells)("%s over %i months: strong or moderate in at least 9 of 10 where the driver is white noise", (method, n) => {
    const rate = powerRate(method as (typeof METHODS)[number], "white", n, PLANTED);
    expect(rate, `${(100 * rate).toFixed(1)} %`).toBeGreaterThanOrEqual(0.9);
  }, 240_000);
  it.each(METHODS)("%s over 36 months: strong or moderate in at least 85 percent where the driver carries over 0.8 month to month", (method) => {
    const rate = powerRate(method, "ar0.8", 36, PLANTED);
    expect(rate, `${(100 * rate).toFixed(1)} %`).toBeGreaterThanOrEqual(0.85);
  }, 240_000);
});
