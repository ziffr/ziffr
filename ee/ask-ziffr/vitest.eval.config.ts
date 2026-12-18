import { defineConfig } from "vitest/config";

// The paid Ask Ziffr scenario run (ticket #3276): billed on the evaluator's own key, so no part of `pnpm test`.
export default defineConfig({ test: { include: ["evals/**/*.eval.ts"], fileParallelism: false, testTimeout: 30 * 60_000 } });
