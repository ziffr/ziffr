// Reading values nobody asked for (spec 0077, "Capture"; GLOSSARY: Metric, Other Name, Period): which of the
// sender's Metrics a message names, in any script and also when short, and the value and period beside the name. A
// message may hold several values: it is cut into parts first, and each part is read on its own. Rules read the
// message, nothing guesses: every piece of a part must be a Metric's name, a period, one number, that Metric's unit or
// plain punctuation, and anything left over is asked about. Pure and without a database; it records nothing and
// decides nobody's rights: the caller passes only Metrics the sender submits to.
// Security: the message is untrusted. Its length is bounded before anything runs over it, names are looked for as
// plain text (never as a pattern or a query filter), and only the one reader's fixed patterns are matched against it.
import { parseISO } from "date-fns";
import { DEFAULT_ANSWER_LANGUAGES, findPeriodWords, numbersIn, readAnswer, type AnswerContext, type AnswerReading } from "./numbers";
import { periodStart, type YearStart } from "./periods";
import type { Metric, Period } from "./types";

/** The longest message read, in characters: ten values with their words fit well within it. */
export const CAPTURE_CHARS = 500;
/** The most values one message may hold. */
export const CAPTURE_VALUES = 10;

/** One Metric the sender submits to, as a message may name it. */
export type CaptureFigure = Pick<Metric, "name" | "unit" | "format" | "period"> & {
  /** The caller's own id for it; the reading names figures by it. */
  id: number;
  otherNames: readonly string[];
  rule: Metric["submission_rule"];
};

/** What a message is read with. */
export type CaptureContext = Pick<AnswerContext, "style" | "languages" | "monthFirst"> & {
  /** The Workspace's day, as yyyy-mm-dd. */
  today: string;
  /** The Workspace's year start for a Metric of this Period. */
  yearStartOf: (period: Period) => YearStart;
};

/** Why the words beside a Metric's name do not settle one value. */
export type CaptureValueProblem = "no_number" | "several_numbers" | "unreadable_number";

/** Why the words beside a Metric's name do not settle one period. */
export type CapturePeriodProblem = Exclude<Extract<AnswerReading, { ok: false }>["reason"], CaptureValueProblem | "other_period">;

/** What a message says. Figures are named by their ids, in the order they were given.
 * `value` and `which_metric` carry the number and, if the message names one, the first day of the period; a
 * `which_metric` holds one entry per figure that would read the whole message, each as that figure reads it. */
export type CaptureReading =
  | ({ kind: "value" } & CaptureFit)
  | { kind: "which_metric"; fits: CaptureFit[] }
  | { kind: "which_value"; figures: number[]; why: CaptureValueProblem }
  | { kind: "which_period"; figures: number[]; why: CapturePeriodProblem }
  /** Something is left over that cannot be placed: `words` are the message's own, for asking back to its sender. */
  | { kind: "unclear"; figures: number[]; why: "unread_words" | "too_long"; words: string[] }
  | { kind: "no_match" };

/** One figure's reading of a whole message. */
export type CaptureFit = {
  figure: number;
  value: number;
  /** The first day of the period the message names, or null when it names none. */
  period: string | null;
};

/** Stands for words already placed (a name, a unit) and for a line break: no pattern reads across it. */
const PLACED = "\u0000";
/** Marks that change how neighbouring characters join or are drawn. */
const JOINERS = /[\u200C\u200D\uFE0F]/g;
/** What may be left of a message once its name, period, number and unit are placed. */
const REST = /^[\s\u0000:=,;.!。、،؛]*$/u;
/** Scripts written without spaces between words, so a name may stand right beside other letters or digits. */
const UNSPACED = /[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script_Extensions=Thai}\p{Script_Extensions=Lao}\p{Script_Extensions=Khmer}\p{Script_Extensions=Myanmar}]/u;
const WORDLY = /[\p{L}\p{M}\p{N}]/u;
const DIGIT = /\p{N}/u;
/** Units written other ways too: the sign, the code and the word people say aloud ("450 euros", dictated). A dollar
 * sign is left alone: it names more than one currency. Only the Metric's own unit opens these ways, never another's. */
const SAME_UNIT: Record<string, string[]> = {
  "€": ["eur", "euro", "euros"],
  eur: ["€", "euro", "euros"],
  "£": ["gbp", "pound", "pounds"],
  gbp: ["£", "pound", "pounds"],
};

/** A text folded for comparing (compatibility forms and capitals aside, white space as one space), with the stretch of
 * the text each folded unit came from. */
type Folded = { text: string; from: number[]; to: number[] };

/** Folds a text one character at a time, so that a place found in the folded text is a place in the text. */
function fold(text: string): Folded {
  const out: Folded = { text: "", from: [], to: [] };
  let at = 0;
  for (const char of text) {
    const end = at + char.length;
    let f = char.normalize("NFKC").replace(JOINERS, "").toLowerCase().replace(/ς/g, "σ");
    if (char !== PLACED && /^\s+$/u.test(char)) f = " ";
    if (f === " " && out.text.endsWith(" ")) out.to[out.to.length - 1] = end;
    else
      for (let i = 0; i < f.length; i++) {
        out.text += f[i];
        out.from.push(at);
        out.to.push(end);
      }
    at = end;
  }
  return out;
}

/** The character before and after a stretch, whole even outside the Basic Multilingual Plane. */
const before = (s: string, at: number) => [...s.slice(Math.max(0, at - 2), at)].pop() ?? "";
const after = (s: string, at: number) => [...s.slice(at, at + 2)][0] ?? "";

type Stretch = { from: number; to: number };

/** Where a folded needle stands in a folded text on whole characters, as stretches of the text itself. `edge` says
 * whether the neighbours allow it. */
function places(hay: Folded, needle: string, edge: (start: number, end: number) => boolean): Stretch[] {
  const out: Stretch[] = [];
  if (!needle) return out;
  for (let i = hay.text.indexOf(needle); i >= 0; i = hay.text.indexOf(needle, i + 1)) {
    const end = i + needle.length;
    // Never half of one character that folds to several.
    if ((i > 0 && hay.from[i] === hay.from[i - 1]) || (end < hay.text.length && hay.from[end] === hay.from[end - 1])) continue;
    if (edge(i, end)) out.push({ from: hay.from[i], to: hay.to[end - 1] });
  }
  return out;
}

/** Whether a name starting at `start` and ending at `end` of a folded text stands as words of its own. A number may be
 * written against the front of a name that starts with a letter ("1233kcal"). */
function nameEdges(hay: string, start: number, end: number): boolean {
  const first = after(hay, start);
  const last = before(hay, end);
  const left = before(hay, start);
  const right = after(hay, end);
  const open = (inner: string, outer: string) => !WORDLY.test(outer) || !WORDLY.test(inner) || UNSPACED.test(inner) || UNSPACED.test(outer);
  const glued = () => /\p{L}/u.test(first) && /(?:^|[ \u0000:=])[+\-−]?\d+(?:[.,'’]\d+)*$/u.test(hay.slice(0, start));
  return (open(first, left) || (DIGIT.test(left) && glued())) && open(last, right);
}

/** The text with these stretches placed, longest first and none overlapping. */
function place(text: string, found: Stretch[]): string {
  const kept: Stretch[] = [];
  for (const s of [...found].sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from))
    if (!kept.some((k) => s.from < k.to && k.from < s.to)) kept.push(s);
  let out = "";
  let at = 0;
  for (const s of kept.sort((a, b) => a.from - b.from)) {
    out += text.slice(at, s.from) + PLACED;
    at = s.to;
  }
  return out + text.slice(at);
}

/** Where the message names a figure. A name of digits and punctuation alone is never looked for: digits are values. */
function named(message: Folded, figure: Pick<CaptureFigure, "name" | "otherNames">): Stretch[] {
  return [figure.name, ...figure.otherNames].flatMap((name) => {
    const needle = fold(name.normalize("NFC")).text.trim();
    return /[\p{L}\p{S}]/u.test(needle) ? places(message, needle, (a, b) => nameEdges(message.text, a, b)) : [];
  });
}

/** The ways a figure's unit may be written beside its value, folded. */
function unitsOf(figure: CaptureFigure): string[] {
  const unit = fold(figure.unit.normalize("NFC")).text.trim();
  const units = unit ? [unit] : [];
  if (Object.hasOwn(SAME_UNIT, unit)) units.push(...SAME_UNIT[unit]);
  if (figure.format === "percent" && unit !== "%") units.push("%");
  return units;
}

/** Whether a unit may stand beside this character of a folded text. */
const apart = (c: string) => !/[\p{L}\p{M}]/u.test(c) || UNSPACED.test(c);

/** Where a folded text writes one of a figure's units. */
const unitPlaces = (folded: Folded, units: string[]): Stretch[] =>
  units.flatMap((u) => places(folded, u, (a, b) => apart(before(folded.text, a)) && apart(after(folded.text, b))));

type Fit =
  | { ok: true; value: number; period: string | null }
  | { ok: false; kind: "which_value"; why: CaptureValueProblem }
  | { ok: false; kind: "which_period"; why: CapturePeriodProblem }
  | { ok: false; kind: "unclear"; words: string[] };

/** How one figure reads what is left of the message once its names are placed. */
function readFor(rest: string, figure: CaptureFigure, ctx: CaptureContext): Fit {
  const units = unitsOf(figure);
  // "5M" beside a unit of "m" or "k" is five metres or five million: asked about.
  if (units.some((u) => u === "k" || u === "m") && /\d\s?[kKM](?!\p{L})/u.test(rest)) return { ok: false, kind: "unclear", words: [figure.unit] };
  // The same for billions beside a unit of "bn".
  if (units.includes("bn") && /\d\s?bn(?!\p{L})/u.test(rest)) return { ok: false, kind: "unclear", words: [figure.unit] };
  const folded = fold(rest);
  const text = place(rest, unitPlaces(folded, units));
  const yearStart = ctx.yearStartOf(figure.period);
  const languages = ctx.languages ?? DEFAULT_ANSWER_LANGUAGES;
  const reading = readAnswer(text, { style: ctx.style, today: ctx.today, period: figure.period, yearStart, languages, monthFirst: ctx.monthFirst });
  // What the period words and numbers do not cover must be punctuation; otherwise the reading may rest on a guess.
  let left = text;
  for (const w of findPeriodWords(text, ctx.today, yearStart, languages, ctx.monthFirst ?? false)) left = left.slice(0, w.from) + PLACED.repeat(w.to - w.from) + left.slice(w.to);
  const numbers = numbersIn(left, ctx.style);
  for (const n of numbers) left = left.slice(0, n.from) + PLACED.repeat(n.to - n.from) + left.slice(n.to);
  if (!REST.test(left)) return { ok: false, kind: "unclear", words: left.split(/[\s\u0000]+/u).filter((w) => w && !REST.test(w)) };
  if (!reading.ok) {
    if (reading.reason === "no_number" || reading.reason === "several_numbers" || reading.reason === "unreadable_number") return { ok: false, kind: "which_value", why: reading.reason };
    // Without a Prompt's period there is no other period to differ from.
    return { ok: false, kind: "which_period", why: reading.reason as CapturePeriodProblem };
  }
  // "+300" says "add": only a Metric that adds does what the words say.
  if (figure.rule !== "add" && numbers.some((n) => n.text.startsWith("+"))) return { ok: false, kind: "unclear", words: numbers.map((n) => n.text) };
  return { ok: true, value: reading.value, period: reading.named ? reading.period : null };
}

/** The message as it is read: composed characters, full-width forms as plain ones, each line break a wall. */
function prepared(message: string): string {
  return message
    .normalize("NFC")
    .replaceAll(PLACED, "?")
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\r\n\v\f\u0085\u2028\u2029]+/g, PLACED)
    .trim();
}

/** One part of a message: the sender's words for one value, and the words elsewhere in the message that name a
 * period. */
export type CapturePart = { words: string; periodsElsewhere: string[] };

/** A message cut into the parts that are read one by one, or why none of it is read. */
export type CaptureSplit = { ok: true; parts: CapturePart[] } | { ok: false; why: "too_long" | "too_many" };

/** What may stand between two values. A line break is held as `PLACED`. */
const SEPARATOR = /[\u0000,;、،؛]/u;
/** The separators that may also be a mark inside a number. */
const COMMA = /[,、،]/u;
const ASCII_DIGIT = /^[0-9]$/;

/** The text with these stretches overwritten, so that every place keeps its position. */
function blank(text: string, stretches: Stretch[]): string {
  let out = text;
  for (const s of stretches) out = out.slice(0, s.from) + PLACED.repeat(s.to - s.from) + out.slice(s.to);
  return out;
}

/** A stretch between two separators: whether it names a figure, holds a number or a period, and whether it has words
 * or digits beside those. */
type Segment = Stretch & { named: boolean; numbered: boolean; dated: boolean; worded: boolean };

/** Whether a segment is only a period's words, which belongs to a value rather than being one. */
const onlyDated = (s: Segment) => s.dated && !s.named && !s.numbered && !s.worded;
/** Whether a segment may be one half of a value: a name with nothing else, or a number without a name. */
const half = (s: Segment) => (s.named ? !s.numbered && !s.worded : s.numbered);

/** The period words of a text. A year on its own is left out: beside a Metric's name it is as likely the value. */
export function periodWordsIn(text: string, ctx: CaptureContext) {
  return findPeriodWords(text, ctx.today, ctx.yearStartOf("day"), ctx.languages ?? DEFAULT_ANSWER_LANGUAGES, ctx.monthFirst ?? false).filter((w) => !/^\d{4}$/.test(w.text));
}

/** Joins each half of a value with its other half: "kcal" on one line and "1233" on the next. Only where a whole run
 * of halves, with nothing but period words between them, pairs off in one order; otherwise each stays alone and is
 * asked about, since any pairing would be a guess. Takes the segments in order and returns those that are not only a
 * period's words. */
function pairHalves(segments: Segment[]): Segment[] {
  const list = segments.filter((s) => !onlyDated(s));
  const out: Segment[] = [];
  for (let i = 0; i < list.length; ) {
    let end = i;
    while (end < list.length && half(list[end])) end++;
    const run = list.slice(i, end);
    if (!run.length) {
      out.push(list[i++]);
      continue;
    }
    const pairs = run.length % 2 === 0 && run.every((s, j) => s.named === (j % 2 === 0 ? run[0].named : !run[0].named));
    if (pairs) for (let j = 0; j < run.length; j += 2) out.push({ ...run[j], to: run[j + 1].to, named: true, numbered: true });
    else out.push(...run);
    i = end;
  }
  return out;
}

/** Whether one piece of a message may correct the value of another ("steps 5000, actually 7000", "nein 6000"), so that
 * recording the other would be a guess. No words are looked for, in any language; the shape of the pieces decides:
 * a number with other words and no name; where something could be recorded, a number with no name that no other
 * Metric's unit sets apart; and, for a Metric named in two parts, other words in one of them or between them.
 * `pieces` are the message's stretches, `parts` the same with halves joined, `figuresIn` the figures a stretch names,
 * and `beside` the figures (of those given) whose unit a stretch writes, with whether other words are left in it. */
function mayCorrect(
  pieces: readonly Segment[],
  parts: readonly Segment[],
  figures: readonly CaptureFigure[],
  figuresIn: (s: Stretch) => CaptureFigure[],
  beside: (s: Stretch, among: readonly CaptureFigure[]) => { units: CaptureFigure[]; words: boolean },
): boolean {
  if (pieces.some((s) => !s.named && s.numbered && beside(s, figures).words)) return true;
  const of = parts.map(figuresIn);
  const mentioned = new Set(of.flat());
  const units = parts.map((p) => (!p.named && p.numbered ? beside(p, figures).units : null));
  // A part may be recorded when it names a Metric, or has a unit whose Metric may have been chosen before.
  const recordable = parts.some((p, i) => p.numbered && (p.named || !!units[i]?.length));
  if (recordable && units.some((u) => u && (!u.length || u.some((f) => mentioned.has(f))))) return true;
  const again = of.map((mine, i) => of.some((other, j) => i !== j && other.some((f) => mine.includes(f))));
  if (parts.some((p, i) => again[i] && p.numbered && beside(p, of[i]).words)) return true;
  return again.includes(true) && parts.some((p) => !p.named && !p.numbered);
}

/** A message with no separator ("mood 4 energy 3", as dictation gives it) cut where each Metric's name starts, or null
 * where that would be a guess. It is cut only when the message opens with a name, every Metric is named in one run
 * (a name and its Other Names side by side), and each part holds one number and no other word than its own Metric's
 * name and unit; a period's word is a word, so "yesterday" is asked about. Whatever else it is, the message is read
 * whole, and asked about. A number written with a comma has a separator and is never cut here. */
function splitAtNames(text: string, figures: readonly CaptureFigure[], ctx: CaptureContext): CaptureSplit | null {
  const folded = fold(text);
  const spans = figures
    .flatMap((figure) => named(folded, figure).map((at) => ({ figure, ...at })))
    .sort((a, b) => a.from - b.from);
  if (spans.length < 2) return null;
  // A name inside another ("body weight", "weight") ends the outer name's part before any number: it is asked about.
  // `text` is trimmed, so anything before the first name is a word.
  if (spans[0].from > 0) return null;
  // Runs of one Metric's names, each ending where the next run's first name starts.
  const runs: { figure: CaptureFigure; from: number; spans: Stretch[] }[] = [];
  for (const s of spans) {
    const last = runs[runs.length - 1];
    if (last?.figure === s.figure) last.spans.push(s);
    else runs.push({ figure: s.figure, from: s.from, spans: [s] });
  }
  if (new Set(runs.map((r) => r.figure)).size !== runs.length) return null;
  const parts: CapturePart[] = [];
  for (const [i, run] of runs.entries()) {
    const to = runs[i + 1]?.from ?? text.length;
    const rest = blank(text.slice(0, to), run.spans).slice(run.from);
    // Units first: "81kg" is a number with its unit.
    const unitless = blank(rest, unitPlaces(fold(rest), unitsOf(run.figure)));
    const numbers = numbersIn(unitless, ctx.style);
    if (numbers.length !== 1 || /\p{L}/u.test(blank(unitless, numbers))) return null;
    parts.push({ words: text.slice(run.from, to).trim(), periodsElsewhere: [] });
  }
  if (parts.length > CAPTURE_VALUES) return { ok: false, why: "too_many" };
  return { ok: true, parts };
}

/** Cuts a message into the parts that each hold one value, at line breaks, semicolons and commas. A separator inside a
 * name or a period's words cuts nothing, and neither does a comma between two digits. A comma after one number and
 * before another that names nothing of its own ("81, 5") may be a mark inside one number, so both stay together and are
 * asked about. A message with at most one value is one part, the whole message, and so is one where a piece may correct
 * another (`mayCorrect`): it is then asked about and nothing of it is recorded. `figures` are all the sender submits to,
 * so that a part is the same whichever of them takes values this way. */
export function splitCapture(message: string, figures: readonly CaptureFigure[], ctx: CaptureContext): CaptureSplit {
  // Counted before anything is done with the text.
  if (message.length > CAPTURE_CHARS) return { ok: false, why: "too_long" };
  const whole: CaptureSplit = { ok: true, parts: [{ words: message, periodsElsewhere: [] }] };
  const text = prepared(message);
  if (!SEPARATOR.test(text)) return splitAtNames(text, figures, ctx) ?? whole;
  const folded = fold(text);
  const mentions = figures.map((figure) => ({ figure, at: named(folded, figure) }));
  const names = mentions.flatMap((m) => m.at);
  const withoutNames = blank(text, names);
  const periods = periodWordsIn(withoutNames, ctx);
  const bare = blank(withoutNames, periods);
  const held: Stretch[] = [...names, ...periods];
  const overlaps = (list: readonly Stretch[], s: Stretch) => list.some((n) => n.from < s.to && s.from < n.to);

  const segments: Segment[] = [];
  let from = 0;
  const close = (to: number) => {
    const s = { from, to };
    if (REST.test(text.slice(from, to))) return;
    const left = bare.slice(from, to);
    segments.push({ ...s, named: overlaps(names, s), numbered: DIGIT.test(left), dated: overlaps(periods, s), worded: /\p{L}/u.test(left) });
  };
  for (let i = 0; i < text.length; i++) {
    if (!SEPARATOR.test(text[i]) || overlaps(held, { from: i, to: i + 1 })) continue;
    if (COMMA.test(text[i]) && ASCII_DIGIT.test(text[i - 1] ?? "") && ASCII_DIGIT.test(text[i + 1] ?? "")) continue;
    close(i);
    from = i + 1;
  }
  close(text.length);

  const kept: Segment[] = [];
  for (const s of segments) {
    const last = kept[kept.length - 1];
    const oneNumber =
      last && !s.named && [...text.slice(last.to, s.from)].every((c) => COMMA.test(c) || (c !== PLACED && /\s/u.test(c))) &&
      /\p{N}\s?(?:[kKM]|bn)?\s*$/u.test(bare.slice(last.from, last.to)) && /^\s*[+\-−]?\p{N}/u.test(bare.slice(s.from, s.to));
    if (oneNumber) kept[kept.length - 1] = { ...last, to: s.to, dated: last.dated || s.dated, worded: last.worded || s.worded };
    else kept.push(s);
  }

  const found = pairHalves(kept);
  // One value: the whole message is read, so that every other word in it counts against it. Words that are neither a
  // value nor only a period are otherwise a part of their own, to be asked about.
  if (found.filter((part) => part.named || part.numbered).length < 2) return whole;
  if (found.length > CAPTURE_VALUES) return { ok: false, why: "too_many" };
  const figuresIn = (s: Stretch) => mentions.filter((m) => overlaps(m.at, s)).map((m) => m.figure);
  const beside = (s: Stretch, among: readonly CaptureFigure[]) => {
    const piece = bare.slice(s.from, s.to);
    const inPiece = fold(piece);
    const written = among.map((figure) => ({ figure, at: unitPlaces(inPiece, unitsOf(figure)) })).filter((u) => u.at.length > 0);
    // Units first: a number with its unit against it ("81kg") is read as a number only then.
    const left = blank(piece, written.flatMap((u) => u.at));
    return { units: written.map((u) => u.figure), words: /\p{L}/u.test(blank(left, numbersIn(left, ctx.style))) };
  };
  if (mayCorrect(kept, found, figures, figuresIn, beside)) return whole;
  return {
    ok: true,
    parts: found.map((part) => ({
      words: text.slice(part.from, part.to).replaceAll(PLACED, "\n").trim(),
      periodsElsewhere: periods.filter((p) => p.from >= part.to || p.to <= part.from).map((p) => p.text),
    })),
  };
}

/** The periods of this length that these period words name, as first days: the same span, or a day inside one. Words
 * for a longer or shorter span, and days that do not exist, name none. */
export function periodsNamed(words: readonly string[], period: Period, ctx: CaptureContext): string[] {
  const yearStart = ctx.yearStartOf(period);
  const found = words.flatMap((text) => findPeriodWords(text, ctx.today, yearStart, ctx.languages ?? DEFAULT_ANSWER_LANGUAGES, ctx.monthFirst ?? false));
  const starts = found.flatMap((w) => (w.start !== null && (w.span === period || w.span === "day") ? [periodStart(parseISO(w.start), period, yearStart)] : []));
  return [...new Set(starts)].sort();
}

/** What a part of a message calls the figures it fits, as a choice between them is remembered: the names it gives
 * them, else the unit beside its value, folded. Empty where there is neither (a bare number says nothing a choice could
 * be for) or where the words are longer than `most`. */
export function chosenWords(part: string, fitting: readonly CaptureFigure[], most: number): string {
  if (part.length > CAPTURE_CHARS) return "";
  const text = prepared(part);
  const folded = fold(text);
  const names = fitting.flatMap((f) => named(folded, f));
  const found = names.length ? names : fitting.flatMap((f) => unitPlaces(folded, unitsOf(f)));
  const kept: Stretch[] = [];
  for (const s of found.sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from))
    if (!kept.some((k) => s.from < k.to && k.from < s.to)) kept.push(s);
  const words = [...new Set(kept.sort((a, b) => a.from - b.from).map((s) => fold(text.slice(s.from, s.to)).text.trim()))].join(" ");
  return words.length > most ? "" : words;
}

/** Reads one message for one value among the figures its sender may send to. A figure counts when the message names it
 * and its reading places everything; one such figure is the value, several are asked about. A message that names no
 * figure but is otherwise a value asks which figure is meant, even when there is only one. */
export function readCapture(message: string, figures: readonly CaptureFigure[], ctx: CaptureContext): CaptureReading {
  // Counted before anything is done with the text.
  if (message.length > CAPTURE_CHARS) return { kind: "unclear", figures: [], why: "too_long", words: [] };
  const text = prepared(message);
  const folded = fold(text);
  const mentioned = figures.map((figure) => ({ figure, at: named(folded, figure) })).filter((m) => m.at.length > 0);

  if (!mentioned.length) {
    if (!/\d/.test(text)) return { kind: "no_match" };
    // Figures that read alike are read once, however many the sender has.
    const alike = new Map<string, Fit>();
    const fits = figures.flatMap((figure) => {
      const key = JSON.stringify([figure.unit, figure.format, figure.period, figure.rule]);
      const r = alike.get(key) ?? readFor(text, figure, ctx);
      alike.set(key, r);
      return r.ok ? [{ figure: figure.id, value: r.value, period: r.period }] : [];
    });
    return fits.length ? { kind: "which_metric", fits } : { kind: "no_match" };
  }

  const read = mentioned.map((m) => ({ id: m.figure.id, r: readFor(place(text, m.at), m.figure, ctx) }));
  const fits = read.flatMap(({ id, r }) => (r.ok ? [{ figure: id, value: r.value, period: r.period }] : []));
  if (fits.length === 1) return { kind: "value", ...fits[0] };
  if (fits.length > 1) return { kind: "which_metric", fits };
  for (const { r } of read) {
    if (r.ok || r.kind === "unclear") continue;
    const same = read.filter((o) => !o.r.ok && o.r.kind === r.kind && o.r.why === r.why).map((o) => o.id);
    return r.kind === "which_value" ? { kind: "which_value", figures: same, why: r.why } : { kind: "which_period", figures: same, why: r.why };
  }
  // The figure whose name explains the most leaves the fewest words.
  const words = read.map(({ r }) => (!r.ok && r.kind === "unclear" ? r.words : [])).sort((a, b) => a.join("").length - b.join("").length)[0] ?? [];
  return { kind: "unclear", figures: read.map((o) => o.id), why: "unread_words", words };
}

/** The most characters a person's words for one Metric may have. */
export const METRIC_WORDS_CHARS = 200;

/** The figures these words name, when the words are a name or Other Name and nothing else (spec 0077, #1548), each
 * found as it is found in a message. Words left over ("calories burned" beside "Calories") name nothing. */
export function figuresNamed<F extends Pick<CaptureFigure, "name" | "otherNames">>(words: string, figures: readonly F[]): F[] {
  if (words.length > METRIC_WORDS_CHARS) return [];
  const text = prepared(words);
  const folded = fold(text);
  return figures.filter((figure) => {
    const at = named(folded, figure);
    return at.length > 0 && REST.test(place(text, at));
  });
}

/** The figures a message names beside any other words, by name or Other Name, as a reply is matched to one of its
 * sender's Metrics. A name lying wholly inside a longer name of another figure is that one's ("Calories" in "calories
 * burned"). A message longer than `CAPTURE_CHARS` names none. The caller passes only what the sender may send to. */
export function figuresMentioned<F extends Pick<CaptureFigure, "name" | "otherNames">>(message: string, figures: readonly F[]): F[] {
  // Counted before anything is done with the text.
  if (message.length > CAPTURE_CHARS) return [];
  const folded = fold(prepared(message));
  const found = figures.map((figure) => ({ figure, at: named(folded, figure) }));
  const all = found.flatMap((f) => f.at);
  const inLonger = (s: Stretch) => all.some((o) => o.from <= s.from && s.to <= o.to && o.to - o.from > s.to - s.from);
  return found.filter((f) => f.at.some((s) => !inLonger(s))).map((f) => f.figure);
}
