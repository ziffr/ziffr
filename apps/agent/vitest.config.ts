import { defineConfig } from "vitest/config";

// The Sales Agent's tests: none needs the network or a key (the model is a stub).
export default defineConfig({ test: { globals: true, include: ["test/**/*.test.ts"] } });
