import { defineConfig } from "vitest/config";

// The drive evals alone (spec 0134): a real model, billed, but no app and no database.
export default defineConfig({ test: { include: ["evals/drive.eval.ts"], testTimeout: 20 * 60_000 } });
