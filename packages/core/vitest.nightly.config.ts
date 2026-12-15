import { defineConfig } from "vitest/config";

// The nightly checks of the Methods on data they were not made for (src/nightly, docs/guides/how-we-know-the-numbers-are-right.md).
// Their files end in `.nightly.ts`, not `.test.ts`, so the pull requests' runs never pick them up: `pnpm --filter @ziffr/core test:nightly`.
export default defineConfig({
  test: { globals: true, include: ["src/nightly/**/*.nightly.ts"], setupFiles: ["src/test/register-paid-analyses.ts"], testTimeout: 3_600_000, hookTimeout: 3_600_000 },
});
