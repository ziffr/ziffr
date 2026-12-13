// The Allowed range never leaks into a Method's numbers (GLOSSARY: Allowed range, Takeaway; spec 0107, ticket #2613, checks listed in #2582 and
// #2615). A range checks what is entered; a forecast, a What-if and a usual range are never cut, moved or reworded because of it, and say only in a
// plain note that a number lies outside it. On seeded series of every kind and length, with and without a range, this holds the Methods to four rules:
//  1. a Metric with no range (or with empty ends) gives output byte for byte as one that has none;
//  2. a range that no recorded value touches, and the forecast stays inside, changes nothing at all;
//  3. a range of any kind changes nothing but the notes: the numbers, the range, the picture and the sentence are the same, never cut;
//  4. a forecast, or an end of its range, outside the range carries the note, one inside never does, and the note names the printed end.
// A Method output that showed a number outside the range as if it were an ordinary value, or moved it inside, fails here with the seed.
// To reproduce a night: NIGHTLY_SEED=<seed from the job summary> pnpm --filter @ziffr/core test:nightly.
import { describe, expect, it } from "vitest";
import { formatValue } from "../format";
import { entryOf } from "../method-picker";
import { runEntry, type PickWorld } from "../method-picker-run";
import { forecastTakeaway } from "../takeaways/forecast";
import type { Takeaway } from "../takeaways/takeaway";
import { metric as makeMetric, months } from "../test/fixtures";
import type { Metric, Point } from "../types";
import { drawsOf, KINDS, LENGTHS, report, SEED } from "./sim";

const PER_ROW = Math.max(5, Math.round((Number(process.env.NIGHTLY_RUNS) || 1000) / 20));
const ctx = { style: "1,234.5" as const };
const DECIMALS = 2;
const base = { unit: "", unit_position: "after" as const, format: "number" as const, decimals: DECIMALS, period: "month" as const, aggregation: "average" as const, polarity: "higher" as const, target_min: null, target_max: null };
const metricOf = (slug: string, range: { allowed_min?: number | null; allowed_max?: number | null } = {}): Metric => makeMetric({ ...base, id: slug === "x" ? 1 : 2, slug, name: slug === "x" ? "Score" : "Other", ...range });
const printed = (v: number) => Number(v.toFixed(DECIMALS));
const bytes = (t: unknown) => JSON.stringify(t);
const withoutNotes = (t: Takeaway) => ({ ...t, notes: [] as string[] });
const OUTSIDE = "outside its allowed range";

const failures: string[] = [];
const counts = { forecastsChecked: 0, withNote: 0, entriesChecked: 0, touched: 0 };
const fail = (where: string, what: string) => failures.push(`${where}: ${what}`);

type EndKind = "none" | "min" | "max" | "both";
/** An allowed range around a forecast's printed numbers, with ends exactly on them and a hair either side, so every edge of the rule is met. */
function aroundForecast(v: number, lo: number, hi: number, d: ReturnType<typeof drawsOf>) {
  const anchors = [v, lo, hi];
  const offsets = [-10, -1, -0.01, 0, 0.004, 0.01, 1, 10];
  const pick = () => anchors[Math.floor(d.u() * anchors.length)] + offsets[Math.floor(d.u() * offsets.length)];
  const kind = (["none", "min", "max", "both"] as EndKind[])[Math.floor(d.u() * 4)];
  let [min, max] = [kind === "min" || kind === "both" ? pick() : null, kind === "max" || kind === "both" ? pick() : null];
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return { allowed_min: min, allowed_max: max };
}

/** What a range added to the notes: `all` without `had`, which must all still be there, word for word and in their order; null if one is not.
 * A range's note need not be the last one: a forecast may follow it with the line on how many more periods a yearly pattern needs. */
function added(all: string[], had: string[]): string[] | null {
  let next = 0;
  const rest = all.filter((line) => (line === had[next] ? (next++, false) : true));
  return next === had.length ? rest : null;
}

/** The notes the rule says a forecast must carry: which of the four, and the end as printed. */
function expectedForecastNotes(m: Metric, plain: { value: number; lo: number; hi: number }) {
  const [v, lo, hi] = [plain.value, plain.lo, plain.hi].map(printed);
  const say = (n: number) => formatValue(m, n, ctx.style);
  const out: string[] = [];
  if (m.allowed_max != null) {
    const max = printed(m.allowed_max);
    if (v > max) out.push(`above:${say(max)}`);
    else if (hi > max) out.push(`upper:${say(max)}`);
  }
  if (m.allowed_min != null) {
    const min = printed(m.allowed_min);
    if (v < min) out.push(`below:${say(min)}`);
    else if (lo < min) out.push(`lower:${say(min)}`);
  }
  return out;
}

/** The forecast's allowed-range notes as they were written, each as `kind:end`. */
function allowedNotesOf(notes: string[]): string[] {
  const rules: [string, RegExp][] = [
    ["above", /^The forecast is above the highest allowed value, (.+)\. A new value above it would wait for approval\.$/],
    ["below", /^The forecast is below the lowest allowed value, (.+)\. A new value below it would wait for approval\.$/],
    ["upper", /^The upper end of the range is above the highest allowed value, (.+)\.$/],
    ["lower", /^The lower end of the range is below the lowest allowed value, (.+)\.$/],
  ];
  return notes.flatMap((n) => rules.flatMap(([k, re]) => (re.test(n) ? [`${k}:${n.match(re)![1]}`] : [])));
}

describe("the allowed range never changes what a Method says, only whether it notes it", () => {
  for (const kind of KINDS) for (const n of LENGTHS) {
    it(`${kind.name}, ${n} periods`, () => {
      const d = drawsOf(SEED * 13 + n * 1009 + kind.name.length * 31);
      for (let i = 0; i < PER_ROW; i++) {
        const where = `${kind.name}, ${n} periods, series ${i}`;
        const xs = kind.make(n, d);
        const ys = xs.map((v) => Math.round((0.6 * v + 5 * d.z()) * 100) / 100);
        const series = { x: months("2020-01", xs), y: months("2020-01", ys) } as Record<string, Point[]>;
        const all = [...xs, ...ys];
        const [lowest, highest] = [Math.min(...all), Math.max(...all)];
        const room = 1000 * (highest - lowest + 1);

        // 1 and 4: the forecast on its own, against the printed numbers.
        const plainMetric = metricOf("x");
        const plain = forecastTakeaway(plainMetric, series.x, ctx);
        for (const empty of [{ allowed_min: null, allowed_max: null }, { allowed_min: undefined, allowed_max: undefined }, { allowed_min: null }]) {
          if (bytes(forecastTakeaway(metricOf("x", empty), series.x, ctx)) !== bytes(plain)) fail(where, `empty range ends ${bytes(empty)} changed the forecast`);
        }
        if (plain.range && plain.figures.length > 0) {
          counts.forecastsChecked++;
          const around = aroundForecast(plain.figures[0].value, plain.range.lo, plain.range.hi, d);
          const m = metricOf("x", around);
          const t = forecastTakeaway(m, series.x, ctx);
          if (bytes(withoutNotes(t)) !== bytes(withoutNotes(plain))) fail(where, `a range ${bytes(around)} changed the forecast, not only its notes`);
          const extra = added(t.notes, plain.notes);
          if (extra === null) fail(where, `a range ${bytes(around)} changed the notes the forecast had`);
          const expected = expectedForecastNotes(m, { value: plain.figures[0].value, lo: plain.range.lo, hi: plain.range.hi });
          const said = allowedNotesOf(extra ?? []);
          if (extra !== null && extra.length !== said.length) fail(where, `a note of an unknown kind with the range ${bytes(around)}: ${extra.join(" | ")}`);
          if (bytes(said) !== bytes(expected)) fail(where, `with the range ${bytes(around)} the forecast ${plain.figures[0].value} (${plain.range.text}) should carry ${bytes(expected)} but carries ${bytes(said)}`);
          if (expected.length > 0) counts.withNote++;
        }

        // 2 and 3: every Method that reads the Metric, through the picker, as the app runs it.
        const wideRange = { allowed_min: lowest - room, allowed_max: highest + room };
        const touching = (() => {
          const sorted = [...all].sort((a, b) => a - b);
          const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))];
          const one = Math.floor(d.u() * 3);
          return one === 0 ? { allowed_min: at(0.3), allowed_max: null } : one === 1 ? { allowed_min: null, allowed_max: at(0.7) } : { allowed_min: at(0.2), allowed_max: at(0.8) };
        })();
        const world = (x: Metric, y: Metric): PickWorld => ({ metrics: [x, y], series, breakdowns: {}, ctx, yearStart: 1 });
        const runs: { id: string; slots: (x: Metric, y: Metric) => Record<string, Metric[]>; settings: Record<string, number | string> }[] = [
          { id: "forecast", slots: (x) => ({ metric: [x] }), settings: {} },
          { id: "usual", slots: (x) => ({ metric: [x] }), settings: { value: Math.round(xs[xs.length - 1] * 1.5 * 100) / 100 } },
          { id: "what-if", slots: (x, y) => ({ metric: [x], others: [y] }), settings: { percent: 10 } },
        ];
        for (const run of runs) {
          const go = (xr: object, yr: object) => {
            const [x, y] = [metricOf("x", xr), metricOf("y", yr)];
            return { t: runEntry(entryOf(run.id)!, world(x, y), { slots: run.slots(x, y), settings: run.settings }), x, y };
          };
          const label = `${where}, ${run.id}`;
          const none = go({}, {});
          counts.entriesChecked++;
          if (bytes(go({ allowed_min: null, allowed_max: null }, {}).t) !== bytes(none.t)) fail(label, "empty range ends changed the output");
          // 2: nothing recorded touches a range this wide; the forecast stays inside it too, so not one byte differs.
          if (bytes(go(wideRange, wideRange).t) !== bytes(none.t)) fail(label, "a range no value touches changed the output");
          // 3: a range that does touch recorded values changes the notes only, and says so exactly when one of the Metrics read has a value outside it.
          const hit = go(touching, touching);
          if (bytes(withoutNotes(hit.t)) !== bytes(withoutNotes(none.t))) { fail(label, `a range ${bytes(touching)} changed more than the notes`); continue; }
          const lines = added(hit.t.notes, none.t.notes);
          if (lines === null) { fail(label, "a range changed the notes the output had"); continue; }
          if (none.t.kind !== "answer") continue;
          const used = run.id === "what-if" ? [xs, ys] : [xs];
          const outside = used.some((vs) => vs.some((v) => (touching.allowed_min !== null && v < touching.allowed_min) || (touching.allowed_max !== null && v > touching.allowed_max)));
          const noted = lines.filter((l) => l.includes(OUTSIDE));
          if (outside) counts.touched++;
          if (outside && noted.length === 0) fail(label, `a recorded value lies outside ${bytes(touching)} and the output does not say so`);
          if (!outside && noted.length > 0) fail(label, `no recorded value lies outside ${bytes(touching)} but the output says one does`);
          if (lines.some((l) => !l.includes(OUTSIDE) && !(run.id === "forecast" && allowedNotesOf([l]).length > 0))) fail(label, `an unexpected note: ${lines.join(" | ")}`);
        }
      }
    });
  }
  it("no Method showed a number outside the allowed range as an ordinary value, or moved it inside", () => {
    report([`### The allowed range against the Methods`, "", `Seed ${SEED}, ${PER_ROW} series per row. To reproduce: NIGHTLY_SEED=${SEED}.`, "", `${counts.forecastsChecked} forecasts were judged against a range around their printed numbers (${counts.withNote} carried a note); ${counts.entriesChecked} Method runs (forecast, usual range, What-if) were compared with and without a range, ${counts.touched} of them with a recorded value outside it.`, "", failures.length === 0 ? "No Method output differs." : `${failures.length} differ (the first 20):\n\n${failures.slice(0, 20).map((f) => `- ${f}`).join("\n")}`, ""].join("\n"));
    expect(failures.slice(0, 20)).toEqual([]);
  });
});
