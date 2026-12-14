// The suggested periods clear the bar (GLOSSARY: Takeaway, Change point; spec 0109, ticket #2598). The "what would help" line says how many more periods would let
// the check see a step; this holds it to its word every night with a new seed: at the number of periods the table suggests, a series with a step of the table's size is
// found in at least 4 of 5 runs (with room for the sampling of the night), for the change point, for Did it work (the closed form) and for a link. The heavy run that
// makes the table is `changePointTable` (test/reference/detectability-simulation.ts); a night that moves a row by a step of 1 is room, by more is a failure.
// To reproduce a night: NIGHTLY_SEED=<seed from the job summary> pnpm --filter @ziffr/core test:nightly.
import { describe, expect, it } from "vitest";
import { BAR_Z, changePointMore, changePointSeenStep, gapSeenStep, linkSeenR } from "../takeaways/detectability";
import { CHANGE_POINT_SEEN_STEP } from "../takeaways/detectability-table";
import { changePointRate, gapSeenRate, linkSeenRate } from "../test/reference/detectability-simulation";
import { report, RUNS, SEED } from "./sim";

const COUNT = Math.max(100, Math.round(RUNS / 4));
// 4 of 5 with the sampling room of `COUNT` runs: three standard errors under 0.8.
const FLOOR = 0.8 - 3 * Math.sqrt((0.8 * 0.2) / COUNT);
const lines: string[] = [];
const note = (what: string, rate: number) => lines.push(`${what}: ${(rate * 100).toFixed(1)} % (floor ${(FLOOR * 100).toFixed(1)} %)`);

describe("the suggested periods clear the bar in at least 4 of 5 runs", () => {
  it("change point: every row of the table at its step", () => {
    for (const [n, step] of CHANGE_POINT_SEEN_STEP) {
      const rate = changePointRate(n, step, COUNT, SEED + n);
      note(`change point, ${n} periods, step ${step}`, rate);
      expect(rate, `change point at ${n} periods and a step of ${step} (seed ${SEED})`).toBeGreaterThanOrEqual(FLOOR - 0.05);
    }
  }, 1_800_000);
  it("change point: after the further periods the line suggests, the clear step shows", () => {
    for (const have of [12, 24, 30]) {
      const n = have + (changePointMore(have) as number);
      const rate = changePointRate(n, changePointSeenStep(n), COUNT, SEED + 7 * n);
      note(`change point, from ${have} the line suggests ${n} periods`, rate);
      expect(rate, `${n} periods suggested from ${have} (seed ${SEED})`).toBeGreaterThanOrEqual(FLOOR - 0.05);
    }
  }, 1_800_000);
  it("Did it work and a link: the closed forms", () => {
    for (const [before, since] of [[12, 3], [24, 6], [36, 12]] as const) {
      const rate = gapSeenRate(before, since, gapSeenStep(before, since)!, COUNT, SEED + before);
      note(`Did it work, ${before} before, ${since} since`, rate);
      expect(rate, `Did it work ${before}/${since} (seed ${SEED})`).toBeGreaterThanOrEqual(FLOOR - 0.03);
    }
    for (const n of [12, 30, 80]) {
      const rate = linkSeenRate(n, linkSeenR(n)!, BAR_Z, COUNT * 4, SEED + n);
      note(`link, ${n} pairs`, rate);
      expect(rate, `link at ${n} pairs (seed ${SEED})`).toBeGreaterThanOrEqual(FLOOR - 0.03);
    }
  }, 600_000);
  it("is written to the job summary", () => report(`### How small a step Ziffr can see (seed ${SEED})\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`));
});
