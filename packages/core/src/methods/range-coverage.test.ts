// A range called four in five holds about four in five (#2498: about 9 in 10 on heavy tails; #2538: about 9 in 10 on a trend, a season and heavy tails).
// The next value lands inside the range `bestForecast` states, on 300 seeded series of each kind, at 1 and 3 periods ahead, 36 values seen. The bounds
// are the nightly's (nightly/sim.ts coverageBand: 80 % within 3 standard errors, at least 8 points at full size), a little narrower here:
// the range this replaced held 90 in 100 on a trend and heavy tails and 70 in 100 on a random walk, and fails both.
import { describe, expect, it } from "vitest";
import { drawsOf, KINDS, monthly } from "../nightly/sim";
import { bestForecast, withTakeawayBand } from "./forecast-choice";

const RUNS = 300;
const LOW = 0.74;
const HIGH = 0.87;
const round = (v: number) => Math.round(v * 100) / 100;
const kinds = [
  { name: "a straight trend with noise", make: (n: number, d: ReturnType<typeof drawsOf>) => Array.from({ length: n }, (_, k) => round(100 + 0.6 * k + 3 * d.z())) },
  { name: "a trend with heavy tails (t, 3 df)", make: (n: number, d: ReturnType<typeof drawsOf>) => Array.from({ length: n }, (_, k) => round(100 + 0.6 * k + 3 * d.t3())) },
  { name: "a trend with outliers (5 in 100 are 25 off)", make: (n: number, d: ReturnType<typeof drawsOf>) => Array.from({ length: n }, (_, k) => round(100 + 0.6 * k + 3 * d.z() + (d.u() < 0.05 ? (d.u() < 0.5 ? -25 : 25) : 0))) },
  KINDS.find((k) => k.name === "random walk")!,
  KINDS.find((k) => k.name === "carry-over 0.8")!,
];

describe("the range of a forecast holds as often as it says", () => {
  for (const kind of kinds) {
    it(`${kind.name}: 1 and 3 periods ahead, 36 values seen, ${RUNS} series each, in ${LOW} to ${HIGH}`, () => {
      const seen = [0, 0];
      let counted = 0;
      for (let i = 0; i < RUNS; i++) {
        const values = kind.make(39, drawsOf(900_000 + i * 7919));
        const best = bestForecast(monthly(values.slice(0, 36)), "month", 12, { horizon: 3 });
        if (!best) continue;
        counted++;
        const band = withTakeawayBand(best.points);
        [1, 3].forEach((h, j) => { if (values[35 + h] >= band[h - 1].lo && values[35 + h] <= band[h - 1].hi) seen[j]++; });
      }
      expect(counted).toBe(RUNS);
      for (const share of seen.map((s) => s / counted)) {
        expect(share).toBeGreaterThanOrEqual(LOW);
        expect(share).toBeLessThanOrEqual(HIGH);
      }
    });
  }
});
