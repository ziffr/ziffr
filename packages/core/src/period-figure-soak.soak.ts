// The nightly soak of the Period Figure (spec 0110 "How we prove it", ticket H4; GLOSSARY: Period Figure, In-period Aggregation):
// the model of test/period-figure-harness.ts against the real database through the core, with far more and longer sequences
// than a pull request may take. The seed comes from the date (a new one each night) and is printed, so any night can be
// replayed; the run stops when the sequences are done or the time is used, whichever is first. The first sequence that
// differs from the model is shrunk to a short one and reported with the seed.
//
//   SOAK_SEED=<n>     the seed of the first sequence (the failing sequence's own seed replays it with SOAK_RUNS=1); default: from today's date
//   SOAK_RUNS=<n>     the most sequences (default 3000)
//   SOAK_MINUTES=<n>  the time the sequences may take (default 12)
//   SOAK_STEPS=<min>-<max>  steps per sequence (default 20-60; a pull request's run does 4-14)
// Run: ZIFFR_SECRETS_KEY=... pnpm --filter @ziffr/core test:soak (as the job does, with a secrets key like CI, so values are sealed).
import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fixture, todaysPath, type Fixture } from "./test/period-figure-path";
import { generateOps, PeriodModel, shrinkOps, type Op } from "./test/period-figure-harness";
import type { SubmissionRule } from "./types";

/** A new seed each night: the date as yyyymmdd times 10,000, so the nights' sequence seeds (seed + index) never meet. */
function nightSeed(now = new Date()): number {
  return Number(now.toISOString().slice(0, 10).replaceAll("-", "")) * 10_000;
}

const asked = process.env.SOAK_SEED ? Number(process.env.SOAK_SEED) : NaN;
const seed = Number.isInteger(asked) ? asked : nightSeed();
const runs = Number(process.env.SOAK_RUNS) || 3000;
const minutes = Number(process.env.SOAK_MINUTES) || 12;
const [minSteps, maxSteps] = (process.env.SOAK_STEPS ?? "20-60").split("-").map(Number);
const steps = { min: minSteps || 20, max: Math.max(minSteps || 20, maxSteps || 60) };

// One made-up Submitter sends every sequence's values, far more in a night than a person's daily limit (value-admission.ts): raise it for this run.
process.env.ZIFFR_LIMIT_VALUES_PER_PERSON_PER_DAY ??= "1000000";
process.env.ZIFFR_LIMIT_VALUES_PER_WORKSPACE_PER_DAY ??= "1000000";

/** Runs the steps on a fresh Metric and says where the stored figure first differs from the model, or null when it never does. */
async function firstDifference(fx: Fixture, rule: SubmissionRule, ops: readonly Op[]): Promise<string | null> {
  const model = new PeriodModel(rule);
  const path = await todaysPath(fx, rule);
  const said: string[] = [];
  for (const op of ops) {
    const expected = model.apply(op);
    const got = await path.apply(op);
    said.push(`${JSON.stringify(op)} -> ${got}`);
    const figure = await path.figure();
    if (got !== expected) return `outcome ${got}, the model says ${expected}\n${said.join("\n")}`;
    if (figure !== model.figure()) return `figure ${figure}, the model says ${model.figure()}\n${said.join("\n")}`;
  }
  return null;
}

describe("Period Figure soak", () => {
  const line = `period-figure soak: SOAK_SEED=${seed} SOAK_RUNS=${runs} SOAK_MINUTES=${minutes} SOAK_STEPS=${steps.min}-${steps.max} secrets-key=${Boolean(process.env.ZIFFR_SECRETS_KEY)}`;
  console.info(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);

  it(`keeps the stored figure equal to the model's after every step (up to ${runs} sequences, ${minutes} minutes)`, async () => {
    const fx = await fixture();
    const until = Date.now() + minutes * 60_000;
    let done = 0;
    for (let i = 0; i < runs && Date.now() < until; i++, done++) {
      const sequenceSeed = seed + i;
      const { rule, ops } = generateOps(sequenceSeed, steps);
      const found = await firstDifference(fx, rule, ops);
      if (found === null) continue;
      const short = await shrinkOps(ops, async (rest) => (await firstDifference(fx, rule, rest)) !== null);
      const why = (await firstDifference(fx, rule, short)) ?? found;
      const report = `soak failed: rule ${rule}, sequence seed ${sequenceSeed} (night seed ${seed}, sequence ${i})\nReplay: SOAK_SEED=${sequenceSeed} SOAK_RUNS=1 pnpm --filter @ziffr/core test:soak\nShrunk from ${ops.length} to ${short.length} steps: ${JSON.stringify(short)}\n${why}`;
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
      expect.fail(report);
    }
    const ended = `period-figure soak: ${done} sequences from seed ${seed} agree with the model`;
    console.info(ended);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${ended}\n`);
    expect(done).toBeGreaterThan(0);
  });
});
