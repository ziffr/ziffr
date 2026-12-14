import { defineConfig } from "vitest/config";
import "./src/test/serial-files";

// The nightly soak of the Period Figure (spec 0110 ticket H4, docs/guides/how-we-know-the-numbers-are-right.md): the model against the
// real database with many long sequences. Same database setup as vitest.db.config.ts, but its files end in `.soak.ts`, not `.test.ts`,
// so no pull request run picks them up: `pnpm --filter @ziffr/core test:soak` (needs local Supabase; .github/workflows/soak-nightly.yml).
export default defineConfig({
  test: { globals: true, include: ["src/**/*.soak.ts"], globalSetup: ["src/test/db-ready.ts"], setupFiles: ["src/test/db-env.ts"], fileParallelism: false, testTimeout: 3_600_000, hookTimeout: 600_000 },
});
