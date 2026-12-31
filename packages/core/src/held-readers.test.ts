// Who may read every value, those waiting for approval or rejected too (GLOSSARY: Approval; spec 0107, ticket #2576).
// A number a person is shown comes from getLatestObservations / getRecentObservations, which leave those values out. A
// file that asks for them with `withHeld`, reads all values with getObservations, or reads the observations table itself
// must be on a list here, each with why. This test fails when a new file reads them without being listed: add the file
// only after deciding that it shows no number from a period nobody has vouched for.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { findRepoRoot } from "./internal/repo-root.test-helper";

const ROOT = findRepoRoot(__dirname);
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  if (f === "node_modules" || f === ".next" || f.startsWith(".")) return [];
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
});
const files = ["packages/core/src", "packages/sdk/src", "packages/mcp/src", "packages/feed-kit/src", "packages/feed-sql/src", "apps/web/src", "extensions", "ee"].flatMap((d) => { try { return walk(join(ROOT, d)); } catch { return []; } }).map((p) => [relative(ROOT, p), readFileSync(p, "utf8")] as const);
const hits = (re: RegExp) => files.filter(([, s]) => re.test(s)).map(([f]) => f).sort();

/** Files that ask the loaders for held values, and why they may. */
const WITH_HELD: Record<string, string> = {
  "packages/core/src/dashboard-status.ts": "the status list of a Dashboard: the latest value, a waiting one included, for people who see it; a Guest gets no held period",
  "packages/core/src/calculated-values.ts": "decides itself, with a stricter check, which periods a calculated value may use",
  "packages/core/src/alert-firing.ts": "an Alert that includes values not approved yet fires on a waiting value (spec 0107, unchanged firing); who is told is decided by include_unapproved and mayPeekWaitingValue",
  "packages/core/src/make-room.ts": "reads freshness dates, never a number",
  "packages/core/src/usage-report.ts": "reads freshness dates, never a number",
  "packages/core/src/paste-values.ts": "previews what a paste would replace, for the person who may record it",
  "packages/core/src/spreadsheet-sources.ts": "adds nothing on top of a figure awaiting approval, and shows no number from it",
  "packages/core/src/record-own-value.ts": "tells a sender what is recorded already, for the person who may record it",
  "ee/release-lists/src/release-lists.ts": "checks the state itself and refuses a held latest value; filtering would release an older period",
  "ee/release-lists/src/release-reminders.ts": "checks the state itself, as release-lists.ts",
};
/** Files that read every value (the record, never a number shown). */
const ALL_VALUES: Record<string, string> = {
  "packages/core/src/owned-data-download.ts": "the file of what a person owns in a Workspace that is going away: their own Metrics with the whole history, or the values a Guest sent themselves",
  "packages/core/src/workspace-data.ts": "defines the readers",
  "packages/core/src/showcase-verify.ts": "checks a Showcase against the record",
};
/** Files that read the observations table directly. Each is the record itself (a write path that looks at the value there
 * is now, an export or a check that keeps every value with its state) or handles held periods itself; none feeds a chart,
 * Derived Metric, Total, Method or Snapshot, which all go through the loaders. */
const RECORD = "the record of one period or Metric, read for the write path or the Workflow; shows no number to a Guest or key (checked, not proven by a test of its own)";
const TABLE: Record<string, string> = {
  "packages/core/src/workspace-data.ts": "the loaders",
  "packages/core/src/showcase-verify.ts": "compares a made-up Workspace's values and notes with its Showcase File, every state; shows no number to a Guest or key",
  "packages/core/src/dashboards.ts": "metricHistory: the History of one Metric; a Guest gets held periods left out",
  "packages/core/src/period-record.ts": "one period's record; a Guest gets held periods left out",
  "packages/core/src/condensed-values.ts": "refuses a span with a held or rejected period",
  "packages/core/src/workspace-export.ts": "Workspace Export keeps every value with its state",
  "packages/core/src/trial-end.ts": "the download at the end of a trial keeps every value",
  "packages/core/src/retention-job.ts": "Retention works on the record; condensing refuses held periods",
  "packages/core/src/retention-setting.ts": "Retention preview of the record",
  "packages/core/src/value-notes.ts": RECORD,
  "packages/core/src/period-timeline.ts": RECORD,
  "packages/core/src/api-submissions.ts": RECORD,
  "packages/core/src/combined-form.ts": RECORD,
  "packages/core/src/late-values.ts": RECORD,
  "packages/core/src/note-question.ts": RECORD,
  "packages/core/src/pack-after-invite.ts": RECORD,
  "packages/core/src/page-data.ts": RECORD,
  "packages/core/src/prompt-reply.ts": RECORD,
  "packages/core/src/range-hold.ts": "reads the latest value of a held period to ask for its Approval, and for the marker only for who sees the Metric",
  "packages/core/src/record-value.ts": RECORD,
  "packages/core/src/replace-value.ts": RECORD,
  "packages/core/src/reply-offers.ts": RECORD,
  "packages/core/src/setup-first-metric.ts": RECORD,
  "packages/core/src/submissions.ts": RECORD,
  "packages/core/src/undo-offer.ts": RECORD,
  "packages/core/src/undo-value.ts": RECORD,
  "packages/core/src/workflow-engine.ts": RECORD,
  "packages/core/src/workspace-import.ts": "reads back the values of the Workspace it is restoring, to check count and sum against the file; fails or passes, shows no number",
  "packages/core/src/workspace-import-after.ts": "reads the latest value of a period of the Workspace it is restoring, to file a Value Note under it, as that Workspace's Owner",
  "packages/core/src/feed-state.ts": "recomputes the Period Figure from the Feed's set inside the core, for the Actor's Workspace; shows no number to the Feed",
  "packages/core/src/demo-role-packs.ts": "writes demo values",
  "packages/core/src/practice-fill.ts": "writes practice values",
  "packages/core/src/practice-show.ts": "reads the last value only to make up a similar one for a made-up Submitter; calculates nothing shown",
  "packages/core/src/practice-copy.ts": "files each copied demo Value Note under the newest value of its period in the new Practice Workspace, held or not, as a Workspace Import does; who reads the note is decided when it is read",
};

/** Other files that read observation_history or breakdown_rows (filled below from what the scan finds; each is the record). */
const HISTORY: Record<string, string> = {
  "packages/core/src/metrics.ts": "reads ids and deletes a Metric's history, no number shown",
  "packages/core/src/workspace-import.ts": "writes a restored Workspace, no number shown",
  "ee/promotion/src/undo.ts": "asks only whether a Metric a Promotion made has any earlier value (metric_id, one row), so Undo archives it instead of deleting; no value is read or shown",
};
const TABLES = ["observation_history", "breakdown_rows"];
describe("who reads held values", () => {
  it("only the listed files mention withHeld (any line, any form)", () => {
    // heads-ups.ts passes a withHeld of its own to offeredNow (Offered Metrics), which is another thing.
    const found = hits(/withHeld/).filter((f) => f !== "packages/core/src/workspace-data.ts" && f !== "packages/core/src/heads-ups.ts" && f !== "packages/core/src/heads-up-offered.ts");
    expect(found.filter((f) => !(f in WITH_HELD))).toEqual([]);
    expect(Object.keys(WITH_HELD).filter((f) => !found.includes(f))).toEqual([]);
  });
  it("only the listed files read every value with getObservations", () => {
    expect(hits(/\bgetObservations\(/).filter((f) => !(f in ALL_VALUES))).toEqual([]);
  });
  it("only the listed files read the observations table for values (value or value_sealed, or all columns)", () => {
    const direct = files.filter(([, s]) => /from\("observations"\)\s*\.select\(\s*("\*"|"[^"]*\bvalue(_sealed)?\b[^"]*")/.test(s)).map(([f]) => f);
    expect(direct.filter((f) => !(f in TABLE) && !f.startsWith("packages/core/src/test/"))).toEqual([]);
  });
  it("only the listed files read the tables of earlier values and Breakdown rows", () => {
    for (const t of TABLES) {
      const found = hits(new RegExp(`from\\("${t}"\\)`)).filter((f) => !f.startsWith("packages/core/src/test/") && !(f in TABLE) && !(f in HISTORY));
      expect(found, t).toEqual([]);
    }
  });
  it("the latest and recent readers are only called through workspace-data", () => {
    expect(hits(/rpc\("(latest|recent)_observation(s|_rows)"/)).toEqual(["packages/core/src/workspace-data.ts"]);
    expect(hits(/rpc\("latest_breakdowns"/)).toEqual(["packages/core/src/workspace-data.ts"]);
  });
});
