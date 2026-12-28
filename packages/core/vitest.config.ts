import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { heavyTests } from "./src/test/heavy-tests";
import { shardByTime } from "./src/test/shard-by-time";

// Unit tests of the pure rules; tests against the database (*.db.test.ts) run with vitest.db.config.ts.
// Coverage (spec 0022): every line and branch of the calculation modules runs in a test. Coverage only shows that code
// ran; the references (src/test/reference) show that it is right. The modules are listed once, in
// calculation-modules.json, for coverage and the Calculation Catalogue's test (catalogue.test.ts).
export const CALCULATION_MODULES: string[] = JSON.parse(readFileSync(new URL("./calculation-modules.json", import.meta.url), "utf8"));

export default defineConfig({
  test: {
    globals: true,
    env: { ZIFFR_MARKETPLACE_DEFAULT: "off" },
    include: ["src/**/*.test.ts", "../../ee/hierarchies/src/**/*.test.ts", "../../ee/peer-standing/src/**/*.test.ts", "../../ee/analyses/src/**/*.test.ts", "../../ee/ask-ziffr/src/**/*.test.ts", "../../ee/kit-unlock/src/**/*.test.ts"],
    setupFiles: ["src/test/register-paid-analyses.ts"],
    // A pull request that changed no calculation path sets ZIFFR_SKIP_HEAVY and skips the slow simulations of calculation code
    // (src/test/heavy-tests.ts); main, the nightly run and a pull request that changed such a path run them all.
    exclude: ["src/**/*.db.test.ts", "../../ee/**/*.db.test.ts", "node_modules/**", ...(process.env.ZIFFR_SKIP_HEAVY ? heavyTests() : [])],
    // CI's shards are made by time, not by file count, and start their slowest files first (src/test/shard-by-time.ts).
    // The `numbers` job's full size has times of its own: there the simulations dominate.
    sequence: { sequencer: shardByTime(Number(process.env.NUMBERS_RUNS) >= 1000 ? "full" : "unit", { slowFirst: true }) },
    // The tests against the reference walk many series: more than the default five seconds on a busy machine.
    testTimeout: 300_000,
    coverage: {
      provider: "v8",
      include: [...CALCULATION_MODULES, "src/schedule-calendar.ts"],
      reporter: ["text-summary", "text"],
      // CI runs the unit tests in shards and merges their coverage; a shard sees only part of the tests, so the thresholds
      // are checked on the merged run only (ZIFFR_COVERAGE_SHARD is set on the shards, never on the merge).
      // Without the heavy tests the coverage is not complete, and the calculation code did not change: main checks it.
      thresholds: process.env.ZIFFR_COVERAGE_SHARD || process.env.ZIFFR_SKIP_HEAVY ? {} : { perFile: true, lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
