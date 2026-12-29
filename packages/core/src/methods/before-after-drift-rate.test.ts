// Before and after, the rate of wrong claims on a drifting Metric (GLOSSARY: Analysis, Takeaway; issue 2504): see
// before-after-claim-rate.test.ts, which says what is measured.
import { describe, expect, it } from "vitest";
import type { Span } from "../periods";
import { said } from "../test/claim-rate";

// The bar of the issue: at most 7 % false "changed" for a random walk and for carry-over (0.5 and 0.8) too, with 2, 3 and 4 years of history (and the
// shorter weekly and daily cells). Seeded, 1,000 runs a cell.
const DRIFTING_CEILING = 0.07;
const DRIFTING: [Span, number, number][] = [["month", 24, 6], ["month", 24, 12], ["month", 36, 6], ["month", 36, 12], ["month", 48, 6], ["month", 48, 12], ["quarter", 8, 2], ["quarter", 12, 2], ["quarter", 16, 2], ["week", 60, 2], ["week", 104, 6], ["day", 15, 7]];

describe("a drifting Metric with no change is told it changed no more than about 1 time in 14", () => {
  for (const [span, before, after] of DRIFTING) {
    for (const phi of [0.5, 0.8, "walk"] as const) {
      for (const amplitude of [0, 3, 6]) {
        it(`${span}, ${before} values before and ${after} since the date, ${phi === "walk" ? "random walk" : `carry-over ${phi}`}, season of ${amplitude}`, { timeout: 120_000 }, () => {
          expect(said(span, before + after, amplitude, after, 0, phi === "walk" ? 1 : phi)).toBeLessThanOrEqual(DRIFTING_CEILING);
        });
      }
    }
  }
});
