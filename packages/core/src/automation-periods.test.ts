// The shared period helper of the Feed templates (spec 0130 ticket 6, GLOSSARY: Feed): which ended period a flow fills, the closing
// window, the figure table and the run report, run as the Code nodes run them, and the generated test flow.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const here = new URL("../../../scripts/automation-templates/", import.meta.url);
const helperText = readFileSync(new URL("helpers/periods.js", here), "utf8");

type Job = { metric: string; unit: string; period: string; from: string; to: string; mode: string; daysLate?: number; note?: string; figure: { name: string; kind: string; args: Record<string, string> } | null };
type Picked = { today: string; jobs: Job[]; skipped: { metric: string; why: string }[] };
type Metric = { slug: string; period: string; current?: string; filled?: string[]; figure?: string | null };
type Lib = {
  endedPeriods: (unit: string, now: Date, tz: string, count?: number, ysm?: number, ws?: number) => { start: string; end: number | string }[];
  pickPeriods: (m: Metric[], o: Record<string, unknown>) => Picked;
  parseFigure: (t: string, table: Record<string, unknown>) => { figure?: { name: string; kind: string; args: Record<string, string> }; why?: string };
  runReport: (p: Picked, sent: number) => { sent: number; skipped: number; late: number; lines: string[]; text: string };
};
const lib = vm.runInNewContext(`${helperText}\n({ endedPeriods, pickPeriods, parseFigure, runReport })`, { Intl, Date, Error, Set, Math, Number, String, Object, Array }) as Lib;
const at = (iso: string) => new Date(iso);
const last = (unit: string, iso: string, tz = "UTC", ysm = 1) => lib.endedPeriods(unit, at(iso), tz, 1, ysm)[0];

describe("last ended period", () => {
  it("day: yesterday", () => expect(last("day", "2026-12-22T08:00:00Z")).toEqual({ start: "2026-12-21", end: "2026-12-21" }));
  it("week: Monday to Sunday, also on the Monday itself and on the Sunday", () => {
    expect(last("week", "2026-12-21T05:00:00Z")).toEqual({ start: "2026-12-14", end: "2026-12-20" }); // Monday: the week that ended last night
    expect(last("week", "2026-12-20T23:00:00Z")).toEqual({ start: "2026-12-07", end: "2026-12-13" }); // Sunday: this week is not over yet
  });
  it("month: across a year and in leap February", () => {
    expect(last("month", "2027-01-01T00:30:00Z")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(last("month", "2028-03-01T10:00:00Z")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });
  it("quarter and year in a calendar year", () => {
    expect(last("quarter", "2026-12-22T00:00:00Z")).toEqual({ start: "2026-07-01", end: "2026-09-30" });
    expect(last("year", "2026-12-22T00:00:00Z")).toEqual({ start: "2025-01-01", end: "2025-12-31" });
  });
  it("a quarter year starting in April: quarters begin April, July, October and January", () => {
    expect(last("quarter", "2026-12-22T00:00:00Z", "UTC", 4)).toEqual({ start: "2026-07-01", end: "2026-09-30" });
    expect(last("quarter", "2027-01-05T00:00:00Z", "UTC", 4)).toEqual({ start: "2026-10-01", end: "2026-12-31" });
    expect(last("quarter", "2027-04-02T00:00:00Z", "UTC", 4)).toEqual({ start: "2027-01-01", end: "2027-03-31" });
    expect(last("year", "2026-12-22T00:00:00Z", "UTC", 4)).toEqual({ start: "2025-04-01", end: "2026-03-31" });
    expect(last("year", "2026-04-01T00:00:00Z", "UTC", 4)).toEqual({ start: "2025-04-01", end: "2026-03-31" });
  });
  it("a fiscal year that starts in November crosses the calendar year", () => {
    expect(last("quarter", "2027-03-10T00:00:00Z", "UTC", 11)).toEqual({ start: "2026-11-01", end: "2027-01-31" });
  });
  it("counts today in the time zone, not in UTC", () => {
    // 23:30 UTC on the last day of November is already 1 December in Berlin, 1 December 00:30: November has ended there.
    expect(last("month", "2026-11-30T23:30:00Z", "Europe/Berlin")).toEqual({ start: "2026-11-01", end: "2026-11-30" });
    expect(last("month", "2026-11-30T23:30:00Z", "UTC")).toEqual({ start: "2026-10-01", end: "2026-10-31" });
    expect(last("day", "2026-12-22T02:00:00Z", "America/Los_Angeles")).toEqual({ start: "2026-12-20", end: "2026-12-20" });
  });
  it("a daylight saving week is still seven days (Europe/Berlin, clocks back on 25 Oct 2026, forward on 29 Mar 2026)", () => {
    expect(last("week", "2026-10-26T01:00:00+01:00", "Europe/Berlin")).toEqual({ start: "2026-10-19", end: "2026-10-25" });
    expect(last("week", "2026-03-30T06:00:00+02:00", "Europe/Berlin")).toEqual({ start: "2026-03-23", end: "2026-03-29" });
    expect(last("week", "2026-11-02T06:00:00+01:00", "Europe/Berlin")).toEqual({ start: "2026-10-26", end: "2026-11-01" });
  });
  it("earlier periods follow, newest first", () => {
    expect(lib.endedPeriods("month", at("2026-12-22T00:00:00Z"), "UTC", 3).map((p) => p.start)).toEqual(["2026-11-01", "2026-10-01", "2026-09-01"]);
  });
  it("refuses a time zone that is not one", () => {
    expect(() => lib.endedPeriods("day", at("2026-12-22T00:00:00Z"), "Mars/Base")).toThrow(/time zone/);
  });
});

const FIGURES = { closed: { kind: "range", keys: { owner: "^[0-9]+$", stage: ["won", "lost"] } }, pipeline: { kind: "snapshot" } };
const pick = (metrics: Metric[], iso: string, extra: Record<string, unknown> = {}) => lib.pickPeriods(metrics, { now: at(iso), tz: "UTC", lookback: 1, closingDays: 2, yearStartMonth: 1, figures: FIGURES, ...extra });

describe("pickPeriods", () => {
  it("drops filled periods, with the reason", () => {
    const r = pick([{ slug: "won", period: "week", current: "2026-12-21", filled: ["2026-12-14"], figure: "closed" }, { slug: "won-m", period: "month", current: "2026-12-01", filled: [], figure: "closed" }], "2026-12-22T06:00:00Z");
    expect(r.jobs.map((j) => [j.metric, j.period, j.from, j.to])).toEqual([["won-m", "2026-11-01", "2026-11-01", "2026-11-30"]]);
    expect(r.skipped).toEqual([{ metric: "won", why: "the last ended period already has a value" }]);
  });
  it("a range figure is asked for any ended period, however late", () => {
    const r = pick([{ slug: "won", period: "week", current: "2026-12-21", filled: [], figure: "closed" }], "2026-12-30T06:00:00Z");
    expect(r.jobs[0]).toMatchObject({ mode: "range", period: "2026-12-21", to: "2026-12-27" });
    expect(r.jobs[0].note).toBeUndefined();
  });
  it("a snapshot figure inside the closing window is read as it stands, with no note (Monday and Tuesday after the week)", () => {
    for (const day of ["2026-12-21T06:00:00Z", "2026-12-22T06:00:00Z"]) {
      const r = pick([{ slug: "pipe", period: "week", current: "2026-12-21", filled: [], figure: "pipeline" }], day);
      expect(r.jobs[0]).toMatchObject({ mode: "now", period: "2026-12-14" });
      expect(r.jobs[0].note).toBeUndefined();
    }
  });
  it("a snapshot figure after the window is filed with the Approximate note", () => {
    const r = pick([{ slug: "pipe", period: "week", current: "2026-12-21", filled: [], figure: "pipeline" }], "2026-12-24T06:00:00Z");
    expect(r.jobs[0]).toMatchObject({ mode: "late", period: "2026-12-14", daysLate: 4, note: "Approximate: filed 4 days late, read as it stood on 24 Dec" });
  });
  it("the closing window is a setting", () => {
    const m = [{ slug: "pipe", period: "week", current: "2026-12-21", filled: [], figure: "pipeline" }];
    expect(pick(m, "2026-12-24T06:00:00Z", { closingDays: 4 }).jobs[0].mode).toBe("now");
    expect(pick(m, "2026-12-22T06:00:00Z", { closingDays: 0 }).jobs[0].mode).toBe("late");
  });
  it("lookback takes earlier empty periods, newest first, and still drops the filled ones", () => {
    const r = pick([{ slug: "won", period: "month", current: "2026-12-01", filled: ["2026-10-01"], figure: "closed" }], "2026-12-22T06:00:00Z", { lookback: 3 });
    expect(r.jobs.map((j) => j.period)).toEqual(["2026-11-01", "2026-09-01"]);
  });
  it("weeks start on the weekday of the Metric's current period", () => {
    const r = pick([{ slug: "sun", period: "week", current: "2026-12-20", filled: [], figure: "closed" }], "2026-12-22T06:00:00Z");
    expect(r.jobs[0]).toMatchObject({ period: "2026-12-13", to: "2026-12-19" });
  });
  it("uses the figure text of the Feed, else the old slug settings, else skips", () => {
    const r = pick([{ slug: "a", period: "day", figure: "closed:owner=42" }, { slug: "b", period: "day", figure: null }, { slug: "c", period: "day" }, { slug: "d", period: "day", figure: null }], "2026-12-22T06:00:00Z", { fallback: { b: "pipeline", c: "closed" } });
    expect(r.jobs.map((j) => [j.metric, j.figure?.name, j.figure?.args])).toEqual([["a", "closed", { owner: "42" }], ["b", "pipeline", {}], ["c", "closed", {}]]);
    expect(r.skipped).toEqual([{ metric: "d", why: "it has no figure, and the Settings do not name it" }]);
  });
  it("skips a Metric whose period the template does not know, and a repeated Metric", () => {
    const r = pick([{ slug: "x", period: "fortnight", figure: "closed" }, { slug: "y", period: "day", figure: "closed" }, { slug: "y", period: "day", figure: "closed" }], "2026-12-22T06:00:00Z");
    expect(r.skipped[0].why).toMatch(/"fortnight" is not one this template knows/);
    expect(r.jobs).toHaveLength(1);
  });
});

describe("parseFigure: the text is only a lookup key", () => {
  it.each([
    ["closed:owner=1'; DROP", "name or name:key=value"],
    ["closed;owner", "name or name:key=value"],
    ["nothing", 'the figure "nothing" is not one this template reads'],
    ["closed:owner=abc", "not one this template accepts"],
    ["closed:team=1", 'no "team"'],
    ["closed:stage=open", "not one this template accepts"],
    ["closed:owner=1:2", "more than one"],
    ["__proto__", "is not one this template reads"],
    ["constructor", "is not one this template reads"],
  ])("refuses %s", (text, why) => expect(lib.parseFigure(text, FIGURES).why).toContain(why));
  it("takes a name, a digits owner and a listed stage", () => {
    expect(lib.parseFigure("pipeline", FIGURES).figure).toEqual({ name: "pipeline", kind: "snapshot", args: {} });
    expect(lib.parseFigure("closed:owner=1234567", FIGURES).figure).toEqual({ name: "closed", kind: "range", args: { owner: "1234567" } });
    expect(lib.parseFigure("closed:stage=won", FIGURES).figure?.args).toEqual({ stage: "won" });
  });
  it("takes what follows the colon whole for a figure with a rest pattern, and asks for it when it is needed", () => {
    const table = { count: { kind: "range", rest: "^[a-z0-9._=-]{1,60}$" }, avg: { kind: "range", rest: "^[a-z0-9._-]{1,60}$", needsRest: true } };
    expect(lib.parseFigure("avg:satisfaction-score", table).figure).toEqual({ name: "avg", kind: "range", args: { rest: "satisfaction-score" } });
    expect(lib.parseFigure("count", table).figure).toEqual({ name: "count", kind: "range", args: {} });
    expect(lib.parseFigure("avg", table).why).toContain('needs a ":"');
    expect(lib.parseFigure("avg:Bad Words", table).why).toBeDefined();
  });
});

describe("runReport", () => {
  const picked = (jobs: Job[], skipped: Picked["skipped"]): Picked => ({ today: "2026-12-22", jobs, skipped });
  it("lists filed, late and skipped lines", () => {
    const r = pick([{ slug: "pipe", period: "week", current: "2026-12-21", filled: [], figure: "pipeline" }, { slug: "w", period: "week", current: "2026-12-21", filled: ["2026-12-14"], figure: "closed" }], "2026-12-24T06:00:00Z");
    const rep = lib.runReport(r, 1);
    expect(rep).toMatchObject({ sent: 1, skipped: 1, late: 1 });
    expect(rep.lines).toEqual(["Late: pipe for 2026-12-14 (Approximate: filed 4 days late, read as it stood on 24 Dec)", "Skipped: w: the last ended period already has a value"]);
  });
  it("lists a job the source could not fill as skipped only, never also as filed (#3575)", () => {
    const job = (metric: string, period: string): Job => ({ metric, unit: "month", period, from: period, to: period, figure: { name: "closed", kind: "range", args: {} }, mode: "range" });
    const rep = lib.runReport(picked([job("a", "2026-11-01"), job("b", "2026-11-01")], [{ metric: "a", period: "2026-11-01", why: "nothing to show" } as Picked["skipped"][number]]), 1);
    expect(rep.lines).toEqual(["Filed: b for 2026-11-01", "Skipped: a: nothing to show"]);
    expect(rep.late).toBe(0);
  });
  it("passes when everything is skipped with a reason, and fails when nothing was sent and nothing skipped", () => {
    expect(() => lib.runReport(picked([], [{ metric: "a", why: "already has a value" }]), 0)).not.toThrow();
    expect(() => lib.runReport(picked([], []), 0)).toThrow(/sent nothing and skipped no Metric/);
  });
});

describe("the generated test flow", () => {
  const wf = JSON.parse(readFileSync(new URL("fixtures/period-test-flow.json", here), "utf8")) as { nodes: { name: string; type: string; parameters: Record<string, unknown> }[]; connections: Record<string, { main: { node: string }[][] }> };
  const node = (name: string) => wf.nodes.find((n) => n.name === name)!;
  it("is what the generator writes (node scripts/automation-templates/generate.mjs)", async () => {
    const { generateFixtures } = (await import(/* @vite-ignore */ new URL("generate.mjs", here).href)) as { generateFixtures: () => Record<string, string> };
    expect(readFileSync(new URL("fixtures/period-test-flow.json", here), "utf8")).toBe(generateFixtures()["fixtures/period-test-flow.json"]);
  });
  it("reads the Feed page by page, to the last page, with the cursor the Feed gives", () => {
    const o = (node("What is filled").parameters.options as { pagination: { pagination: Record<string, unknown> } }).pagination.pagination;
    expect(o).toMatchObject({ paginationMode: "updateAParameterInEachRequest", paginationCompleteWhen: "other", completeExpression: "={{ !($response.body.metrics && $response.body.metrics.next) }}" });
    expect(JSON.stringify(o.parameters)).toContain("$response.body.metrics.next");
    expect(node("What is filled").parameters.queryParameters).toEqual({ parameters: [{ name: "limit", value: "100" }] });
  });
  /** Runs the flow's two Code nodes the way n8n does: the pages as items, the Settings node's fields, the clock fixed. */
  const run = (pages: unknown[], settings: Record<string, string>, iso: string) => {
    const FakeDate = class extends Date { constructor(...a: unknown[]) { super(...((a.length ? a : [iso]) as [string])); } };
    const items = (v: unknown[]) => v.map((json) => ({ json }));
    const ctx = {
      Date: FakeDate, Intl, Error, Set, Math, Number, String, Object, Array, JSON,
      $: (name: string) => (name === "Settings" ? { first: () => ({ json: settings }) } : name === "What is filled" ? { all: () => items(pages) } : { first: () => ({ json: held.picked }), all: () => [] }),
      $input: { first: () => ({ json: {} }) },
    };
    const held: { picked?: unknown } = {};
    const exec = (js: string) => vm.runInNewContext(`(function () {\n${js}\n})()`, ctx) as { json: Record<string, unknown> }[];
    held.picked = exec(String(node("Pick periods").parameters.jsCode))[0].json;
    return { picked: held.picked as Picked, report: () => exec(String(node("Run report").parameters.jsCode))[0].json };
  };
  const metric = (slug: string, period: string, current: string, figure: string | null) => ({ slug, period, current, filled: [], figure });
  it("files each of the five periods under the right first day, across two pages, and reports", () => {
    const page1 = { year_start_month: 4, metrics: { items: [metric("d", "day", "2026-12-22", "closed"), metric("w", "week", "2026-12-21", "closed"), metric("m", "month", "2026-12-01", "closed")], next: "abc" } };
    const page2 = { year_start_month: 4, metrics: { items: [metric("q", "quarter", "2026-10-01", "closed:owner=7"), metric("y", "year", "2026-04-01", "pipeline")], next: null } };
    const r = run([page1, page2], { timeZone: "Europe/Berlin", closingDays: "2", lookback: "1" }, "2026-12-22T09:00:00Z");
    expect(r.picked.jobs.map((j) => [j.metric, j.period, j.to, j.mode])).toEqual([["d", "2026-12-21", "2026-12-21", "range"], ["w", "2026-12-14", "2026-12-20", "range"], ["m", "2026-11-01", "2026-11-30", "range"], ["q", "2026-07-01", "2026-09-30", "range"], ["y", "2025-04-01", "2026-03-31", "late"]]);
    expect(r.picked.jobs[4].note).toBe("Approximate: filed 266 days late, read as it stood on 22 Dec");
    expect(r.report()).toMatchObject({ sent: 5, skipped: 0, late: 1 });
  });
  it("fails a run on a Feed with no Metric, and on a setting that is not a whole number", () => {
    const empty = run([{ year_start_month: 1, metrics: { items: [], next: null } }], { timeZone: "UTC" }, "2026-12-22T09:00:00Z");
    expect(() => empty.report()).toThrow(/sent nothing/);
    expect(() => run([{ year_start_month: 1, metrics: { items: [], next: null } }], { closingDays: "two" }, "2026-12-22T09:00:00Z")).toThrow(/closingDays is a whole number/);
  });
  it("never fails the read of the Feed on a status, so a refusal can be told in plain words", () => {
    const ask = node("What is filled") as unknown as { onError?: string; parameters: { options: { response: { response: Record<string, unknown> } } } };
    expect(ask.onError).toBe("continueRegularOutput");
    expect(ask.parameters.options.response.response).toMatchObject({ neverError: true });
  });
  it("says a refused Feed Key was refused, points to Check my setup, and does not call it a Feed without Metrics (#3574)", () => {
    const refused = [{ error: { code: "unauthorized", message: 'Send a valid Access Key as "Authorization: Bearer <key>".' } }];
    expect(() => run(refused, { timeZone: "UTC" }, "2026-12-22T09:00:00Z")).toThrow(/^Ziffr refused the key: .*Check my setup/);
    expect(() => run([{ error: { code: "forbidden", message: "Only a Feed Key may use /api/v1/feed." } }], { timeZone: "UTC" }, "2026-12-22T09:00:00Z")).toThrow(/Ziffr refused the key/);
    // n8n's own text when the request failed before an answer came (continue on error hands over a string)
    expect(() => run([{ error: "The service refused the connection - perhaps it is offline" }], { timeZone: "UTC" }, "2026-12-22T09:00:00Z")).toThrow(/did not hand over the Feed's Metrics: The service refused/);
    expect(() => run([{ error: "401 - unauthorized" }], { timeZone: "UTC" }, "2026-12-22T09:00:00Z")).toThrow(/Ziffr refused the key/);
    expect(() => run([], { timeZone: "UTC" }, "2026-12-22T09:00:00Z")).toThrow(/did not answer with the Feed's Metrics/);
  });
});
