// The package's tests: the tokens' own rules and that the generated files are current.
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { globals: true, include: ["test/**/*.test.ts"] } });
