// The cumulative mark of a View Design (GLOSSARY: View Design, Fiscal Year, Target Series, Projection, Aggregation),
// the View "Against target": a Metric that adds up is drawn as its running total since the start of its year, against
// the target and last year; any other shows its latest value beside its target, and both over time. What it draws (the
// cumulative sums, where each period sits in its year, the gap to the target and every word) is worked out here, once,
// so a widget, a Snapshot, a View Link and a deck's picture say the same; the view only turns it into a line.
// Pure: it reads the data it is given and nothing else.
//
// Honest rules, said on the chart in words:
// - Only a Metric whose Aggregation is sum is added up; any other is never added (againstTarget picks its way of
//   drawing from that Aggregation, so nobody chooses it twice).
// - A Projection is drawn and said as "expected", after the last value only, and never counted as a value. The year's
//   expected end is said only when nothing is missing: every value so far, every Projection and every target.
// - A period without a value is a gap, never a 0: the line goes on and the caption names the gap.
// - The target is the running total of the Target Series; without one, of the Metric's target when it has a single
//   bound, each period; with a range or nothing there is no target, and the chart says "No target set".
// - A period that is still running is drawn but not compared: the comparison is made at the last whole period.
import { parseISO, addYears, format } from "date-fns";
import { gapText, limitText, targetFor } from "./compare";
import { latestOfEach } from "./display-periods";
import { formatPercent, formatValue } from "./format";
import type { NumberStyle } from "./number-style";
import { periodLabel, periodStart, shiftPeriod, type Span, type YearStart } from "./periods";
import { Z80 } from "./methods/normal-curve";
import { cleanForecast } from "./takeaways/forecast";
import type { Metric, Point } from "./types";

/** One point of a line: `at` is the place of its period in the year (0 the first), `total` the sum so far. */
export type RunningPoint = { at: number; total: number };

/** One line, with the label at its end: the value there, and for the running total how it stands against the target. */
export type RunningLine = { key: "now" | "plan" | "low" | "last" | "expected" | "rate"; name: string; points: RunningPoint[]; end: string; words: string | null };

/** "At this rate": where the year ends if the past values go on, drawn from the last finished period to the year's end, with the 80 % range as a band. Never stored, never a Projection. */
export type RateModel = { band: { at: number; lo: number; hi: number }[]; sentence: string };

/** The latest value in words, above the chart of a Metric that is not added up. */
export type LatestHead = { value: string; period: string | null; when: string | null; target: string | null; standing: string | null };

/** What the mark draws, or why it draws nothing. `status` is the value (or running total) against the target: "on" or "off", null without one. `expected` says how the Projections stand against the target. */
export type RunningModel =
  | { ok: true; slots: number; lines: RunningLine[]; ticks: { at: number; label: string }[]; status: "on" | "off" | null; notes: string[]; alt: string; expected: string | null; head?: LatestHead; rate?: RateModel }
  | { ok: false; reason: string };

/** What a Metric that does not add up is told. */
export const NOT_ADDED = "A running total needs a Metric that adds up over the year (its Aggregation is sum).";
/** What a Metric counted by year or half-year is told: it has one value a year, so there is nothing to add up. */
export const TOO_COARSE = "A running total needs a Metric by day, week, month or quarter: this one has only one or two values a year.";
/** Said where there is no target to draw. */
export const NO_PLAN = "No target set.";

const iso = (d: Date) => format(d, "yyyy-MM-dd");

/** The starts of the periods that begin in the year starting on `ys`, oldest first (a year has 12 months, 52 or 53 weeks, 365 or 366 days). */
function startsOf(ys: string, span: Span, yearStart: YearStart): string[] {
  const next = shiftPeriod(ys, "year", 1);
  let s = periodStart(ys, span, yearStart);
  if (s < ys) s = shiftPeriod(s, span, 1);
  const out: string[] = [];
  for (; s < next; s = shiftPeriod(s, span, 1)) out.push(s);
  return out;
}

/** The running totals of a year: a point at each period that has a value, and the periods before the last one that have none. */
function cumulate(starts: string[], values: Map<string, number>) {
  const points: { start: string; i: number; total: number }[] = [];
  const missing: string[] = [];
  let total = 0;
  const last = starts.reduce((k, s, i) => (values.has(s) ? i : k), -1);
  starts.forEach((s, i) => {
    if (i > last) return;
    const v = values.get(s);
    if (v === undefined) return void missing.push(s);
    total += v;
    points.push({ start: s, i, total });
  });
  return { points, missing };
}

const list = (labels: string[]) => (labels.length > 4 ? `${labels.slice(0, 4).join(", ")} and ${labels.length - 4} more` : labels.length > 1 ? `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}` : labels[0]);

/** A single target number as bounds: the upper one where lower is better. */
const oneBound = (metric: Metric, value: number) => (metric.polarity === "lower" ? { min: null, max: value } : { min: value, max: null });

/** How the running total stands against the target, in words: "ahead of target by 1,200 €", or "92 % of target, 800 € behind". */
function standing(metric: Metric, total: number, plan: number, style: NumberStyle): { words: string; on: boolean } {
  const gap = total - plan;
  const size = formatValue(metric, Math.abs(gap), style);
  if (gap === 0) return { words: "on target", on: true };
  // For a Metric where lower is better, a smaller total is ahead; where neither is better, any gap is off the target.
  const ahead = metric.polarity === "lower" ? gap < 0 : metric.polarity === "higher" ? gap > 0 : false;
  if (ahead) return { words: `ahead of target by ${size}`, on: true };
  const share = plan > 0 ? formatPercent((total / plan) * 100, style, 0) : null;
  if (metric.polarity === "target") return { words: `${size} ${gap > 0 ? "above" : "below"} target`, on: false };
  // Lower is better and behind means over the limit: said as such, not as a share of it (#2184).
  const over = limitText(metric, total, { max: plan }, style);
  if (over) return { words: `${over}, ${size} behind`, on: false };
  return { words: share ? `${share} of target, ${size} behind` : `${size} behind target`, on: false };
}

type Bounds = { min: number | null; max: number | null };
const num = (n: number | null) => (n === null || !Number.isFinite(Number(n)) ? null : Number(n));

/** How one value stands against a target, in words ("4 % below target"), and whether that is good for the Metric's Polarity. */
function against(metric: Metric, value: number, t: Bounds, style: NumberStyle): { words: string; on: boolean } | null {
  const [min, max] = [num(t.min), num(t.max)];
  if (min === null && max === null) return null;
  const on =
    metric.polarity === "higher" ? value >= (min ?? max)!
    : metric.polarity === "lower" ? value <= (max ?? min)!
    : min !== null && max !== null ? value >= min && value <= max : value === (min ?? max);
  if (min !== null && max !== null && value >= min && value <= max) return { words: "within target", on };
  const bound = min !== null && value < min ? min : max !== null && value > max ? max : (min ?? max)!;
  const gap = value - bound;
  if (gap === 0) return { words: "on target", on };
  // A percentage is said in points, and a share of a target of 0 (or too small to show) says nothing: the gap itself.
  const share = bound === 0 || metric.format === "percent" ? 0 : Math.abs(gap / bound) * 100;
  return { words: share >= 0.5 ? `${formatPercent(share, style, 0)} ${gap > 0 ? "above" : "below"} target` : gapText(metric, gap, style), on };
}

/** A target in words: "10 – 12", "at least 100", "at most 5", or the number alone where the aim is to hit it. */
function targetWords(metric: Metric, t: Bounds, style: NumberStyle): string | null {
  const [min, max] = [num(t.min), num(t.max)];
  const write = (n: number) => formatValue(metric, n, style);
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return min === max ? write(min) : `${write(min)} – ${write(max)}`;
  const one = write((min ?? max)!);
  return metric.polarity === "target" ? one : min !== null ? `at least ${one}` : `at most ${one}`;
}

const finite = (points: readonly Point[] | undefined) => latestOfEach(points ?? []).filter((p) => p.value !== null && Number.isFinite(Number(p.value)));

/** What the View "Against target" draws of a Metric: its running total where it adds up, else its latest value and target over time. It never refuses. */
export function againstTarget(input: Parameters<typeof runningTotal>[0]): Extract<RunningModel, { ok: true }> {
  const added = runningTotal(input);
  return added.ok ? added : latestAgainstTarget(input);
}

/** The latest value, its target and both over the last periods, with the Projections after them. */
function latestAgainstTarget(input: Parameters<typeof runningTotal>[0]): Extract<RunningModel, { ok: true }> {
  const { metric, yearStart, style, today } = input;
  const span = metric.period as Span;
  const label = (s: string) => periodLabel(s, span, yearStart, true);
  const write = (n: number) => formatValue(metric, n, style);
  const own = finite(input.points);
  const latest = own.at(-1);
  const coming = finite(input.projections).filter((p) => !latest || p.period > latest.period).slice(0, 12);
  // The last twelve periods up to the latest value, gaps included, then the periods the Projections reach.
  const now = latest?.period ?? periodStart(today, span, yearStart);
  const oldest = shiftPeriod(now, span, -11);
  const shown = own.filter((p) => p.period >= oldest);
  const starts: string[] = [];
  const end = coming.at(-1)?.period ?? now;
  for (let s = shown[0]?.period ?? now; s <= end && starts.length < 400; s = shiftPeriod(s, span, 1)) starts.push(s);
  const at = (p: string) => starts.indexOf(p);
  const targetAt = (p: string): Bounds => targetFor(metric, p, input.targets);
  const inEffect = targetAt(now);
  const withPlan = input.plan !== false;
  const target = withPlan ? targetWords(metric, inEffect, style) : null;
  // A value so far is not final: nothing is said of it as met or missed.
  const soFar = !!latest && !!input.soFar?.includes(latest.period);
  const stand = latest && withPlan && !soFar ? against(metric, Number(latest.value), inEffect, style) : null;

  const lines: RunningLine[] = [];
  const point = (p: Point) => ({ at: at(p.period), total: Number(p.value) });
  if (latest) lines.push({ key: "now", name: "Actual", points: shown.map(point), end: write(Number(latest.value)), words: stand?.words ?? null });
  if (withPlan) {
    const bounds = starts.map((s, i) => ({ i, ...targetAt(s) }));
    const of = (pick: (b: Bounds) => number | null) => bounds.flatMap((b) => (num(pick(b)) === null ? [] : [{ at: b.i, total: num(pick(b))! }]));
    const upper = of((b) => b.max ?? b.min);
    const lower = of((b) => (b.max !== null && b.min !== null && b.min !== b.max ? b.min : null));
    if (upper.length) lines.push({ key: "plan", name: "Target", points: upper, end: target ?? write(upper.at(-1)!.total), words: null });
    if (lower.length) lines.push({ key: "low", name: "Target", points: lower, end: "", words: null });
  }
  if (coming.length) lines.push({ key: "expected", name: "Expected", points: [...(latest ? [point(latest)] : []), ...coming.map(point)], end: write(Number(coming.at(-1)!.value)), words: null });

  // The furthest Projection that has a target of its own period.
  const far = withPlan ? coming.map((p) => ({ p, stand: against(metric, Number(p.value), targetAt(p.period), style) })).filter((x) => x.stand).at(-1) : undefined;
  const expected = far ? `Expected in ${label(far.p.period)}: ${far.stand!.words}.` : null;
  const notes = withPlan && !lines.some((l) => l.key === "plan") ? [NO_PLAN] : [];
  const head: LatestHead = { value: latest ? write(Number(latest.value)) : "No value yet", period: latest?.period ?? null, when: latest ? label(latest.period) : null, target: target && `Target ${target}`, standing: stand?.words ?? null };
  const step = Math.max(1, Math.ceil(starts.length / 6));
  const ticks = Array.from({ length: Math.ceil(starts.length / step) }, (_, k) => k * step).map((i) => ({ at: i, label: label(starts[i]) }));
  const alt = [`${metric.name} against its target.`, latest ? `Latest value: ${head.value} for ${head.when}${soFar ? ", so far, not final yet" : stand ? `, ${stand.words}` : ""}.` : "No value yet.", target ? `Target: ${target}.` : "", expected ?? "", ...notes].filter(Boolean).join(" ");
  return { ok: true, slots: starts.length, lines, ticks, status: stand ? (stand.on ? "on" : "off") : null, notes, alt, expected, head };
}

/** How many finished periods "At this rate" needs before it says anything. */
export const RATE_PERIODS = 6;

const PLURAL: Record<Span, string> = { day: "days", week: "weeks", month: "months", quarter: "quarters", half: "half years", year: "years" };

/** "At this rate" for the rest of the year (GLOSSARY: Against target): the finished values so far plus the forecast (takeaways/forecast.ts cleanForecast, the one the Heads-up about a Target reads) for each period left, as a line and its 80 % range. Final values only: a period that is still running or a value so far is not read. The range adds the periods' spreads, so it is wide on purpose (the misses of the periods are taken to move together). Not drawn where a Projection exists for the year, where the year is over, or until RATE_PERIODS finished periods exist, and then it says why. Nothing is stored. */
function atThisRate(a: { metric: Metric; own: Point[]; soFar: readonly string[]; starts: string[]; slotOf: Map<string, number>; ahead: boolean; plan: ReturnType<typeof cumulate> | null; planEnd: { total: number } | undefined; yearStart: YearStart; today: string; style: NumberStyle }): { ok: true; line: RunningLine; rate: RateModel } | { ok: false; reason: string | null } {
  const { metric, starts, style } = a;
  const span = metric.period as Span;
  const no = (reason: string | null) => ({ ok: false as const, reason });
  // A Projection for the rest of the year wins and is drawn as Expected, so the two never compete; a year that is over has nothing left to say.
  if (a.ahead) return no(null);
  if (periodStart(a.today, "year", a.yearStart) !== periodStart(starts[0], "year", a.yearStart)) return no(null);
  const running = periodStart(a.today, span, a.yearStart);
  const finals = a.own.filter((p) => p.period !== running && !a.soFar.includes(p.period));
  const unit = PLURAL[span];
  if (finals.length < RATE_PERIODS) return no(`At this rate needs ${RATE_PERIODS} finished ${unit} with a value; ${finals.length === 0 ? "none yet" : `${finals.length} so far`}.`);
  const last = finals.at(-1)!.period;
  const from = a.slotOf.get(last);
  if (from === undefined) return no(`At this rate starts once this year has a finished ${span} with a value.`);
  if (from >= starts.length - 1) return no(null);
  // A latest finished period older than the one before the running period is stale: nothing is said from it.
  if (last < shiftPeriod(running, span, -1)) return no(`At this rate is not shown: the latest finished value is from ${periodLabel(last, span, a.yearStart, true)}.`);
  const fit = cleanForecast(metric, finals, { style, yearStart: a.yearStart }, { by: starts.at(-1) });
  if (!fit) return no("At this rate is not shown: the past values do not allow a forecast to the end of the year.");
  const held = finals.filter((p) => a.slotOf.has(p.period)).reduce((t, p) => t + Number(p.value), 0);
  let [value, spread] = [held, 0];
  const points = [{ at: from, total: held }];
  const band = [{ at: from, lo: held, hi: held }];
  for (const p of fit.points) {
    const at = a.slotOf.get(p.period);
    if (at === undefined) continue;
    value += p.value;
    spread += Z80 * p.sd;
    points.push({ at, total: value });
    band.push({ at, lo: value - spread, hi: value + spread });
  }
  const end = band.at(-1)!;
  const write = (n: number) => formatValue(metric, n, style);
  // Against the year's target where it covers the whole year: the words compare this end with it, as they do for Expected.
  const stand = a.plan && a.planEnd && a.plan.points.length === starts.length ? against(metric, value, oneBound(metric, a.planEnd.total), style) : null;
  const sentence = `At this rate: about ${write(value)} (${write(end.lo)} to ${write(end.hi)}, from past ${unit})${stand ? `, ${stand.words}` : ""}.`;
  return { ok: true, line: { key: "rate", name: "At this rate", points, end: write(value), words: null }, rate: { band, sentence } };
}

/** The running total of a Metric through its current year, against its target (unless `target` is false) and last year's, or why there is none. */
export function runningTotal(input: { metric: Metric; points: readonly Point[]; targets?: readonly Point[]; projections?: readonly Point[]; soFar?: readonly string[]; yearStart: YearStart; today: string; style: NumberStyle; plan?: boolean; /** Draw "At this rate" where the Metric has no Projections for the rest of the year. */ rate?: boolean }): RunningModel {
  const { metric, yearStart, style } = input;
  if (metric.aggregation !== "sum") return { ok: false, reason: NOT_ADDED };
  const span = metric.period as Span;
  if (span === "year" || span === "half") return { ok: false, reason: TOO_COARSE };
  const own = latestOfEach(input.points).filter((p) => Number.isFinite(Number(p.value)));
  if (!own.length) return { ok: false, reason: "There are no values to add up." };
  const yearOf = (d: string) => periodStart(d, "year", yearStart);
  // The current year is the one today falls in; before its first value, the year of the latest value.
  const todays = yearOf(input.today);
  const year = own.some((p) => yearOf(p.period) === todays) ? todays : yearOf(own.at(-1)!.period);
  const before = shiftPeriod(year, "year", -1);
  const starts = startsOf(year, span, yearStart);
  const lastStarts = startsOf(before, span, yearStart);
  const slotOf = new Map(starts.map((s, i) => [s, i]));
  // A day lines up by its date, so after 29 February the days are still the same days; the others by their place in the year.
  const slotLast = (s: string, i: number): number | undefined => (span === "day" ? slotOf.get(iso(addYears(parseISO(s), 1))) : i);
  const slots = span === "day" ? starts.length : Math.max(starts.length, lastStarts.length);
  const label = (s: string) => periodLabel(s, span, yearStart, true);
  const valueMap = (ss: string[]) => new Map(own.filter((p) => ss.includes(p.period)).map((p) => [p.period, Number(p.value)]));
  const notes: string[] = [];

  const now = cumulate(starts, valueMap(starts));
  const lastNow = now.points.at(-1);
  if (!lastNow) return { ok: false, reason: "There are no values to add up." };
  if (now.missing.length) notes.push(`No value for ${list(now.missing.map(label))}: the line goes on, and the total counts only the values held.`);
  // A period still running is not compared with a whole target or a whole year: the comparison is made at the one before.
  const running = lastNow.start === periodStart(input.today, span, yearStart);
  const compare = running && now.points.length > 1 ? now.points.at(-2)! : lastNow;
  if (running) notes.push(`${label(lastNow.start)} is still running${compare === lastNow ? "" : ", so the comparison is made at " + label(compare.start)}.`);

  // The target: the Target Series of the year's periods, else a target with one bound, counted each period.
  const series = new Map((input.targets ?? []).filter((p) => slotOf.has(p.period) && Number.isFinite(Number(p.value))).map((p) => [p.period, Number(p.value)]));
  const bound = metric.target_min !== null && metric.target_max === null ? Number(metric.target_min) : metric.target_max !== null && metric.target_min === null ? Number(metric.target_max) : null;
  const planned = input.plan === false ? null : series.size ? series : bound !== null && Number.isFinite(bound) ? new Map(starts.map((s) => [s, bound])) : null;
  const plan = planned ? cumulate(starts, planned) : null;
  const planEnd = plan?.points.at(-1);
  if (input.plan === false) {
    // The target is switched off (the design's option showTarget): nothing is said of it.
  } else if (series.size) {
    // Only up to the last value: periods still to come have no target yet, and that is no gap.
    const none = starts.filter((s) => !series.has(s) && s <= lastNow.start);
    if (none.length) notes.push(`No target for ${list(none.map(label))}: the target adds up only the periods that have one.`);
  } else if (planEnd) notes.push(`The target of ${formatValue(metric, bound as number, style)} each ${span}, added up. A Target Series would set it period by period.`);
  else notes.push(NO_PLAN);

  const lastYear = cumulate(lastStarts, valueMap(lastStarts));
  const lastPoints = lastYear.points.flatMap((p) => { const at = slotLast(p.start, p.i); return at === undefined ? [] : [{ at, total: p.total }]; });
  if (!lastYear.points.length) notes.push("No values for last year.");

  // The running total against the target, at the last whole period (the target's total up to then).
  const planThen = plan?.points.filter((p) => p.i <= compare.i).at(-1);
  const stand = planThen ? standing(metric, compare.total, planThen.total, style) : null;
  const write = (n: number) => formatValue(metric, n, style);
  const lines: RunningLine[] = [{ key: "now", name: "This year", points: now.points.map((p) => ({ at: p.i, total: p.total })), end: write(lastNow.total), words: stand?.words ?? null }];
  if (plan && planEnd) lines.push({ key: "plan", name: "Target", points: plan.points.map((p) => ({ at: p.i, total: p.total })), end: write(planEnd.total), words: null });
  if (lastPoints.length) lines.push({ key: "last", name: "Last year", points: lastPoints, end: write(lastPoints.at(-1)!.total), words: null });

  // About five labels along the way, the first period of the year among them.
  const step = Math.max(1, Math.ceil(slots / 6));
  const ticks = Array.from({ length: Math.ceil(slots / step) }, (_, k) => k * step).map((at) => ({ at, label: label(at < starts.length ? starts[at] : lastStarts[at]) }));
  // Projections go on from the last value, period by period, and stop at the first period without one.
  const coming = new Map(finite(input.projections).filter((p) => p.period > lastNow.start).map((p) => [p.period, Number(p.value)]));
  const rest = starts.slice(lastNow.i + 1);
  const ahead = [{ at: lastNow.i, total: lastNow.total }];
  for (const s of rest) {
    const value = coming.get(s);
    if (value === undefined) break;
    ahead.push({ at: ahead.at(-1)!.at + 1, total: ahead.at(-1)!.total + value });
  }
  if (ahead.length > 1) lines.push({ key: "expected", name: "Expected", points: ahead, end: write(ahead.at(-1)!.total), words: null });

  // "At this rate": the same forecast as the Heads-up about a Target (cleanForecast), added up over the rest of the year.
  let rate: RateModel | undefined;
  if (input.rate) {
    const made = atThisRate({ metric, own, soFar: input.soFar ?? [], starts, slotOf, ahead: ahead.length > 1, plan, planEnd, yearStart, today: input.today, style });
    if (made.ok) {
      lines.push(made.line);
      rate = made.rate;
    } else if (made.reason) notes.push(made.reason);
  }

  // The year's expected end against the year's target, only where nothing is missing; else one period's Projection
  // against that period's own target.
  let expected: string | null = null;
  const yearComplete = rest.length > 0 && ahead.length === rest.length + 1 && !now.missing.length && !input.soFar?.includes(lastNow.start) && plan?.points.length === starts.length;
  if (yearComplete) expected = `Expected to end ${against(metric, ahead.at(-1)!.total, oneBound(metric, planEnd!.total), style)!.words}.`;
  else if (planned) {
    const s = rest.filter((s) => coming.has(s) && planned.has(s)).at(-1);
    if (s) expected = `Expected in ${label(s)}: ${against(metric, coming.get(s)!, oneBound(metric, planned.get(s)!), style)!.words}.`;
  }

  const said = lines.map((l) => `${l.name}: ${l.end}${l.words ? ` (${l.words})` : ""}`).join("; ");
  const alt = `Running total of ${metric.name} since the start of ${periodLabel(year, "year", yearStart)}, through ${label(lastNow.start)}, with ${plan && planEnd ? "the target" : "no target"} and last year's. ${said}. ${[expected, rate?.sentence, ...notes].filter(Boolean).join(" ")}`;
  return { ok: true, slots, lines, ticks, status: stand ? (stand.on ? "on" : "off") : null, notes, alt, expected, ...(rate ? { rate } : {}) };
}
