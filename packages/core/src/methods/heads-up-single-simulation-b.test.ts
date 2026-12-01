// The false-discovery simulation of the Heads-ups about one Metric, part: noise that follows its own past (spec 0041, ticket 15; see test/reference/heads-up-single-sim.ts).
// Several files so that the runs go in parallel: 150 Metrics where nothing happens must give none of the three kinds in at least 99 of 100 runs.
// Not run by the mutation testing: it takes minutes and tests no line on its own.
import { describe, expect, it } from "vitest";
import { FULL, nothingHappens, RUNS, SCENARIOS } from "../test/reference/heads-up-single-sim";

describe(`150 Metrics where nothing happens (${RUNS} runs of each kind, seeded)`, () => {
  it.each(Object.entries(SCENARIOS).filter(([name]) => name === 'autocorrelated noise'))("%s: no Heads-up of these kinds in at least 99 of 100 runs", (_, families) => {
    const { withAny, seen } = nothingHappens(families);
    expect(withAny, seen.join(" | ")).toBeLessThanOrEqual(FULL ? 1 : 0);
  }, 280_000);
});

