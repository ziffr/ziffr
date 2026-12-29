import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The web app's tests that need no database (the API description, its reference page, Previews). Database tests have their
// own config, vitest.db.config.ts.
// Tests read the Help panel's search index, which is built and not committed. It is made here too, because
// `vitest` run directly (scripts/bookkeeping-tests.sh) skips package.json's `pretest`.
execFileSync(process.execPath, [fileURLToPath(new URL("./scripts/help-index.mjs", import.meta.url))], { stdio: "inherit" });

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Component tests (*.test.tsx) render to a string on the server: no browser needed.
  esbuild: { jsx: "automatic" },
  // Tests never reach the real Marketplace (spec 0070).
  test: { env: { ZIFFR_MARKETPLACE_DEFAULT: "off" }, setupFiles: ["src/test/register-paid-analyses.ts"], include: ["src/**/*.test.ts", "src/**/*.test.tsx"], exclude: ["src/**/*.db.test.ts", "src/**/*.browser.test.ts", "node_modules/**"] },
});
