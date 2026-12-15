import { defineConfig } from "vitest/config";
import "./src/test/serial-files";
import { shardByTime } from "./src/test/shard-by-time";

// Core operations against a real Postgres with the migrations applied (spec 0001, testing decisions). Needs local
// Supabase running (`supabase start`); the address and key come from `supabase status` unless already set.
export default defineConfig({ test: { globals: true, include: ["src/**/*.db.test.ts", "../../ee/*/src/**/*.db.test.ts"], globalSetup: ["src/test/db-ready.ts"], setupFiles: ["src/test/db-env.ts", "src/test/register-paid-analyses.ts"], fileParallelism: false, testTimeout: 60_000, sequence: { sequencer: shardByTime("database") } } });
