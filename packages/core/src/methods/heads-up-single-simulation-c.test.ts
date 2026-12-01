// The false-discovery simulation of the Heads-ups about one Metric, part: the boundary (spec 0041, ticket 15; see test/reference/heads-up-single-sim.ts).
// Several files so that the runs go in parallel: 150 Metrics where nothing happens must give none of the three kinds in at least 99 of 100 runs.
// Not run by the mutation testing: it takes minutes and tests no line on its own.
import { describe, expect, it } from "vitest";
import { metric } from "../test/fixtures";
import { FAMILIES, FULL, headsUpsFor, normalsOf, RUNS } from "../test/reference/heads-up-single-sim";

describe("150 Metrics whose Target sits exactly at their long-run level (the boundary: where the process is expected to be, met half the time)", () => {
  it("none of these Heads-ups in at least 99 of 100 runs, for noise that follows its own past at 0.3, 0.5, 0.7 and 0.9", () => {
    // The Target is what the process is expected to be at the period read (3 months on): its level plus φ³ of where it now stands off it, so it is met half the time.
    const [level, phi]: [Record<string, number>, Record<string, number>] = [{ white: 100, ar3: 0, ar5: 0, ar7: 0, ar9: 0 }, { white: 0, ar3: 0.3, ar5: 0.5, ar7: 0.7, ar9: 0.9 }];
    const families = Object.keys(level);
    let withAny = 0;
    for (let run = 0; run < RUNS; run++) {
      const z = normalsOf(21000 + run);
      const n = 36 + (run % 4) * 12;
      const family = (id: number) => families[(id + run) % families.length];
      const series = new Map(Array.from({ length: 150 }, (_, i) => [i + 1, FAMILIES[family(i + 1)](n, z)] as const));
      const planted = new Map([...series.keys()].map((id) => [id, metric({ id, name: `Metric ${id}`, period: "month", polarity: "higher", target_min: level[family(id)] + phi[family(id)] ** 3 * (series.get(id)![n - 1] - level[family(id)]), target_max: null })]));
      if (headsUpsFor(series, n, planted).some((u) => u.kind === "target-out-of-reach")) withAny++;
    }
    expect(withAny).toBeLessThanOrEqual(FULL ? 1 : 0);
  }, 280_000);
});
