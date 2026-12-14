// Seeded operation sequences against the real database through the core (spec 0110 "How we prove it", ticket H1;
// GLOSSARY: Period Figure, In-period Aggregation, Undo, Correction, Lock). Today's path: the four In-period Aggregations, with
// values sent, undone, locked out and decided as Corrections. After every step the stored figure must equal the
// model's (test/period-figure-harness.ts). The Raw Records path comes later behind the same `FigureAdapter`.
// The nightly soak (period-figure-soak.soak.ts) runs the same path with many more and longer sequences.
//
// PERIOD_FIGURE_RUNS sets the number of sequences (default 200; the nightly run raises it); PERIOD_FIGURE_SEED replays a
// failure: PERIOD_FIGURE_SEED=<seed it printed> PERIOD_FIGURE_RUNS=1.
import { describe, expect, it } from "vitest";
import { fixture, todaysPath } from "./test/period-figure-path";
import { generateOps, PeriodModel, sequenceRun } from "./test/period-figure-harness";

describe("Period Figure sequences on today's In-period Aggregations", () => {
  const { runs, seed } = sequenceRun();
  // The seed of this run, so that a pull request or a log can name it.
  console.info(`period-figure sequences: PERIOD_FIGURE_SEED=${seed} PERIOD_FIGURE_RUNS=${runs}`);

  it(`keeps the stored figure equal to the model's after every step (${runs} sequences)`, { timeout: 30 * 60_000 }, async () => {
    const fx = await fixture();
    for (let i = 0; i < runs; i++) {
      const sequenceSeed = seed + i;
      const { rule, ops } = generateOps(sequenceSeed);
      const model = new PeriodModel(rule);
      const path = await todaysPath(fx, rule);
      const said: string[] = [];
      for (const op of ops) {
        const expected = model.apply(op);
        const got = await path.apply(op);
        said.push(`${JSON.stringify(op)} -> ${got}`);
        const where = `rule ${rule}, replay with PERIOD_FIGURE_SEED=${sequenceSeed} PERIOD_FIGURE_RUNS=1\n${said.join("\n")}`;
        expect(got, `outcome: ${where}`).toBe(expected);
        expect(await path.figure(), `figure: ${where}`).toBe(model.figure());
      }
    }
  });
});
