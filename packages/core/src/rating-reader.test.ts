// The guard of "one reader for a Rating's values" (spec 0122, Decision: Not applicable is -1). Not applicable is stored as -1, so any
// code that calculates with observation values and forgets rating-reader.ts would average a -1 in. This test lists, by file, every place
// that reads observations and says which kind it is; a file that reads observations and is in no list FAILS, so a new reader cannot be
// added without someone deciding how it treats Not applicable. Review rounds found "the rule on one path, missing on the sibling" six
// times: this is the net for the sibling.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildSeries } from "./series";
import { countedValues, isNotApplicable, ratedValues, ratingAverage } from "./rating-reader";
import type { Metric, Observation } from "./types";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/** Calculation paths that read values for charts, trends, series and roll-ups: each must import rating-reader. */
const CALCULATES = ["packages/core/src/series.ts"];

/** Files that take a Rating's value only as a Step, or take no Rating at all. Each entry names the exact line of code that does it, so a
 * file cannot stay on this list after the guard is gone (a mere mention of "rating" proves nothing). */
const REFUSES_RATINGS: { file: string; guard: string; why: string }[] = [
  { file: "ee/hierarchies/src/where-used.ts", guard: "isNotApplicable(value)", why: "\"Not applicable\" is shown as no figure; nothing is calculated over several values" },
  { file: "ee/promotion/src/made-up-values.ts", guard: 'm.kind !== "rating"', why: "canMakeUp(): no value is made up for a Rating; the read only asks which periods already have one" },
  { file: "ee/hierarchies/src/table.ts", guard: "isNotApplicable(recorded)", why: "\"Not applicable\" is no figure and judges no gap; nothing is calculated over several values" },
  { file: "packages/core/src/heads-ups.ts", guard: 'm.kind !== "rating"', why: "inUse(): a Rating is no Heads-up input" },
  { file: "packages/core/src/metrics.ts", guard: "ratingChangeRefusal(", why: "a Rating's description, range and formula rules" },
  { file: "packages/core/src/workspace-import.ts", guard: "takesValue(m.scale, r.value)", why: "each imported value must be a Step" },
  { file: "packages/core/src/workspace-export.ts", guard: "scaleOf(m.scale)", why: "writes the Scale with the Metric" },
  { file: "packages/core/src/replace-value.ts", guard: "assertStepFor(place.workspaceId, place.metricId, value)", why: "a Correction is a Step" },
  { file: "packages/core/src/submissions.ts", guard: "ratingValueRefusal(i.metric", why: "intake: a value is a Step" },
  { file: "packages/core/src/record-value.ts", guard: "ratingValueRefusal(rating", why: "writes only values that passed the Step check" },
];

/** Files that run the Unusual Value check or read the value it compares with. They keep their reading, because the check itself is
 * what refuses a Rating, in the named function (and each call goes through the first one). */
const UNUSUAL_CHECK_GUARDS: { file: string; fn: string; guard: string }[] = [
  { file: "packages/core/src/workflow-rules.ts", fn: "export function unusualReasons", guard: 'm.kind === "rating"' }, // onValue (workflow-engine) and paste-values approvalFor call this
  { file: "packages/core/src/workflow-engine.ts", fn: "export async function unusualWarning", guard: 'row.kind === "rating"' },
  { file: "packages/core/src/range-hold.ts", fn: "export async function rangeForWrite", guard: 'data?.kind === "rating"' }, // no Allowed range judges a Rating
];

/** Files that read observations only to store, keep, count, move, delete, ask, remind or show a value as it was recorded: no average,
 * trend, roll-up or chart is made from what they read. A file that starts to calculate moves to CALCULATES. */
const KEEPS_AND_ASKS = [
  "packages/core/src/schedule-rhythm.ts", // reads only which periods already have a value, Not applicable too; calculates nothing
  "packages/core/src/metric-connect.ts", // only counts whether the Metric has any value, Not applicable too; calculates nothing
  "packages/core/src/webhook-announce.ts", // reads who sent the latest value and how, no number; calculates nothing
  "packages/core/src/webhook-journey.ts", // reads only the id of the latest value; calculates nothing
  "packages/core/src/closing.ts", // only asks whether a period has a value, Not applicable too; calculates nothing
  "packages/core/src/github-connect.ts", // githubNotice only asks whether any value exists, Not applicable too; calculates nothing
  "packages/core/src/metric-bulk-numbers.ts",
  "packages/core/src/spreadsheet-sources.ts", // only asks whether a file's figure equals the stored one, -1 like any other; a value goes in through submitValue, which takes a Step only (spreadsheet-sources.db.test.ts)
  "packages/core/src/snapshot-status.ts", // only asks whether this period already has a value, Not applicable too; calculates nothing
  "packages/core/src/missing.ts", // keeps a period answered Not applicable out of what is missing, and reads when a value came; calculates nothing
  "ee/hierarchies/src/missing.ts", // only asks whether this period already has a value; calculates nothing
  "ee/hierarchies/src/sums.ts", // adds up, but never a Rating: a Rating number cannot be "added up" (numbers.ts refuses it); here it reads period starts
  "packages/core/src/forecast-values.ts", // only asks whether a period already has an actual value; calculates nothing
  "packages/core/src/api-metric-workflow.ts", // only asks whether a period already has a value; calculates nothing
  "packages/core/src/practice-involve.ts", // only asks whether this period already has a value; calculates nothing
  "packages/core/src/practice-copy.ts", // keeps a value as recorded in a copied Value Note's "said of", Not applicable (-1) too, as the demo's seed does
  "ee/promotion/src/apply.ts", "ee/promotion/src/undo.ts", // only ask whether a Metric holds values, so it is not deleted or given another period; calculate nothing
  "ee/release-lists/src/release-lists.ts", "ee/release-lists/src/release-reminders.ts",
  "packages/core/src/access-keys.ts", "packages/core/src/api-submissions.ts", "packages/core/src/api.ts", "packages/core/src/approval-digest.ts", "packages/core/src/asked-periods.ts",
  "packages/core/src/calculated-stop.ts", "packages/core/src/chat-answers.ts", // shows one figure, a Rating as its Step label (shownValue); the rest of its reads are a value_recordings row and an observation's source
   "packages/core/src/calculated-values.ts", "packages/core/src/combined-form.ts", "packages/core/src/condensed-values.ts", "packages/core/src/dashboards.ts",
  "packages/core/src/demo-role-packs.ts", "packages/core/src/feed-state.ts", "packages/core/src/feeds.ts", "packages/core/src/fill-in-check.ts", "packages/core/src/first-metric-loop.ts",
  "packages/core/src/first-steps-providers.ts", "packages/core/src/first-steps-value.ts", "packages/core/src/fiscal-year.ts", "packages/core/src/held-value-notes.ts", "packages/core/src/held-approvals.ts", // compares a held value with the stored one (currentValue), a Rating never holds
  "packages/core/src/held-sending-settings.ts", // only counts and removes made-up rows; reads no value
  "packages/core/src/export-runs.ts", // reads which periods hold made-up values, to leave them out; calculates nothing
  "packages/core/src/home-key-numbers.ts",
  "packages/core/src/internal/delivery-send.ts", "packages/core/src/invite-gate.ts", "packages/core/src/late-values.ts", "packages/core/src/metric-delete.ts", "packages/core/src/metric-record.ts", "packages/core/src/metric-flow-gather.ts", "packages/core/src/metric-values-export.ts",
  "packages/core/src/note-question.ts", "packages/core/src/operations-figures.ts", "packages/core/src/observation-details.ts", "packages/core/src/owned-data-download.ts", "packages/core/src/pack-after-invite.ts", "packages/core/src/pack-waiting.ts",
  "packages/core/src/page-data.ts", "packages/core/src/paste-template.ts", "packages/core/src/paste-values.ts", "packages/core/src/period-record.ts", "packages/core/src/period-still-asked.ts",
  "packages/core/src/period-timeline.ts", "packages/core/src/practice-fill.ts", "packages/core/src/practice-show.ts", "packages/core/src/practice-workspace.ts", "packages/core/src/prompt-reply.ts", "packages/core/src/questions.ts",
  "packages/core/src/quick-add-home.ts", "packages/core/src/range-hold.ts", "packages/core/src/record-own-value.ts", "packages/core/src/reply-offers.ts", "packages/core/src/retention-job.ts",
  "packages/core/src/retention-setting.ts", "packages/core/src/schedule.ts", "packages/core/src/setup-first-metric.ts", "packages/core/src/showcase-history.ts", "packages/core/src/showcase-verify.ts", "packages/core/src/tips.ts",
  "packages/core/src/total-page.ts", "packages/core/src/trial-end.ts", "packages/core/src/undo-offer.ts", "packages/core/src/undo-recheck.ts", "packages/core/src/undo-value.ts", "packages/core/src/usage-report.ts",
  "packages/core/src/usage-set-up.ts", "packages/core/src/value-notes.ts", "packages/core/src/what-works-here.ts", "packages/core/src/workspace-import-after.ts",
  "packages/core/src/workspace-import-held.ts", // reads only which entry is the latest, to hold it again; no number
  "packages/core/src/internal/approval-note.ts", // reads only which period a filled-in value stands on and who entered it; no number
  "packages/core/src/webhook-task-facts.ts", // reads only the day a value was recorded; its numbers come from getSeriesOf
  "packages/core/src/update-requests.ts", // reads only when the latest value of a period came; calculates nothing
  // Loaders that hand the observations to buildSeries (and to nothing that calculates on its own).
  "packages/core/src/provisional.ts", // asks whether a period has a value; a provisional number of a derived Metric is worked out by buildSeries
  "packages/core/src/workspace-data.ts",
  "packages/core/src/expected-feeds.ts", // reads only when a period's value came; no number
  "packages/core/src/upload-reminders.ts", // asks only whether a period has a value, so that nobody is reminded of one
  // Files that refuse or guard a Rating but also read: workflow-engine reads the value to compare (guarded, see UNUSUAL_CHECK_GUARDS).
  "packages/core/src/workflow-engine.ts",
];

const SCANNED = ["packages", "ee", "apps"];
const READS = /from\("observations"\)|from\("value_recordings"\)|from\("condensed_values"\)|getLatestObservations\(|buildSeries\(|\ballRows\(|from\("observation_history"\)|\blatestValue\(|\bcurrentValue\(/;

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".next", "dist", "test", "e2e"].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$|\.d\.ts$/.test(name)) out.push(relative(root, p));
  }
  return out;
}
const readers = SCANNED.flatMap((d) => sources(join(root, d))).filter((f) => READS.test(readFileSync(join(root, f), "utf8"))).sort();
const listed = [...CALCULATES, ...REFUSES_RATINGS.map((r) => r.file), ...KEEPS_AND_ASKS];

describe("every reader of observation values is accounted for", () => {
  it("has no reader that is in no list (a new reader must decide how it treats Not applicable)", () => {
    const unknown = readers.filter((f) => !listed.includes(f));
    expect(unknown, `These files read observations and are in no list of rating-reader.test.ts. If they calculate with values (average, trend, roll-up, chart, Heads-up), read them through rating-reader.ts and list them under CALCULATES; if they only keep or show values, list them under KEEPS_AND_ASKS.\n`).toEqual([]);
  });
  it("lists no file twice and none that is gone", () => {
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed.filter((f) => !readers.includes(f)), "listed but no longer reads observations").toEqual([]);
  });
  it("makes every calculating reader use rating-reader.ts", () => {
    for (const f of CALCULATES) expect(readFileSync(join(root, f), "utf8"), f).toMatch(/from "\.\/rating-reader"/);
  });
  it("makes every file that refuses Ratings do it with the named line of code", () => {
    for (const r of REFUSES_RATINGS) expect(readFileSync(join(root, r.file), "utf8"), `${r.file}: ${r.why}`).toContain(r.guard);
  });
  it("makes the Unusual Value check skip a Rating inside the named function, not just somewhere in the file", () => {
    for (const g of UNUSUAL_CHECK_GUARDS) {
      const text = readFileSync(join(root, g.file), "utf8");
      const at = text.indexOf(g.fn);
      expect(at, `${g.file}: ${g.fn} is gone`).toBeGreaterThanOrEqual(0);
      const end = text.indexOf("\n}\n", at);
      expect(text.slice(at, end), `${g.file}: ${g.fn} must refuse a Rating`).toContain(g.guard);
    }
  });
  it("lets no other file name the reserved -1 for Not applicable by itself", () => {
    // The number is written in two files only: the Scale (the value, the validator) and the reader. Anyone else imports it.
    const own = new Set(["packages/core/src/rating-scale.ts", "packages/core/src/rating-reader.ts"]);
    const stray = SCANNED.flatMap((d) => sources(join(root, d))).filter((f) => !own.has(f) && /\bNOT_APPLICABLE\s*=\s*-1|notApplicable\s*[:=]\s*-1/.test(readFileSync(join(root, f), "utf8")));
    expect(stray).toEqual([]);
  });
});

const metric = (id: number, slug: string, kind: "number" | "rating"): Metric => ({ id, slug, name: slug, kind, scale: null, period: "week", aggregation: "last", submission_rule: "overwrite", polarity: "higher_is_better", formula: null, total: null } as unknown as Metric);
const obs = (metric_id: number, period_start: string, value: number): Observation => ({ metric_id, period_start, value } as unknown as Observation);

describe("the reader", () => {
  it("leaves Not applicable out of a Rating's values and keeps a Number Metric's -1", () => {
    const rows = [{ value: 4 }, { value: -1 }, { value: 2 }];
    expect(ratedValues(rows)).toEqual([{ value: 4 }, { value: 2 }]);
    expect(countedValues({ kind: "rating" }, rows)).toHaveLength(2);
    expect(countedValues({ kind: "number" }, rows)).toHaveLength(3);
    expect(isNotApplicable(-1)).toBe(true);
    expect(isNotApplicable(0)).toBe(false);
  });
  it("averages without Not applicable and says nothing for only Not applicable", () => {
    const scale = [{ label: "1", value: 1 }, { label: "2", value: 2 }, { label: "3", value: 3 }, { label: "Not applicable", value: null }];
    expect(ratingAverage(scale, [3, -1, 1])?.average).toBe(2);
    expect(ratingAverage(scale, [3, -1, 1])?.nearest?.label).toBe("2");
    expect(ratingAverage(scale, [-1, -1])).toBeNull();
  });
  it("draws a gap in the series of a Rating (buildSeries) and a point for a Number Metric", () => {
    const series = buildSeries([metric(1, "goal", "rating"), metric(2, "count", "number")], [obs(1, "2027-01-04", 3), obs(1, "2027-01-11", -1), obs(1, "2027-01-18", 4), obs(2, "2027-01-11", -1)]);
    expect(series.goal.map((p) => p.period)).toEqual(["2027-01-04", "2027-01-18"]);
    expect(series.count).toEqual([{ period: "2027-01-11", value: -1 }]);
  });
});
