// Mutation testing of the calculation modules (spec 0022, Testing Decisions; docs/guides/calculation-tests.md):
// Stryker changes the code on purpose (a `<` into `<=`, a `+` into `-`) and runs the tests that cover the change;
// a change no test notices is a gap in the tests. The modules are the ones coverage holds to 100 %
// (calculation-modules.json). `pnpm --filter @ziffr/core test:mutation` runs all of them, as the nightly run and the
// release do, and keeps the results (`--incremental --force`) for later runs to start from.
import { readFileSync } from "node:fs";

const modules = JSON.parse(readFileSync(new URL("./calculation-modules.json", import.meta.url), "utf8"));

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.mutation.config.ts" },
  // MUTATION_PART, set by the nightly run for a module split over several jobs, adds the checker that picks this job's mutants.
  plugins: ["@stryker-mutator/vitest-runner", ...(process.env.MUTATION_PART ? ["./mutation-part-checker.mjs"] : [])],
  checkers: process.env.MUTATION_PART ? ["part"] : [],
  mutate: modules,
  // Only the tests that run a mutant's line run for it.
  coverageAnalysis: "perTest",
  // Code that runs once when a module loads (tables, constants) is covered by every test; leave it out.
  ignoreStatic: true,
  // The score the calculation modules must keep (spec 0022): a run below it fails. The nightly run mutates one module
  // per job (MUTATION_SHARD): a job does not fail on its own score, mutation-merge.mjs holds the 95 % of all of them.
  thresholds: { high: 98, low: 95, break: process.env.MUTATION_SHARD ? null : 95 },
  reporters: ["clear-text", "progress", "json"],
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  // What each mutant did, for the next run with --incremental: a pull request's run starts from the nightly one's.
  incrementalFile: "reports/stryker-incremental.json",
  tempDirName: ".stryker-tmp",
  cleanTempDir: "always",
  timeoutMS: 60_000,
  // How many test processes run at once. Stryker's default, one per core less one, left a 4-core GitHub runner no
  // headroom: it stopped answering an hour into the release of 0.10.0. The workflows set 2; a laptop keeps the default.
  ...(process.env.STRYKER_CONCURRENCY ? { concurrency: Number(process.env.STRYKER_CONCURRENCY) } : {}),
  // The first run of every test, before any mutant, runs in one process: about 25 minutes on a CI runner with every
  // module mutated, and more than 45 once the tests had grown (#2502). A run of one module needs less.
  dryRunTimeoutMinutes: 90,
};
