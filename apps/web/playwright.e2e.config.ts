// UI tests with several people (docs/guides/ui-tests-with-several-people.md): one test opens a browser context per person,
// each signed in, so what one does is seen by the other. Chromium and WebKit (Safari's engine; real Safari is not tested).
// It runs against an app and a Supabase stack that are already up and LOCAL, never a live server:
// `ZIFFR_TEST_URL=http://localhost:3000 pnpm --filter @ziffr/web test:e2e`
import { defineConfig } from "@playwright/test";
import type { E2eOptions } from "./e2e/fixtures";

export default defineConfig<E2eOptions>({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  outputDir: "./test-results-e2e",
  globalSetup: "./e2e/global-setup.ts",
  // Tests make their own uniquely named Metrics, so they may run side by side; two workers keep a shared laptop usable.
  fullyParallel: true,
  workers: process.env.CI ? 2 : 2,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  // A dev server compiles each page on its first visit (slow); a production build answers at once. The limits allow the first.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // list for people, json for a program (`e2e-report/results.json`), html to browse (`e2e-report/html`); all gitignored.
  reporter: [
    ["list"],
    ["json", { outputFile: "e2e-report/results.json" }],
    ["html", { outputFolder: "e2e-report/html", open: "never" }],
    ...(process.env.CI ? ([["github"]] as const) : []),
  ],
  use: {
    baseURL: process.env.ZIFFR_TEST_URL ?? "http://localhost:3000",
    viewport: { width: 1280, height: 800 },
    locale: "en-US",
    timezoneId: "UTC",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    // Playwright's own screenshot of its default `page`; the people's screens are saved by the `people` fixture (the `shot` helper in e2e/fixtures.ts).
    screenshot: "on",
    // The people's contexts are made by the `people` fixture, which keeps a trace of each from the first retry on (same rule).
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
    // The mixed project puts the admin in Chromium and the member in WebKit: what one does must show up in the other engine.
    { name: "mixed", use: { browserName: "chromium", browsers: { member: "webkit" } } },
  ],
});
