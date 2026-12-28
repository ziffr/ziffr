import { defineConfig } from "vitest/config";

// The stack helper's tests. The one against a real n8n (test/n8n.test.ts) runs only when STACK_HELPER_TEST_N8N_URL and
// STACK_HELPER_TEST_N8N_KEY name a throw-away n8n.
export default defineConfig({ test: { globals: true, include: ["src/**/*.test.ts", "test/**/*.test.ts"], passWithNoTests: true } });
