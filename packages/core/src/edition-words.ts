// An Edition's sentences in English (GLOSSARY: Edition, Dashboard Design; spec 0074): the one writer of the sentence
// structures of edition.ts. The words are Ziffr's, never a Dashboard Design file's. Plural and ordinal forms are chosen
// by Intl's rules; numbers and periods are written as everywhere in Ziffr (format.ts, periods.ts). Pure.
import type { Bounds, Change, EditionSentence, Headline, HeadlineQualifier } from "./edition";
import { formatNumber, formatPercent, formatValue } from "./format";
import type { NumberStyle } from "./number-style";
import { periodLabel } from "./periods";
import type { Metric, Period, YearStart } from "./types";

/** What writing needs: the Metrics the sentences name, and how the Workspace writes numbers and years. A CanvasData
 * is one. */
export type EditionWriting = {
  metrics: readonly Pick<Metric, "id" | "name" | "format" | "decimals" | "unit" | "unit_position">[];
  numberStyle: NumberStyle;
  yearStart: YearStart;
};

const CARDINAL = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const ORDINAL = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];
const SUFFIX: Record<string, string> = { one: "st", two: "nd", few: "rd", other: "th" };
const plurals = new Intl.PluralRules("en");
const ordinals = new Intl.PluralRules("en", { type: "ordinal" });

const cardinal = (n: number) => CARDINAL[n] ?? String(n);
const ordinal = (n: number) => ORDINAL[n] || `${n}${SUFFIX[ordinals.select(n)]}`;
const noun = (n: number, one: string) => (plurals.select(n) === "one" ? one : `${one}s`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const USUAL: Record<Period, string> = { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly", year: "yearly" };

type Facts = EditionWriting["metrics"][number];

/** A distance between two values of a Metric: percentage points for a percentage, else in its own units. */
function amount(m: Facts, v: number, w: EditionWriting): string {
  if (m.format !== "percent") return formatValue(m, Math.abs(v), w.numberStyle);
  const digits = new Intl.PluralRules("en", { minimumFractionDigits: m.decimals, maximumFractionDigits: m.decimals });
  return `${formatNumber(Math.abs(v), m.decimals, w.numberStyle)} ${digits.select(Math.abs(v)) === "one" ? "point" : "points"}`;
}

/** How much a value changed, as a headline writes it; the direction is said apart. */
export function writeChange(m: Facts, c: Change, w: EditionWriting): string {
  return c.kind === "percent" ? formatPercent(c.amount, w.numberStyle) : amount(m, c.amount, w);
}

// A target as a noun and its number: a floor is a "target", a ceiling a "limit", two different bounds a "target range".
function aim(m: Facts, t: Bounds, w: EditionWriting): { kind: "floor" | "ceiling" | "exact" | "range"; name: string } {
  const say = (v: number) => formatValue(m, v, w.numberStyle);
  if (t.min !== null && t.max !== null) {
    return t.min === t.max ? { kind: "exact", name: `target of ${say(t.min)}` } : { kind: "range", name: `target range of ${say(t.min)} to ${say(t.max)}` };
  }
  return t.max !== null ? { kind: "ceiling", name: `limit of ${say(t.max)}` } : { kind: "floor", name: `target of ${say(t.min!)}` };
}

// Where a side lies, as a preposition before "its limit of …" or "it".
const beside = (kind: ReturnType<typeof aim>["kind"], side: "below" | "on" | "above") => {
  if (side !== "on") return kind === "ceiling" && side === "above" ? "over" : side;
  if (kind === "range") return "within";
  // On the good side of a single bound: above a floor, under a ceiling.
  return kind === "ceiling" ? "under" : kind === "floor" ? "above" : "on";
};

// The period before, as a sentence names it.
function earlier(start: string, span: Period, w: EditionWriting): string {
  if (span === "day" || span === "week") return `the ${span} before`;
  const label = periodLabel(start, span, w.yearStart);
  return span === "month" ? label.split(" ")[0] : label;
}

function qualifierWords(m: Facts, q: HeadlineQualifier, w: EditionWriting): string {
  if (q.pattern === "record") return `the ${q.side} in ${q.span} ${noun(q.span, q.period)}`;
  if (q.pattern === "streak") return `the ${ordinal(q.count)} ${q.direction} in a row`;
  const a = aim(m, q.target, w);
  if (q.side !== "on") return `${beside(a.kind, q.side)} its ${a.name}`;
  if (a.kind === "ceiling") return `back under its ${a.name}`;
  return a.kind === "range" ? `back within its ${a.name}` : `reaching its ${a.name}`;
}

function headlineWords(m: Facts, h: Headline, w: EditionWriting): string {
  const value = formatValue(m, h.value, w.numberStyle);
  const said = h.change ? `${m.name} ${h.direction} ${writeChange(m, h.change, w)} to ${value}` : `${m.name} held at ${value}`;
  return h.qualifier ? `${said}, ${qualifierWords(m, h.qualifier, w)}` : said;
}

/** One sentence structure of an Edition in English. A headline and a brief end without a full stop. Throws for a
 * Metric the writing does not name, rather than writing a sentence about nothing. */
export function writeEnglish(s: EditionSentence, w: EditionWriting): string {
  const metric = (id: number) => {
    const m = w.metrics.find((x) => x.id === id);
    if (!m) throw new Error("A sentence names a Metric that was not given.");
    return m;
  };
  const value = (id: number, v: number) => formatValue(metric(id), v, w.numberStyle);
  switch (s.pattern) {
    case "headline":
      return headlineWords(metric(s.metric), s, w);
    case "difference": {
      const before = earlier(s.previousPeriod, s.period, w);
      if (s.amount === 0) return `That is the same as ${s.period === "day" || s.period === "week" ? "" : "in "}${before}.`;
      return `That is ${amount(metric(s.metric), s.amount, w)} ${s.amount > 0 ? "more" : "less"} than ${before}’s ${value(s.metric, s.previous)}.`;
    }
    case "target": {
      const m = metric(s.metric);
      const a = aim(m, s.target, w);
      const onBound = s.side === "on" && (s.value === s.target.min || s.value === s.target.max);
      const first = s.side === "on" && a.kind === "range" ? `It is within its ${a.name}.`
        : onBound ? `It is exactly ${a.kind === "ceiling" ? "at" : "on"} its ${a.name}.`
        : `It is ${amount(m, s.gap, w)} ${beside(a.kind, s.side)} its ${a.name}.`;
      const from = s.crossedFrom;
      if (!from) return first;
      const then = capital(earlier(from.period, from.span, w));
      const changed = from.target.min !== s.target.min || from.target.max !== s.target.max;
      // Where the target moved, the period before is judged against its own, which is then named.
      const old = aim(m, from.target, w);
      // A value exactly on the target was neither above nor under it.
      const was = from.onBound && from.side === "on" ? "exactly at" : beside(old.kind, from.side);
      const second = changed ? `${then} was ${was} its own ${old.name}.` : `${then} was ${was} it.`;
      return `${first} ${second}`;
    }
    case "yearEarlier": {
      const when = s.period === "month" || s.period === "quarter" ? `In ${periodLabel(s.yearPeriod, s.period, w.yearStart)}` : "A year earlier";
      return `${when} it was ${value(s.metric, s.value)}.`;
    }
    case "streakRunning":
      return `It has ${s.direction === "rise" ? "risen" : "fallen"} ${cardinal(s.count)} ${noun(s.count, s.period)} running.`;
    case "quietHeadline": {
      const name = s.period === "day" || s.period === "week" ? s.period : s.period === "month" ? earlier(s.editionPeriod, s.period, w) : periodLabel(s.editionPeriod, s.period, w.yearStart);
      return `A quiet ${name}: no number moved unusually`;
    }
    case "quietLargest": {
      const said = `The largest move was ${metric(s.headline.metric).name}, which ${headlineWords(metric(s.headline.metric), s.headline, w).slice(metric(s.headline.metric).name.length + 1)}.`;
      return s.times === null ? said : `${said} That is ${formatNumber(s.times, 1, w.numberStyle)} times its usual ${USUAL[s.period]} change.`;
    }
    case "quietTargets": {
      const first = `${s.on} of the ${s.of} ${noun(s.of, "number")} with a target ${plurals.select(s.on) === "one" ? "is" : "are"} on the right side of it`;
      const before = earlier(s.previousPeriod, s.period, w);
      const when = s.period === "day" || s.period === "week" ? before : `in ${before}`;
      const second = s.before === 0 ? (s.on === 0 ? "none was either" : "none was")
        : s.sameOnes ? `it was the same ${cardinal(s.before)}`
        : s.before === s.on ? `it was also ${cardinal(s.before)}`
        : `${cardinal(s.before)} ${plurals.select(s.before) === "one" ? "was" : "were"}`;
      return `${first}; ${when} ${second}.`;
    }
    case "quietAwaited":
      return `${capital(cardinal(s.count))} ${noun(s.count, "value")} ${plurals.select(s.count) === "one" ? "is" : "are"} still to come.`;
  }
}
