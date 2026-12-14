import { defineConfig } from "vitest/config";

// The Showcase kit's tests: the format's checks, the example folder and the command, with nothing running.
export default defineConfig({ test: { globals: true, include: ["src/**/*.test.ts"], maxWorkers: 2 } });
