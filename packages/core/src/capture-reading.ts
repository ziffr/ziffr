// Reading a value nobody asked for (spec 0077, "Capture"; GLOSSARY: Metric, Other Name, Period): which of the
// sender's Metrics a message names, in any script and also when short, and the value and period beside the name. Rules
// read the message, nothing guesses: every part of it must be a Metric's name, a period, one number, that Metric's
// unit or plain punctuation, and anything left over is asked about. Pure and without a database; it records nothing and
// decides nobody's rights: the caller passes only Metrics the sender submits to.
// Security: the message is untrusted. Its length is bounded before anything runs over it, names are looked for as
// plain text (never as a pattern or a query filter), and only the one reader's fixed patterns are matched against it.
import { DEFAULT_ANSWER_LANGUAGES, findPeriodWords, numbersIn, readAnswer, type AnswerContext, type AnswerReading } from "./numbers";
import type { YearStart } from "./periods";
import type { Metric, Period } from "./types";

/** The longest message read, in characters: a value with its words is far shorter. */
export const CAPTURE_CHARS = 500;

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
const REST = /^[\s\u0000:=,.!。、]*$/u;
/** Scripts written without spaces between words, so a name may stand right beside other letters or digits. */
const UNSPACED = /[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script_Extensions=Thai}\p{Script_Extensions=Lao}\p{Script_Extensions=Khmer}\p{Script_Extensions=Myanmar}]/u;
const WORDLY = /[\p{L}\p{M}\p{N}]/u;
const DIGIT = /\p{N}/u;
/** Units written two ways. A dollar sign is left alone: it names more than one currency. */
const SAME_UNIT: Record<string, string> = { "€": "eur", eur: "€", "£": "gbp", gbp: "£" };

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
  if (Object.hasOwn(SAME_UNIT, unit)) units.push(SAME_UNIT[unit]);
  if (figure.format === "percent" && unit !== "%") units.push("%");
  return units;
}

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
  const folded = fold(rest);
  const apart = (c: string) => !/[\p{L}\p{M}]/u.test(c) || UNSPACED.test(c);
  const text = place(rest, units.flatMap((u) => places(folded, u, (a, b) => apart(before(folded.text, a)) && apart(after(folded.text, b)))));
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
    const fits = figures.flatMap((figure) => {
      const r = readFor(text, figure, ctx);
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
