import { defineConfig } from "vitest/config";
import "./src/test/serial-files";
import { shardByTime } from "./src/test/shard-by-time";

// Core operations against a real Postgres with the migrations applied (spec 0001, testing decisions). Needs local
// Supabase running (`supabase start`); the address and key come from `supabase status` unless already set.
// A database test that fails is run once more (`retry: 1`): these tests share one Postgres and a few depend on timing, so a
// failure that does not come back is noise, not a verdict. The unit tests do not retry. Every retried test that then
// passes is printed as a CI warning by the reporter below, so a weekly review can find and fix them.
// Tests never reach the real Marketplace (spec 0070): off unless a test sets a stand-in of its own.
export default defineConfig({ test: { env: { ZIFFR_MARKETPLACE_DEFAULT: "off" }, retry: 1, reporters: ["default", "./src/test/flaky-reporter.ts"], globals: true, include: ["src/**/*.db.test.ts", "../../ee/*/src/**/*.db.test.ts"], globalSetup: ["src/test/db-ready.ts"], setupFiles: ["src/test/db-env.ts", "src/test/register-paid-analyses.ts", "src/test/db-marketplace-set-up.ts"], fileParallelism: false, testTimeout: 60_000, sequence: { sequencer: shardByTime("database") } } });
