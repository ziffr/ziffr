// The false-discovery simulation of the Heads-ups (spec 0041, Testing Decisions; ticket 13): 150 Metrics that have nothing to do
// with one another must give no "moving together" Heads-up in at least 99 of 100 runs, whatever they are made of: independent
// noise, trends and random walks, or noise that follows its own past (autoregressive noise, moving averages, a 12-month moving
// average among them), and none "stopped" either; a planted pair that moves together, at a delay of 0 or 2 periods either way, must
// be found; and a planted pair that stops must be found stopping, while one that carries on must not be. Seeded: the same runs
// every time. It is a test of the whole path (the scan, the effective count, the chances, the correction, the words); the pieces
// have their own tests. The planted pairs are in heads-up-pair-simulation.test.ts. Not run by the mutation testing: it takes
// minutes and tests no line on its own.
import { describe, expect, it } from "vitest";
import { FAMILIES, FULL, headsUpsFor, metricsOf, normalsOf, RUNS, SCENARIOS } from "../test/reference/heads-up-pair-sim";

describe(`150 Metrics that have nothing to do with one another (${RUNS} runs of each kind, seeded)`, () => {
  it.each(Object.entries(SCENARIOS))("%s: no Heads-up of either kind in at least 99 of 100 runs", (_, families) => {
    let withAny = 0;
    const seen: string[] = [];
    for (let run = 0; run < RUNS; run++) {
      const z = normalsOf(7000 + run);
      const n = 36 + (run % 4) * 12;
      const series = new Map(metricsOf(150).map((m) => [m.id, FAMILIES[families[(m.id + run) % families.length]](n, z)]));
      const { ups } = headsUpsFor(series, n);
      if (ups.length > 0) {
        withAny++;
        seen.push(`run ${run}: ${ups.map((u) => `${u.kind} ${u.metrics}`).join("; ")}`);
      }
    }
    expect(withAny, seen.join(" | ")).toBeLessThanOrEqual(FULL ? 1 : 0);
  }, 280_000);
});
