// The Takeaway layer (GLOSSARY: Takeaway; spec 0041, "What every Takeaway must hold to"): the result of an Analysis as
// Ziffr says it: a sentence in the Metrics' own words, a strength in a word, what it is based on, what it assumes, a
// caution or a refusal from the suitability checks, one footer line, and the numbers for Show the numbers. One writer for
// every place a result is shown. Pure.
//
// Rules held here: no number without enough data (a refusal carries no number, no strength and no range); a result with
// a caution is never "strong"; a Method's numbers are written through the Workspace's Number Style; the same footer once;
// nothing says what caused what.
import { basisText, readSeries, type Basis } from "../basis";
import type { ResultChart } from "../result-chart";
import { chartUnit, pairCharts } from "../result-charts";
import { chanceCountOf } from "../effective-count";
import { seasonTakenOut } from "../season-adjust";
import { pearson, type Correlation, type Ranked } from "../correlation";
import { formatNumber } from "../format";
import type { NumberStyle } from "../number-style";
import type { Span, YearStart } from "../periods";
import { checkSuitability, type Finding, type Verdict } from "../suitability";
import type { Metric, Point } from "../types";
import { latestCommon, wideColumns, withWork } from "../work-bound";
import { linkOutlook } from "./outlook";
import { combine, linkJudgement, type Judgement, type ResultState, type Sureness } from "./judging";
import { CHANCE_BY_TRIES, strengthOf, type StrengthWord } from "./strength";
import { say, type CaseKey, type Language, type SayContext, type Slots } from "./wording";

/** How Takeaways are written: the Workspace's Number Style, the language and the Fiscal Year start. */
export type TakeawayContext = { style: NumberStyle; language?: Language; yearStart?: YearStart; /** Fill in `chart`: the picker asks for it; a widget, a Heads-up or a row of a longer Takeaway does not, and costs nothing for it. */ charts?: boolean };

/** A number written in a sentence: what it is, its value and the text it was written as, so a test can hold the text to the value. */
export type Figure = { label: string; value: number; text: string };
/** One line of Show the numbers: the number or name and how it is written. */
export type NumberRow = { label: string; text: string };

/** The result of an Analysis as Ziffr says it. A refusal has a `refusal` text and no sentence, strength, range or numbers. */
export type Takeaway = {
  kind: "answer" | "refusal";
  /** The Method that worked it out, named under Show the numbers. */
  method: string;
  sentence: string | null;
  refusal: string | null;
  strength: StrengthWord | null;
  /** The strength as a person reads it: "strong", "moderate", "weak" or "can't tell from these numbers". */
  strengthText: string | null;
  /** The range the Method gives ("likely between"); a correlation gives none. */
  range: { lo: number; hi: number; text: string } | null;
  /** What it was compared on and over how many periods. */
  basis: string | null;
  assumptions: string[];
  /** The plain lines under an answer that passed with a caution: the sentence comes first. */
  cautions: string[];
  /** What was done differently, said: another Method used because the data did not suit this one. */
  notes: string[];
  /** How the Method did on the periods already known (a forecast's track record), one line; null where a Method has none. */
  track: string | null;
  /** The one footer line, on an answer. */
  footer: string | null;
  /** The numbers in the sentence. */
  figures: Figure[];
  /** The numbers for Show the numbers. */
  numbers: NumberRow[];
  /** The picture of the result, drawn from the very numbers the sentence is written from (result-chart.ts); only where the context asked for it and the Method has one. */
  chart?: ResultChart;
  /** Spec 0109: what the check found (found, nothing stands out, too early to tell); null on a refusal and on a Method that makes no claim (a forecast, a what-if, a description). */
  state: ResultState | null;
  /** Spec 0109: how sure, 1 "Not very sure" to 3 "Quite sure"; null on a refusal and where nothing is judged. A forecast and a what-if make no claim, so they have this and no `state`. */
  sureness: Sureness | null;
  /** Spec 0109: what the check can see with these periods, and what would make it clearer (outlook.ts); null where a Method has nothing honest to say, and on a result that is "Quite sure". */
  sees: string | null;
  help: string | null;
};

/** A Drivers result as one Takeaway, with one Takeaway for each Metric compared. */
export type DriversTakeaway = Takeaway & { rows: { metric: Metric; takeaway: Takeaway }[] };

const ctxOf = (ctx: TakeawayContext): SayContext => ({ style: ctx.style, language: ctx.language, yearStart: ctx.yearStart });
const word = (key: StrengthWord, ctx: TakeawayContext) => say(`strength-${key}`, {}, ctxOf(ctx));

/** A line of wording written in the Workspace's Number Style and language: how every Method's own Takeaway says its case. */
export function sayIn(key: CaseKey, slots: Slots, ctx: TakeawayContext): string {
  return say(key, slots, ctxOf(ctx));
}

/** A strength word as a person reads it. */
export function strengthWordIn(key: StrengthWord, ctx: TakeawayContext): string {
  return word(key, ctx);
}

/** The one footer line: what has gone together is not what caused what. */
export function footerText(ctx: TakeawayContext): string {
  return say("footer", {}, ctxOf(ctx));
}

/** The Method's own rule for the strength of a result on `n` pairs: Pearson's by default, the rank, partial or lag rule where the answer uses it. */
export type StrengthFor = (r: number, n: number) => StrengthWord;

/** A finding of the suitability checks as a line of wording; a far-off finding quotes the result without those periods as a strength word. */
function findingText(f: Finding, ctx: TakeawayContext, pairs: number, strength: StrengthFor): string {
  const result = (r: number) => word(strength(r, pairs - Number(f.slots.count)), ctx);
  return say(f.case, f.slots, { ...ctxOf(ctx), result });
}

/** The `state` and `sureness` fields of a judgement, to spread into a Takeaway. */
export const stamp = (j: Judgement | null): Pick<Takeaway, "state" | "sureness"> => ({ state: j?.state ?? null, sureness: j?.sureness ?? null });

/** A Takeaway with nothing in it, for a Method to fill in: a refusal until it says otherwise. */
export const emptyTakeaway = (method: string): Takeaway => ({ kind: "refusal", method, sentence: null, refusal: null, strength: null, strengthText: null, range: null, basis: null, assumptions: [], cautions: [], notes: [], track: null, footer: null, figures: [], numbers: [], state: null, sureness: null, sees: null, help: null });
const empty = emptyTakeaway;

/** The start of an answer: nothing said yet, nothing refused. */
export function answerTakeaway(method: string): Takeaway {
  return { ...empty(method), kind: "answer" };
}

/** A refusal in words: no sentence, no number, no strength, no range, no footer (nothing is claimed). */
export function refusalTakeaway(method: string, lines: string[]): Takeaway {
  return { ...emptyTakeaway(method), refusal: lines.join(" ") };
}

/** A refusal in words when some values are too wide to work out exactly in reasonable time (work-bound.ts: more than 40 decimal
 * places, or more than 30 orders of magnitude), else null. For the Methods that work out a number before, or without, the suitability checks. */
export function wideRefusal(method: string, columns: { name: string; values: readonly (number | null)[] }[], ctx: TakeawayContext): Takeaway | null {
  const wide = wideColumns(columns.map((c) => c.name), columns.map((c) => c.values));
  return wide.length > 0 ? refusalTakeaway(method, wide.map((f) => sayIn(f.case, f.slots, ctx))) : null;
}

/** `wideRefusal` of named series of points, read as they are given (before any season is taken out of them). */
export function wideSeriesRefusal(method: string, series: { name: string; points: Point[] }[], ctx: TakeawayContext): Takeaway | null {
  return wideRefusal(method, series.map((s) => ({ name: s.name, values: readSeries(s.points).map((p) => p.value) })), ctx);
}

/** The yearly pattern and trend taken out of the series (season-adjust.ts, issue 2496), or a refusal in words where nothing is left of one of them
 * (a line that is exactly its trend and pattern) or the values are too wide to work out: never the raw values in their place. `gone` is null where
 * the series have no yearly pattern to take out. */
export function seasonStep(method: string, series: Point[][], span: Span, ctx: TakeawayContext): { refusal: Takeaway } | { refusal: null; gone: { series: Point[][]; removed: number } | null } {
  const gone = seasonTakenOut(series, span);
  if (gone?.problem) return { refusal: refusalTakeaway(method, [sayIn(gone.problem === "nothing-left" ? "refuse-season-empty" : "refuse-season-wide", {}, ctx)]) };
  return { refusal: null, gone };
}

/** Two series ready for a correlation-type Method: a refusal in words where a value is too wide to work out exactly (read as given, before
 * anything is taken out of it), else the series with their yearly pattern and trend taken out where both have one (season-adjust.ts,
 * issue 2496), and how many numbers that took. */
export function seasonAdjusted(method: string, a: { name: string; points: Point[] }, b: { name: string; points: Point[] }, span: Span, ctx: TakeawayContext): { refusal: Takeaway } | { refusal: null; ua: Point[]; ub: Point[]; lost: number } {
  const refusal = wideSeriesRefusal(method, [a, b], ctx);
  if (refusal) return { refusal };
  const step = seasonStep(method, [a.points, b.points], span, ctx);
  if (step.refusal) return step;
  const { gone } = step;
  return { refusal: null, ua: gone ? gone.series[0] : a.points, ub: gone ? gone.series[1] : b.points, lost: gone?.removed ?? 0 };
}

/** The Takeaway `f` works out under the work budget of work-bound.ts, or a refusal in words, with the Method's name, when the budget is spent first. */
export function withinBudget(method: CaseKey, ctx: TakeawayContext, f: () => Takeaway): Takeaway {
  return withWork(f) ?? refusalTakeaway(sayIn(method, {}, ctx), [sayIn("refuse-exact-work", {}, ctx)]);
}

/** A Takeaway of Methods whose series can be long: the series are cut to the latest 120 periods they have in common (and the Takeaway says so,
 * as a note), and `f` works on those under the work allowance of work-bound.ts, or is a refusal in words when that is spent first. */
export function onLatest(method: CaseKey, ctx: TakeawayContext, span: Span, series: Point[][], f: (cut: Point[][]) => Takeaway): Takeaway {
  const { series: used, cut } = latestCommon(series);
  const t = withinBudget(method, ctx, () => f(used));
  return cut === null || t.kind !== "answer" ? t : { ...t, notes: [...t.notes, sayIn("note-latest-used", { n: cut, span }, ctx)] };
}

/** The verdict of the suitability checks as the lines a person reads: refusals, cautions and what was done differently (a
 * switch to another Method). `pairs` is how many pairs a far-off finding's "without them" strength is judged on. */
export function verdictLines(v: Verdict, ctx: TakeawayContext, pairs: number, strength: StrengthFor = (r, n) => strengthOf(r, n)) {
  return { refusals: v.refusals.map((f) => findingText(f, ctx, pairs, strength)), cautions: v.cautions.map((f) => findingText(f, ctx, pairs, strength)), notes: v.switches.map((f) => findingText(f, ctx, pairs, strength)) };
}

/** A "has hardly changed" refusal of series that are compared by change, in words that fit them: a steadily rising Metric has
 * changed every period, and it is its changes that hardly differ. */
export function aboutSteps(v: Verdict, basis: Basis, span: Span): Verdict {
  return basis !== "changes" ? v : { ...v, refusals: v.refusals.map((f) => (f.case === "refuse-vary" ? { case: "refuse-vary-changes", slots: { ...f.slots, span } } : f)) };
}

/** What a correlation was compared on, and over how many periods, in one line. */
function basisLine(c: Extract<Correlation, { ok: true }>, ctx: TakeawayContext): string {
  const basis = say(c.basis === "changes" ? "basis-changes" : "basis-values", {}, ctxOf(ctx));
  return c.combined ? say("basis-combined", { basis, n: c.n, span: c.period }, ctxOf(ctx)) : say("basis-over", { basis, n: c.n, span: c.period }, ctxOf(ctx));
}

/** The Takeaway of two Metrics' correlation: after the suitability checks (a refusal says what is missing, a caution is
 * said above the answer and keeps the strength below "strong"), the sentence, the strength word, its basis, the footer
 * (`footer: false` for a row inside a longer Takeaway) and the numbers for Show the numbers. */
export function correlationTakeaway(a: Metric, b: Metric, c: Correlation, ctx: TakeawayContext, opts: { footer?: boolean; /** `false` for a row inside a longer Takeaway, which has no picture of its own. */ chart?: boolean; /** For a caller that looks at several pairs: what this pair's chance was judged on. */ link?: (l: { r: number; n: number }) => void; /** This pair is one of several looked at together: the bar it is judged against, and `false` for `holds` where it does not stand out once they are all counted. */ among?: { bar: number; holds: boolean } } = {}): Takeaway {
  const method = say("numbers-method-pearson", {}, ctxOf(ctx));
  if (!c.ok) return refusalTakeaway(method, [c.reason]);
  const point = (side: "x" | "y") => c.pairs.map((p) => ({ period: p.period, value: p[side] }));
  const [xs0, ys0] = [point("x"), point("y")];
  // Where both Metrics have a yearly pattern, what is left of each once it and the trend are taken out is compared (season-adjust.ts, issue 2496).
  const step = seasonStep(method, [xs0, ys0], c.period, ctx);
  if (step.refusal) return step.refusal;
  const { gone } = step;
  // Something is left of both once the season is taken out (seasonStep refuses otherwise), so there is an r of what is left.
  const adjR = gone ? pearson(gone.series[0], gone.series[1])! : null;
  const [xs, ys] = gone ? gone.series : [xs0, ys0];
  const [r, lost] = gone ? [adjR!.r, gone.removed] : [c.r, 0];
  const verdict = checkSuitability("correlation", {
    series: [{ name: a.name, points: xs }, { name: b.name, points: ys }],
    span: c.period,
    periods: c.n,
    scale: 1,
    // Leaving periods out is a question to the Method; the pairs themselves are not changed.
    rerun: (left) => {
      // Pairing xs with the kept periods of ys leaves just the pairs that are kept.
      const r = pearson(xs, ys.filter((p) => !left.has(p.period)));
      return r && Number.isFinite(r.r) ? { value: r.r } : null;
    },
  });
  // Monthly Metrics follow their own past, so n pairs are worth fewer independent ones (effective-count.ts): the chance rule is judged on
  // that count, over as many delays as the Heads-ups allow for and up to a third of the pairs (a year of months and more where there are
  // more months). The sentence and the basis still say the real number of periods.
  const nEff = chanceCountOf(xs, ys, lost);
  // With a yearly pattern taken out it is what is left that hardly differs, not a step from one period to the next.
  const lines = verdictLines(aboutSteps(verdict, lost > 0 ? "values" : c.basis, c.period), ctx, c.n, (r, left) => strengthOf(r, left * (nEff / c.n)));
  if (lines.refusals.length > 0) return refusalTakeaway(method, lines.refusals);
  opts.link?.({ r, n: nEff });
  const capped = lines.cautions.length > 0;
  const own = strengthOf(r, nEff, capped);
  const strength = opts.among && !opts.among.holds ? "cant-tell" : own;
  const bar = opts.among?.bar ?? CHANCE_BY_TRIES[0];
  // Where allowing for it changed the word, it says so, and the numbers hold the count.
  const allowed = own !== strengthOf(r, c.n, capped) || lost > 0;
  const [n, style] = [c.n, ctx.style];
  // Stryker disable next-line EqualityOperator: an r of 0 is "can't tell from these numbers" before this, so `<` and `<=` never differ.
  const judged = linkJudgement({ strength, r, n: nEff, bar, caution: capped });
  const key: CaseKey = strength === "cant-tell" ? "corr-cant-tell" : r < 0 ? "corr-opposite" : "corr-together";
  const strengthText = word(strength, ctx);
  const text = (k: CaseKey) => say(k, {}, ctxOf(ctx));
  const periods = c.pairs.map((p) => p.period);
  return {
    ...emptyTakeaway(method),
    kind: "answer",
    sentence: say(key, { a: a.name, b: b.name, n, span: c.period, strength: strengthText }, ctxOf(ctx)),
    strength,
    strengthText,
    ...stamp(judged),
    ...linkOutlook(judged, { n: c.n, effective: nEff, span: c.period, r, bar }, ctxOf(ctx)),
    basis: lost > 0 ? say("basis-over", { basis: say("basis-adjusted", {}, ctxOf(ctx)), n, span: c.period }, ctxOf(ctx)) : basisLine(c, ctx),
    cautions: lines.cautions,
    notes: allowed ? [...lines.notes, say(lost > 0 ? "note-season" : "note-effective", { a: a.name, b: b.name, n, eff: formatNumber(nEff, 1, style), span: c.period }, ctxOf(ctx))] : lines.notes,
    footer: opts.footer === false ? null : footerText(ctx),
    figures: [{ label: text("numbers-pairs"), value: n, text: formatNumber(n, 0, style) }],
    numbers: [
      { label: text("numbers-method"), text: method },
      { label: text("numbers-r"), text: formatNumber(r, 2, style) },
      { label: text("numbers-pairs"), text: formatNumber(n, 0, style) },
      ...(allowed ? [{ label: say("numbers-effective", { span: c.period }, ctxOf(ctx)), text: formatNumber(nEff, 1, style) }] : []),
      { label: text("numbers-periods"), text: `${periods[0]} – ${periods[periods.length - 1]}` },
      { label: text("numbers-basis"), text: lost > 0 ? say("basis-adjusted", {}, ctxOf(ctx)) : basisText(c.basis) },
      { label: text("numbers-strength"), text: strengthText },
    ],
    // The two Metrics over time and against each other, the very pairs the correlation was worked out on.
    ...(ctx.charts && opts.chart !== false ? { chart: pairCharts(chartUnit(a.name, a), chartUnit(b.name, b), c.period, c.pairs, c.basis) } : {}),
  };
}

/** The answer of a Method that compares periods in pairs: the sentence, the strength, what it was compared on over how many
 * pairs, the lines of the suitability checks and the footer once. The caller adds its own `numbers` for Show the numbers. */
export function pairsAnswer(method: string, ctx: TakeawayContext, o: { sentence: string; strength: StrengthWord; basis: string; lines: ReturnType<typeof verdictLines>; n: number; judged: Judgement; /** What the judgement was made from, for the lines on what the check can see. */ link: { r: number; effective: number; bar: number; span: Span }; allowed?: { a: string; b: string; eff: number; span: Span; /** The yearly pattern and trend were taken out first (season-adjust.ts). */ season?: boolean } }): Takeaway {
  return {
    ...emptyTakeaway(method),
    kind: "answer",
    sentence: o.sentence,
    strength: o.strength,
    strengthText: word(o.strength, ctx),
    ...stamp(o.judged),
    ...linkOutlook(o.judged, { n: o.n, ...o.link }, ctxOf(ctx)),
    basis: o.basis,
    cautions: o.lines.cautions,
    // Where allowing for Metrics that follow their own past changed the word, it says so (the same note as the plain correlation's).
    notes: o.allowed ? [...o.lines.notes, say(o.allowed.season ? "note-season" : "note-effective", { a: o.allowed.a, b: o.allowed.b, n: o.n, eff: formatNumber(o.allowed.eff, 1, ctx.style), span: o.allowed.span }, ctxOf(ctx))] : o.lines.notes,
    footer: footerText(ctx),
    figures: [{ label: say("numbers-pairs", {}, ctxOf(ctx)), value: o.n, text: formatNumber(o.n, 0, ctx.style) }],
  };
}

/** A list of names in words: "A", "A and B", "A, B and C". */
export function listOf(names: string[], ctx: TakeawayContext): string {
  const [and, comma] = [say("list-and", {}, ctxOf(ctx)), say("list-comma", {}, ctxOf(ctx))];
  const last = names[names.length - 1];
  return names.length === 1 ? last : `${names.slice(0, -1).join(comma)}${and}${last}`;
}

/** The Takeaway of Drivers: the Metrics that moved with the target the most (up to three, none that can't be told from
 * chance), each Metric's own strength word and cautions, one footer, and every Metric's numbers under Show the numbers. A
 * Metric whose own checks refuse is a row with its refusal, and never named in the sentence. With `notCompared` (the ranking ran out of work) it says
 * that the answer is among the Metrics that were compared. */
export function driversTakeaway(target: Metric, ranked: Ranked[], ctx: TakeawayContext, notCompared = false): DriversTakeaway {
  const method = say("numbers-method-pearson", {}, ctxOf(ctx));
  const rows = ranked.map(({ metric, result }) => ({ metric, result, takeaway: correlationTakeaway(target, metric, result, ctx, { footer: false, chart: false }) }));
  const text = (k: CaseKey) => say(k, {}, ctxOf(ctx));
  const top = rows.find((r) => r.takeaway.kind === "answer");
  if (!top) return { ...refusalTakeaway(method, [say("drivers-empty", { target: target.name }, ctxOf(ctx))]), rows };
  const named = rows.filter((r) => r.takeaway.strength !== null && r.takeaway.strength !== "cant-tell").slice(0, 3).map((r) => r.metric.name);
  const base = { n: top.result.n, span: top.result.period, target: target.name };
  return {
    ...emptyTakeaway(method),
    kind: "answer",
    sentence: named.length > 0 ? say("drivers-some", { ...base, names: listOf(named, ctx) }, ctxOf(ctx)) : say("drivers-none", base, ctxOf(ctx)),
    strength: top.takeaway.strength,
    strengthText: top.takeaway.strengthText,
    // One judgement for the whole answer from its rows, strongest first (judging.ts, `combine`).
    ...stamp(combine(rows.flatMap((r) => (r.takeaway.state === null || r.takeaway.sureness === null ? [] : [{ state: r.takeaway.state, sureness: r.takeaway.sureness }])))),
    basis: top.takeaway.basis,
    footer: footerText(ctx),
    // Where the ranking ran out of work (work-bound.ts) the answer is among the Metrics that were compared, which is said.
    notes: notCompared ? [text("note-among-compared")] : [],
    figures: [{ label: text("numbers-pairs"), value: top.result.n, text: formatNumber(top.result.n, 0, ctx.style) }],
    numbers: rows
      .filter((r) => r.takeaway.kind === "answer")
      .map((r) => ({ label: r.metric.name, text: `${text("numbers-r")} ${formatNumber(r.result.r, 2, ctx.style)}, ${r.takeaway.basis}` })),
    rows: rows.map((r) => ({ metric: r.metric, takeaway: r.takeaway })),
  };
}
