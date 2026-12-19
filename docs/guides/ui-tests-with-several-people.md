# UI tests with several people

The tests in `apps/web/e2e` open the running app in a real browser engine, once for each person, and check what one person does is seen by another. They run on Chromium and on WebKit (the engine of Safari). Real Safari is not tested.

## Safety rule

The tests only run against an app and a database on your own machine. They refuse any other address, and there is no switch to allow one. Never point them at a live server.

## Run them

Start the app on a local Supabase stack (`pnpm stack`, then `pnpm dev`), then, in `apps/web`:

```sh skip="needs a running local stack"
export SUPABASE_URL=<API address of the local stack>
export SUPABASE_ANON_KEY=<its anon key>
export SUPABASE_SERVICE_ROLE_KEY=<its service key>
ZIFFR_TEST_URL=http://localhost:3000 pnpm test:e2e <area>
```

Without the three variables the tests read `supabase status` (set `ZIFFR_STACK_WORKDIR` for another stack's folder). The first visit of every page in `next dev` compiles it, so a first run is slow.

- One area: `pnpm test:e2e questions-and-tasks`, or by tag: `pnpm test:e2e --grep @questions-and-tasks`.
- One browser: `--project=chromium`, `--project=webkit`, or `--project=mixed` (chromium, with the member in WebKit).
- Watch it: add `--headed`. Keep the Workspace afterwards: `ZIFFR_E2E_KEEP=1`.
- List the areas and tests: `pnpm test:e2e:list`.
- For a program to read the result: `--reporter=json` (or `list`). On a failure the screenshot of each person and, after a retry (`--retries=1`), the trace are in `apps/web/test-results-e2e/<test>/` (`trace-<person>.zip`, open with `npx playwright show-trace`).

## Areas

Each area is one file `apps/web/e2e/<area>.spec.ts`, independent of every other and runnable alone.

| Area | Command | State |
| --- | --- | --- |
| questions-and-tasks | `pnpm test:e2e questions-and-tasks` | ready |
| sharing-visibility | `pnpm test:e2e sharing-visibility` | ready |
| record-values | `pnpm test:e2e record-values` | ready |
| roles | `pnpm test:e2e roles` | ready |
| menus-on-screen | `pnpm test:e2e menus-on-screen --project=chromium` | ready |
| paste-values | `pnpm test:e2e paste-values` | planned |
| upload-sheet | `pnpm test:e2e upload-sheet` | planned |
| download-sheet | `pnpm test:e2e download-sheet` | planned |
| comms-preferences | `pnpm test:e2e comms-preferences` | planned |
| messages | `pnpm test:e2e messages` | planned |
| add-metric-to-dashboards | `pnpm test:e2e add-metric-to-dashboards` | planned |
| create-several-metrics | `pnpm test:e2e create-several-metrics` | planned |
| widgets-add-remove-metrics | `pnpm test:e2e widgets-add-remove-metrics` | planned |
| freeze-dashboard | `pnpm test:e2e freeze-dashboard` | planned |
| view-links | `pnpm test:e2e view-links` | planned |
| themes | `pnpm test:e2e themes` | planned |

To run every ready area one after another and report: run each command, note passed or failed, and for a failure give the folder under `apps/web/test-results-e2e/`.

## Menus on screen

`menus-on-screen` opens every menu, popover, dropdown and dialog trigger of a dashboard, the Metrics list, a Metric, the Dashboards list, a Deck and a Snapshot (and the presenter views at 1920x1080), and the ask-and-assign box of a chart point, at 1280x800, 900x700, 390x844 and 320x640, light and dark. Each opened panel must lie inside the window, not be covered or clipped, not scroll the page sideways, and on a phone have items of 44 px. Triggers are found on the page, so a new menu is walked without a change to the test. Screenshots `<screen>-<menu>-<size>-<theme>.png` are in `apps/web/test-results-e2e/<test>/`. A defect that is known is listed in `FIXME` in the spec with its reason, and the run fails when it measures clean, so the line is removed.

## How people work

Every test gets its own Workspace "E2E run <id>" with three people made for it: `admin` (Ada Admin), `member` (Mia Member, a Submitter of the Metric "Visits <id>") and `guest` (Gus Guest, with nothing shared). The Workspace is removed after the test, and a Workspace left by a crashed run is removed at the start of the next one (it would otherwise break the core's database tests on the same stack).

A person is signed in with a password the harness sets through the local stack's admin interface, then a normal session cookie. The app has no test-only sign-in route.

Use the `people` fixture:

```ts skip="a fragment of a test, needs the harness"
test("…", async ({ people }) => {
  const { admin, member, guest } = people;   // three Pages, three isolated contexts
  const m = await people.metric("Revenue " + people.world.run);   // made directly in the database
  await people.share(m, "guest");            // or people.unshare(m, "guest")
});
```

Make what is not under test with `people.metric`, `share` and `unshare`; do what is under test through the screen, with role and text locators and web-first `expect` (no sleeps). Use `eventually(page, check)` from `e2e/support/ui.ts` when one person must see what another did after a reload.

The `browsers` option puts a person in an engine: `test.use({ browsers: { member: "webkit" } })`, as the `mixed` project does.

## Add a scenario

1. Make `apps/web/e2e/<area>.spec.ts` with a header comment naming the glossary terms, and `test.describe("…", { tag: "@<area>" }, …)`.
2. Use only the `people` fixture and unique names (`people.world.run`).
3. Run it alone on `chromium`, `webkit` and `mixed`.
4. Add the area to the table above. A known product bug is written as `test.fail(…)` with a comment, so the run turns red the day it is fixed.
