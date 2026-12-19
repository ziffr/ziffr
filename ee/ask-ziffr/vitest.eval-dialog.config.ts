import { defineConfig } from "vitest/config";

// The paid Ask Ziffr dialog run (ticket #3355): billed on the evaluator's own key, so no part of `pnpm test`.
export default defineConfig({ test: { include: ["evals-dialog/**/*.eval.ts"], fileParallelism: false, testTimeout: 30 * 60_000 } });
