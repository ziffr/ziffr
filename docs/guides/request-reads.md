# Reads per request

One page load must not read the same row again and again. A layout, the app frame and the page each need the Workspace's year start, time zone, look or the person's role; read one column at a time, a single load of a Metric made over a hundred round trips (the database time was small, the trips were not). The rule is AGENTS.md rule 10a.

## What to do

- **Cache what a layout and a page may both call.** Wrap a loader that takes no arguments, or one whose arguments are the same on every call, in React `cache()` in `apps/web/src/lib` (see `getYearStart` in `data.ts`). It reads once per render and never longer: not across requests, not across people.
- **Read a row once, with all the columns.** The Workspace's settings come from `workspaceSettingsOf`, a person's role and Home from `membershipOf`, their display choices from `profileSettingsOf` (all in `packages/core/src/workspace-row.ts`). A small reader such as `yearStartOf` takes its value from that one row. Add a column to the row instead of a new query for it.
- **A change makes the row read again.** Whatever updates one of these columns calls `settingsChanged()` afterwards, so the page drawn after a server action does not show the old value.
- **Every Metric of a Workspace is read once per render.** `getMetrics` (`packages/core/src/workspace-data.ts`) keeps the list for the request, because one page asks for it from many operations and it is large in a Workspace with thousands of Metrics. It holds what the Workspace has, not what a person may see; callers still decide that with `visibleMetricIds`. Where you need a few Metrics only, use `getOrdinaryMetrics` with `ids`.
- **Who sees what is read once per render too.** Shares, Groups, Tokens and the Workspace's people, which every sight check needs, are kept for the request by the functions that read them (`memoised` in `packages/core/src/workspace-row.ts`). So a page may ask what each of fifty people sees and the database is asked once. The rules are worked out for every person as before: only the rows are shared, never an answer. A write never takes a kept row: its checks read the database.
- **Start independent reads together** with `Promise.all`, not one after another.
- **Never cache state that other processes change** (trial end, limits, keys) this way; those readers stay as they are.

## The checks

`pnpm precheck` runs `scripts/request-reads.mjs`: an exported async function in `apps/web/src/lib` that calls `currentWorkspaceId()` or `currentActor()` must be wrapped in `cache(` or carry a comment `// uncached: <why>` on its line or the line above (it takes different arguments each call, or it changes data). The allowance in `scripts/request-reads-allow.json` is empty and may only stay so.

`scripts/page-reads.mjs` counts how often Home, the Metric list, a Metric page, the dashboards list and a dashboard ask the database, and fails when one asks more often than its limit. One read is left out: the server reading all stored Installation Settings again because its copy is a few seconds old, which falls to whichever page load comes first. CI runs it on the built app with the demo's data. To run it yourself, start the built app and the check with the same file; `--most` lists what each page asks for most:

```sh skip="needs the built app and a database, in two terminals"
export ZIFFR_PAGE_READS_FILE=/tmp/page-reads.jsonl
NODE_OPTIONS="--import $PWD/scripts/page-reads-counter.mjs" pnpm --filter @ziffr/web start   # in one terminal
node scripts/page-reads.mjs --most                                                           # in another
```

Raise a limit only when the page shows something new that needs its own read. A number that grows with the Metrics or the people is a loop to batch.
