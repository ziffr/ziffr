# e2e

UI tests with several people, one spec file per area. How to run them and the table of areas: `docs/guides/ui-tests-with-several-people.md`. Local stack only.

Run one area by its tag: `pnpm test:e2e --grep @messages` (areas: messages, comms, metrics, values, dashboards, themes). Screenshots of every person for every test: `apps/web/test-results-e2e/screens/`. Results for a program: `apps/web/e2e-report/results.json`.
