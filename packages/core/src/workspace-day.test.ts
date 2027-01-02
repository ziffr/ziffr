// Guard for the Workspace's day (spec 0077, ticket 1, #1518): a Period is chosen, refused as in the future and read
// from words such as "yesterday" by the day in the Workspace's time zone (`workspaceToday`, or `getToday` in the app),
// never by the day of the machine that runs the code. This reads the source of the core and the app and fails on a new
// place that takes today from the clock. Use the Workspace's day there; only where the machine's day is truly right,
// list the file below with the number of places and why.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const REPO = join(__dirname, "../../..");
const ROOTS = ["packages/core/src", "apps/web/src"];

const NOW = String.raw`(?:new Date\(\)|new Date\(Date\.now\(\)[^)]*\)\)?|\bnow)`;

/** The ways of writing "today by this machine's clock" that have been written here before. */
const FROM_THE_CLOCK = [
  // A Period chosen from the clock.
  /\b(?:periodStart|workingPeriod)\(\s*(?:new Date\(\)|now\b)/g,
  // The clock handed on as "today".
  /\btoday\s*(?:[:=]|\?\?)\s*new Date\(\)(?!\.)/g,
  // The clock's calendar day, written out.
  new RegExp(String.raw`format\(\s*${NOW}\s*,\s*["']yyyy-MM-dd["']\s*\)`, "g"),
  new RegExp(String.raw`\bisoDay\(\s*${NOW}\s*\)`, "g"),
  new RegExp(String.raw`${NOW}\.toISOString\(\)\.(?:slice\(0,\s*10\)|substring\(0,\s*10\)|split\(["']T["']\)\[0\])`, "g"),
];

/** Where the clock's day is right: stamps, file names, expiry dates and limits that are not a day of any Period, the
 * demo's own pretend days, and what only previews or filters on screen. */
const ALLOWED: Record<string, [places: number, why: string]> = {
  "apps/web/src/app/metrics/connect-step.tsx": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "apps/web/src/app/oauth/authorize/page.tsx": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "apps/web/src/app/settings/feeds/feed-panel.tsx": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "apps/web/src/app/settings/feeds/new-feed-form.tsx": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "apps/web/src/app/settings/keys/keys.tsx": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "apps/web/src/app/settings/starter-kits/try-it.tsx": [1, "Made-up sample numbers in a preview."],
  "apps/web/src/app/team/team-tabs.tsx": [1, "Only which Away entries the list shows."],
  "apps/web/src/app/workflows/asking-fields.tsx": [1, "Only where the server sent no clock: the demo."],
  "apps/web/src/app/workflows/[id]/page.tsx": [1, "Only the demo reads this day; a real Workspace's comes from its clock."],
  "apps/web/src/app/workflows/page.tsx": [1, "Only the demo reads this day; a real Workspace's comes from its clock."],
  "apps/web/src/components/quick-look-timeline.tsx": [1, "The earliest Due Date the field offers; no Period is chosen by it."],
  "apps/web/src/components/view-links.tsx": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "apps/web/src/components/widget-frame.tsx": [1, "The earliest Due Date the field offers; no Period is chosen by it."],
  "apps/web/src/views/design-cumulative.tsx": [1, "As in display-periods.ts: only when no day comes with the data."],
    "apps/web/src/views/what-changed.tsx": [1, "Only the sample picture and a page without the server read: the window counts back from the browser clock; a live dashboard asks the server, which uses the Workspace day."],
  "packages/core/src/access-keys.ts": [2, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/alert-message-claim.ts": [1, "The day a sending limit counts in: the same for every Workspace, not a day of a Period."],
  "packages/core/src/api-view-links.ts": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/assistant-connections.ts": [4, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/assistant-first-workspace.ts": [2, "The last day a connection with no Workspace works: an expiry, not a day of a Period."],
  "packages/core/src/assistant-workspace.ts": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/audit-log.ts": [1, "A date in a file name."],
  "packages/core/src/automation-setup.ts": [2, "The last day a key works: an expiry, not a day of a Period."],
  "packages/core/src/calendar-links.ts": [1, "The stamp in a calendar file; its entries take the Workspace's day."],
  "packages/core/src/checklist.ts": [1, "The day a sending limit counts in: the same for every Workspace, not a day of a Period."],
  "packages/core/src/content-bulk.ts": [1, "The last day a new View Link works: an expiry, not a day of a Period."],
  "packages/core/src/content-delete.ts": [1, "How long ago a record download counts: a look-back of 24 hours, not a day of a Period."],
  "packages/core/src/content-list.ts": [1, "The last day a View Link works: an expiry, not a day of a Period."],
  "packages/core/src/deliveries.ts": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/demo-snapshots.ts": [1, "The demo's own days."],
  "packages/core/src/display-periods.ts": [1, "Marks a running Period on a canvas when no day comes with its data; frozen data carries its own."],
  "packages/core/src/email-opt-out.ts": [1, "Whether a Stand-in's Token has expired."],
  "packages/core/src/feed-proposals.ts": [2, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/feed-setup.ts": [2, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/feed-check.ts": [2, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/feed-template-download.ts": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/feeds.ts": [2, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/installation-usage.ts": [1, "The Installation's usage is counted in UTC days across Workspaces."],
  "packages/core/src/github-connect.ts": [2, "A key's expiry, and how far back to look for the latest value: neither is a day of a Period."],
  "packages/core/src/held-sending-settings.ts": [1, "Which View Links still work: an expiry, counted in UTC as in view-links.ts."],
  "packages/core/src/metric-delete.ts": [1, "Which View Links still work: an expiry."],
  "packages/core/src/metrics.ts": [1, "Which View Links still work: an expiry."],
  "packages/core/src/pack-set-up-next.ts": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/paid-plan.ts": [1, "The day a paid plan changes or ends, counted in UTC as billing names it; not a day of a Period."],
  "packages/core/src/period-figure-soak.soak.ts": [1, "The night's seed is taken from the UTC date of the run; no Workspace, no Period."],
  "packages/core/src/personal-data.ts": [1, "A date in a file name."],
  "packages/core/src/questions.ts": [1, "Compared with `sent_at`, an instant: whether a Prompt already went out today."],
  "packages/core/src/showcase-dry-run.ts": [1, "The build day of a Showcase, as the job takes it: one UTC day for the whole Installation, not a day of a Workspace's Period."],
  "packages/core/src/showcase-job.ts": [1, "The build day of a Showcase: one UTC day for the whole Installation, not a day of a Workspace's Period."],
  "packages/core/src/send-snapshot.ts": [1, "The day a sending limit counts in: the same for every Workspace, not a day of a Period."],
  "packages/core/src/spreadsheet-sources.ts": [2, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/spreadsheet-workflow.ts": [1, "The last day a yearly Source's key has to work: an expiry, not a day of a Period."],
  "packages/core/src/tell-firing.ts": [1, "The day a sending limit counts in: the same for every Workspace, not a day of a Period."],
  "packages/core/src/tips.ts": [1, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/tokens.ts": [1, "Whether a Stand-in's Token has expired."],
  "packages/core/src/trial-example.ts": [1, "Which View Links still work: an expiry."],
  "packages/core/src/trial-summary.ts": [1, "The day of the last summary, in UTC across Workspaces; not a day of a Period."],
  "packages/core/src/trial-feed-key.ts": [2, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/usage-calls.ts": [1, "Usage is counted in UTC days."],
  "packages/core/src/view-links.ts": [5, "The last day a key, link or token works: an expiry, not a day of a Period."],
  "packages/core/src/webhook-send.ts": [3, "The day a sending limit counts in: the same for every Workspace, not a day of a Period."],
  "packages/core/src/webhooks.ts": [2, "The day a sending limit counts in: the same for every Workspace, not a day of a Period."],
  "packages/core/src/workspace-export.ts": [1, "A date in a file name."],
  "packages/core/src/operator-import.ts": [1, "The calendar date the import is named in the customer's mail: the operator's day, not a Workspace's."],
  "packages/core/src/organisation-export.ts": [1, "The moment the sign-in is judged at, and a date in a file name."],
  "packages/core/src/workspace-view-links.ts": [1, "Which View Links still work: an expiry, counted in UTC as in view-links.ts."],
};

const found = (text: string) => FROM_THE_CLOCK.reduce((n, pattern) => n + (text.match(pattern)?.length ?? 0), 0);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" || name === "test" ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("today is the Workspace's day, not the server's (#1518)", () => {
  it("recognises the ways of taking today from the clock", () => {
    for (const line of [
      "periodStart(new Date(), metric.period, ys)",
      "workingPeriod(now, period)",
      "readAnswer(text, { today: new Date() })",
      'format(new Date(), "yyyy-MM-dd")',
      "isoDay(new Date())",
      "new Date().toISOString().slice(0, 10)",
      "now.toISOString().substring(0, 10)",
      'new Date(Date.now() - 86_400_000).toISOString().split("T")[0]',
    ]) expect(found(line), line).toBeGreaterThan(0);
    for (const line of ["periodStart(today, metric.period, ys)", "new Date().toISOString()", "periodStart(parseISO(day), span)"]) expect(found(line), line).toBe(0);
  });

  it("takes today from the clock only where the list below says why", () => {
    const places: Record<string, number> = {};
    for (const root of ROOTS) {
      for (const path of sources(join(REPO, root))) {
        const n = found(readFileSync(path, "utf8"));
        if (n) places[relative(REPO, path)] = n;
      }
    }
    expect(places).toEqual(Object.fromEntries(Object.entries(ALLOWED).map(([file, [n]]) => [file, n])));
  });
});
