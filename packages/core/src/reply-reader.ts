// The reply reader (spec 0064, "Reading a reply" and "The offer"; GLOSSARY: Prompt, Breakdown, In-period Aggregation,
// Answer Language): what a text reply to a Prompt for one figure or several says, as values, notes, a question back or
// nothing. Pure and without a database. It records nothing and decides nobody's rights: the caller says which figures
// the sender was asked for and records through the core. Numbers and periods are read by the one reader (numbers.ts)
// and rows by parse.ts. The reply is untrusted text, so its length is bounded before any pattern runs over it.
import { findPeriodWords, numbersIn, otherStyleReading, readAnswer, DEFAULT_ANSWER_LANGUAGES, type AnswerContext, type AnswerReading, type NumberInText, type PeriodWords } from "./numbers";
import { NUMBER_STYLE_MARKS } from "./number-style";
import { parseBreakdown, readRow } from "./parse";
import { periodStart } from "./periods";
import { isGreeting, isSignature, newText, noteFrom, plainLine, replyWords, type ReplyNote } from "./reply-cleaning";
import type { SubmissionRule } from "./types";

/** One figure a reply may answer, in the order the message lists them: "1:" is the first. */
export type ReplyFigure = {
  /** The Metric's full name, as the message wrote it. */
  name: string;
  /** The Metric's Other Names, which name it as its name does. */
  otherNames?: readonly string[];
  /** The Metric's unit, which may stand beside a number that is otherwise alone. */
  unit?: string;
  period: AnswerContext["period"];
  /** The first day of the period asked for. */
  promptPeriod?: string | null;
  /** The figure's value for that period once this person's value for it is in, by whichever way; null while open. */
  value: number | null;
  rule: SubmissionRule;
  /** Whether the period is locked, so that a new value is only proposed. */
  locked?: boolean;
  /** A number of the message that takes nothing by this reply (no longer asked, or only on the form): its line is
   * reported as `closed` and it is never filled in order. */
  closed?: boolean;
};

/** What a reply is read with. */
export type ReplyContext = Pick<AnswerContext, "style" | "today" | "yearStart" | "languages" | "monthFirst"> & {
  /** The figures the message asked this person for and numbered; at least one. */
  figures: readonly ReplyFigure[];
  /** Whether the reply is an email, which is cleaned of quoted text, greeting and signature; a chat message is taken whole. */
  email: boolean;
  /** Whether the message numbered its figures (a Combined Prompt), so that "1:" is read also when it holds only one. */
  numbered?: boolean;
  /** The sender's name, a line of which ends an email's note. */
  senderName?: string | null;
  /** The offer made to this person in this place that is still open, if any. */
  openOffer?: { figure: number; value: number } | null;
  /** The one figure the reply answers by where it was sent, as a reply to the question about it: words that could mean
   * several figures mean this one. */
  meant?: number;
};

/** Why a number was not read: readAnswer's refusals. */
type Unread = Extract<AnswerReading, { ok: false }>;

/** A value a reply gives for a figure (an index into the figures). */
export type ReplyValue = {
  figure: number;
  value: number;
  period: string;
  named: PeriodWords | null;
  /** The words that are the value, which read as today's answer to give this value: what is submitted. */
  answer: string;
  /** The rows, when the value is a Breakdown's. */
  rows: { label: string; value: number }[] | null;
  note: ReplyNote | null;
  /** The words under the value asked something: they are no note, and the answer says so. */
  asked?: true;
};

/** A change offered after a note that holds one other number: taken by "yes", worded by `how`. */
export type ReplyOffer = { figure: number; value: number; how: "overwrite" | "add" | "keep_both" | "correction" };

/** What a reply says. */
export type ReplyReading =
  /** Values to record; in a message for several figures also notes for figures already in, lines that named a figure
   * but could not be read, figures named that take nothing by reply, and the figures still open afterwards. `skipped`
   * are figures already in whose plain number, taken in order, is left aside; `unplaced` says the reply holds plain
   * numbers that cannot be told apart by their order, so nothing of it is taken and Ziffr asks which is which. */
  | { kind: "values"; values: ReplyValue[]; notes: { figure: number; note: ReplyNote; holdsNumber: boolean }[]; unread: { figure: number; reading: Unread; answer: string }[]; closed: number[]; open: number[]; skipped?: number[]; unplaced?: boolean }
  /** One figure: nothing is recorded, and `reading` says what to answer or ask back. */
  // `logged` is the reply as the intake log may keep it, where a note on the value line was cut off.
  | { kind: "not_read"; figure: number; reading: Unread; logged?: string }
  /** A note for a value that is in. `holdsNumber` says whether its words hold any number; `sendAlone` asks for the
   * number alone, where they hold several. */
  | { kind: "note"; figure: number; note: ReplyNote; offer: ReplyOffer | null; holdsNumber: boolean; sendAlone: boolean }
  /** Words that could mean any of these figures: nothing is saved, and Ziffr asks which. */
  | { kind: "which_figure"; figures: number[] }
  /** Words that put another number in place of the one that is in: nothing is saved until "yes". `how` is null where the
   * Metric takes no second value. */
  | { kind: "confirm_change"; figure: number; value: number; how: ReplyOffer["how"] | null }
  /** A question: nothing is saved, and the answer says that a reply cannot be answered. */
  | { kind: "question"; figure: number }
  /** "Yes" to the open offer. */
  | { kind: "accept_offer"; figure: number; value: number }
  /** A refusal or thanks once a value is in: nothing is saved and the question is closed. */
  | { kind: "closed" }
  /** Nothing to save; `yes` when the reply said yes with no offer open. */
  | { kind: "nothing"; yes?: boolean };

/** The longest reply read, in characters, as long as the longest email or chat message taken today. */
const REPLY_CHARS = 5000;

/** The reply as trimmed lines, without the email's quoted text and greeting, from the first line with something on it. */
function linesOf(text: string, ctx: ReplyContext, languages: readonly string[]): string[] {
  const bounded = String(text).slice(0, REPLY_CHARS);
  const body = ctx.email ? newText(bounded) : bounded;
  // In a chat a line starting with ">" is someone else's words quoted: it never supplies a value (an email's quoted text
  // is cut by newText).
  const lines = body.split(/\r\n?|[\n\u2028\u2029]/).map((l) => l.trim()).filter((l) => ctx.email || !l.startsWith(">"));
  const from = (at: number) => {
    const first = lines.findIndex((l, i) => i >= at && l !== "");
    return first < 0 ? lines.length : first;
  };
  let start = from(0);
  if (ctx.email && start < lines.length && isGreeting(lines[start], languages)) start = from(start + 1);
  return lines.slice(start);
}

/** The first paragraph of some lines of an email: up to an empty line or the signature. */
function paragraph(lines: string[], ctx: ReplyContext, languages: readonly string[]): string[] {
  const end = lines.findIndex((l) => l === "" || isSignature(l, languages, ctx.senderName));
  return end < 0 ? lines : lines.slice(0, end);
}

/** The lines of a note under a value: in a chat all of them; in an email the first paragraph, which may start after one
 * empty line. */
function noteUnder(lines: string[], ctx: ReplyContext, languages: readonly string[]): string[] {
  return ctx.email ? paragraph(lines.slice(lines[0] === "" ? 1 : 0), ctx, languages) : lines;
}

/** One line, with what the readers find in it. */
type Line = {
  text: string;
  /** The period words on it, other than a lone year that is the value. */
  words: PeriodWords[];
  /** The line with those words blanked out. */
  rest: string;
  numbers: NumberInText[];
  /** Whether a number on it was left out as no value: a telephone extension or a duration. */
  setAside: boolean;
};

/** A number Ziffr asks back about, written with the Number Style's decimal mark. */
const unclear = (value: number, style: ReplyContext["style"]): Unread => ({ ok: false, reason: "unclear_number", value, shown: String(value).replace(".", NUMBER_STYLE_MARKS[style].decimal) });

/** Whether words ask something: a question mark that ends a word ("?" inside a link is none). */
const asks = (text: string) => /[?？](?![\p{L}\p{N}=&])/u.test(text) || text.includes("¿");

/** A text as phrases are looked up in it: lower case, one kind of apostrophe, single spaces. */
const lowered = (s: string) => s.normalize("NFC").toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();

/** A text with every given phrase that stands in it as whole words blanked out. */
function without(text: string, phrases: readonly string[]): string {
  let out = ` ${text} `;
  for (const p of phrases.map(lowered).filter(Boolean).sort((a, b) => b.length - a.length)) {
    for (let at = out.indexOf(p); at >= 0; at = out.indexOf(p, at + 1)) {
      if (!/[\p{L}\p{N}']/u.test(out.charAt(at - 1)) && !/[\p{L}\p{N}']/u.test(out.charAt(at + p.length))) out = `${out.slice(0, at)} ${out.slice(at + p.length)}`;
    }
  }
  return out;
}

/** Whether words leave their number open: an approximation, a doubt, hearsay or a plan ("ungefähr 50", "Tim said it's
 * 42"). Politeness and the Metrics' own names are taken out first. */
function hedged(text: string, r: Reader): boolean {
  const clear = without(lowered(text), [...replyWords(r.languages, "polite"), ...r.ctx.figures.map((f) => f.name)]);
  if (/~ ?\p{N}/u.test(clear)) return true;
  return without(clear, replyWords(r.languages, "hedge")) !== ` ${clear} `;
}

/** A reading of one reply: the shared context and the lines' analysis. */
function reader(ctx: ReplyContext) {
  const languages = ctx.languages ?? DEFAULT_ANSWER_LANGUAGES;
  const today = periodStart(ctx.today, "day", ctx.yearStart);

  /** Each line with its period words taken out. A year on its own beside other period words, on the same line or
   * above, is the value and no period (as readAnswer has it, #126). */
  const analyse = (lines: string[]): Line[] => {
    let named = false;
    return lines.map((text) => {
      const found = findPeriodWords(text, today, ctx.yearStart, languages, ctx.monthFirst ?? false);
      const lone = (w: PeriodWords) => /^\d{4}$/.test(w.text);
      named ||= found.some((w) => !lone(w));
      const words = named ? found.filter((w) => !lone(w)) : found;
      let rest = text;
      for (const w of words) rest = rest.slice(0, w.from) + " ".repeat(w.to - w.from) + rest.slice(w.to);
      const all = numbersIn(rest, ctx.style);
      const numbers = all.filter((n) => !noValue(rest, n));
      for (const n of all) if (!numbers.includes(n)) rest = rest.slice(0, n.from) + " ".repeat(n.to - n.from) + rest.slice(n.to);
      return { text, words, rest, numbers, setAside: numbers.length < all.length };
    });
  };

  // A number that says something else than a value: a telephone extension, or a duration ("in 2 weeks"). A duration
  // is left a value where a figure is itself counted in that time unit.
  const list = (name: "extension" | "delay" | "timeUnits") => replyWords(languages, name);
  const ends = (head: string, word: string) => head === word || (head.endsWith(word) && !/[\p{L}\p{N}]/u.test(head.charAt(head.length - word.length - 1)));
  const inTime = ctx.figures.some((f) => list("timeUnits").includes(lowered(f.unit ?? "")));
  // A Metric may be named with an extension's word ("Kosten pro Apparat"): after its name the number is its value.
  const named = ctx.figures.flatMap((f) => [f.name, ...(f.otherNames ?? [])]).map(lowered).filter(Boolean);
  const reach = named.reduce((max, name) => Math.max(max, name.length + 5), 40);
  const noValue = (line: string, n: NumberInText): boolean => {
    const head = lowered(line.slice(Math.max(0, n.from - reach), n.from)).replace(/[ .:\-]+$/, "");
    if (list("extension").some((w) => ends(head, w)) && !named.some((name) => ends(head, name))) return true;
    const unit = /^ ?(\p{L}+)/u.exec(line.slice(n.to, n.to + 20))?.[1].toLowerCase();
    return !inTime && unit !== undefined && list("timeUnits").includes(unit) && list("delay").some((w) => ends(head, w));
  };

  const answerFor = (figure: ReplyFigure, text: string): AnswerReading => {
    const read = readAnswer(text, { style: ctx.style, today: ctx.today, yearStart: ctx.yearStart, languages, monthFirst: ctx.monthFirst, period: figure.period, promptPeriod: figure.promptPeriod });
    if (!read.ok) return read;
    // "4.300" where "." is the decimal mark is asked back, never taken as 4.3.
    const other = numbersIn(text, ctx.style).map((n) => otherStyleReading(n.text, ctx.style)).find((v) => v !== null);
    return other === undefined || other === null ? read : unclear(other, ctx.style);
  };

  // Each figure's name as lines are compared with it, worked out once for a reply.
  const names = ctx.figures.map((f) => plainLine(f.name));

  return { ctx, languages, today, names, analyse, answerFor };
}
type Reader = ReturnType<typeof reader>;

const CURRENCIES = new Set(Intl.supportedValuesOf("currency"));

/** Whether a text is one number and nothing else but a unit, a currency, a percent sign or a closing full stop. */
function numberAlone(text: string, style: ReplyContext["style"], units: readonly string[]): boolean {
  const body = text.replace(/^\s*[:,]/, "");
  const numbers = numbersIn(body, style);
  if (numbers.length !== 1) return false;
  const [n] = numbers;
  const beside = `${body.slice(0, n.from)} ${body.slice(n.to)}`.replace(/[\p{Sc}%]/gu, " ");
  const isUnit = (words: string) => units.some((u) => plainLine(u) === plainLine(words));
  const words = beside.split(/\s+/).filter((w) => !CURRENCIES.has(w) && !/^(eur|usd|gbp|chf)$/i.test(w)).join(" ");
  return plainLine(words) === "" || isUnit(words) || isUnit(beside);
}

/** Whether a line is a number alone once its period words are out: "45", "45 €", "October: 45", and a year such as
 * "2050" that is all the line says. */
function bare(line: Line, r: Reader, units: readonly string[]): boolean {
  if (numberAlone(line.rest, r.ctx.style, units)) return true;
  return line.numbers.length === 0 && line.words.length === 1 && /^\d{4}$/.test(line.words[0].text) && numberAlone(line.text, r.ctx.style, units);
}

/** The punctuation that ends what a number says, so that more may follow it. A question mark is not one. */
const ENDS = /^[.,;:!()\-–—]/;

/** Whether a phrase stands at the start of a text as whole words. */
const opens = (text: string, phrase: string) => phrase !== "" && text.startsWith(phrase) && !/^[\p{L}\p{N}']/u.test(text.slice(phrase.length, phrase.length + 1));

/** A text with every given phrase taken off its start, one after another, along with the punctuation between them when
 * `marks` says so. */
function withoutLeading(text: string, phrases: readonly string[], marks: boolean): string {
  const skip = marks ? /^[\s\p{Sc}%.,;:!()\-–—"“”„=*]+/u : /^[\s\p{Sc}%]+/u;
  let rest = text.replace(skip, "");
  for (let hit = phrases.find((p) => opens(rest, p)); hit; hit = phrases.find((p) => opens(rest, p))) rest = rest.slice(hit.length).replace(skip, "");
  return rest;
}

/** A text without the spaces, currency signs, points and "~" at its end. Walked by hand: an end-anchored pattern
 * would be retried from every position of a long reply. */
function trimmedEnd(text: string): string {
  let end = text.length;
  while (end > 0 && /[\s\p{Sc}.~]/u.test(text[end - 1])) end--;
  return text.slice(0, end);
}

/** Whether a line with one number says that the number is the value (an allow-list of shapes): the number alone, or
 * leading what follows only after punctuation, or right after words that give it ("it's", "we are at", "Revenue:").
 * Anything else ("Room 42 is booked", "in 2 weeks") is asked back. */
function givesValue(line: Line, r: Reader, figure: ReplyFigure): boolean {
  if (bare(line, r, unitsOf([figure]))) return true;
  // Longest first, so that "so far" is not taken as "so" with "far" left over.
  const list = (name: "filler" | "gives" | "is" | "subject" | "but" | "negation" | "beforePeriod") => [...replyWords(r.languages, name)].sort((a, b) => b.length - a.length);
  // Period words are out already; the word that leads into one goes with it.
  let text = line.rest;
  for (const w of line.words) {
    const before = text.slice(0, w.from).trimEnd();
    const lead = before.slice(before.lastIndexOf(" ") + 1);
    if (list("beforePeriod").includes(lead.toLowerCase())) text = before.slice(0, before.length - lead.length).padEnd(w.from) + text.slice(w.from);
  }
  const numbers = numbersIn(text, r.ctx.style);
  if (numbers.length !== 1) return false;
  const lower = lowered;
  // The Metric's name, its unit and the longer words of its name ("42 visits" for Field visits) may stand beside it.
  const names = [figure.name, ...(figure.otherNames ?? []), figure.unit ?? "", ...figure.name.split(/\s+/).filter((w) => w.length >= 4)].map(lower).filter(Boolean).sort((a, b) => b.length - a.length);
  const currencies = ["eur", "euro", "euros", "usd", "gbp", "chf", "dollar", "dollars", ...[...CURRENCIES].map((c) => c.toLowerCase())];
  const beside = [...names, ...list("filler"), ...currencies];
  const after = withoutLeading(lower(text.slice(numbers[0].to)), beside, false);
  if (after !== "" && !ENDS.test(after) && !list("but").some((w) => opens(after, w))) return false;
  const before = lower(text.slice(0, numbers[0].from));
  // "No, it's 45" and "no idea, it's 42" answer first and then give the number: that "no" (and "si,") negates nothing.
  const negated = before.replace(/^(?:no(?: idea)?|si)\s*[,.;!\-–—]/u, " ");
  if (negated.split(/[^\p{L}\p{N}']+/u).some((w) => list("negation").includes(w))) return false;
  const around = [...beside, ...list("subject"), ...replyWords(r.languages, "greetings")];
  if (withoutLeading(before, around, true) === "") return true;
  // The words right before the number, approximations and currencies aside.
  let head = trimmedEnd(before);
  const endsWith = (p: string) => head === p || (head.endsWith(p) && !/[\p{L}\p{N}']/u.test(head.charAt(head.length - p.length - 1)));
  for (let hit = beside.find(endsWith); hit; hit = beside.find(endsWith)) head = trimmedEnd(head.slice(0, -hit.length));
  if (list("gives").some(endsWith)) return true;
  const copula = /[:=]$/.test(head) ? head.slice(-1) : list("is").find(endsWith);
  if (copula !== undefined && withoutLeading(head.slice(0, -copula.length), around, true) === "") return true;
  // "Umsatz war 4.300 Euro, sorry for late": the Metric's own unit beside the number, "war" before it with nothing but
  // the Metric's names and subject words, and nothing but politeness after it. Another word may name another figure.
  const own = ownUnit(figure.unit);
  const tail = lower(text.slice(numbers[0].to));
  const unitAfter = own.find((u) => (/^\p{L}/u.test(u) ? opens(tail.trimStart(), u) : tail.trimStart().startsWith(u)));
  const unitBefore = own.find((u) => before.trimEnd().endsWith(u));
  if (!unitAfter && !unitBefore) return false;
  const last = unitAfter ? tail.trimStart().slice(unitAfter.length) : tail;
  const lead = unitBefore ? before.trimEnd().slice(0, -unitBefore.length).trimEnd() : before.trimEnd();
  const verb = list("is").find((p) => lead === p || lead.endsWith(` ${p}`));
  const subject = verb === undefined ? null : withoutLeading(lead.slice(0, -verb.length), around, true).trim();
  const polite = [...list("filler"), ...replyWords(r.languages, "polite"), ...replyWords(r.languages, "greetings")].sort((a, b) => b.length - a.length);
  return subject === "" && withoutLeading(last, polite, true) === "";
}

/** The ways a Metric's own unit is written beside a number; none where the Metric has no unit. */
function ownUnit(unit: string | undefined): string[] {
  const code = (unit ?? "").trim().toLowerCase();
  if (!code) return [];
  if (code === "eur" || code === "€") return ["€", "eur", "euros", "euro"];
  if (code === "usd" || code === "$") return ["$", "usd", "dollars", "dollar"];
  if (code === "gbp" || code === "£") return ["£", "gbp", "pounds", "pound"];
  return [code];
}

const unitsOf = (figures: readonly ReplyFigure[]) => figures.flatMap((f) => (f.unit ? [f.unit] : []));

/** The rows a line holds, one or several separated by ";", as parse.ts splits them. */
function rowsOn(text: string, r: Reader) {
  return text.split(";").filter((s) => s.trim() !== "").map((s) => readRow(s, r.ctx.style));
}

/** A Breakdown that starts at the first value line, and the lines after its last row. */
type Rows = { value: number; rows: { label: string; value: number }[]; answer: string; after: string[] };

/** The Breakdown a reply holds from its value line on (spec 0064): the value line is a row and there are two rows or
 * more, read as today; or the value line is a number alone and the rows right under it add up to it. */
function breakdownAt(lines: Line[], at: number, r: Reader, units: readonly string[]): Rows | null {
  const texts = lines.map((l) => l.text);
  const first = texts[at].split(";").find((s) => numbersIn(s, r.ctx.style).length > 0);
  const labelled = first !== undefined && readRow(first, r.ctx.style) !== null;
  let from = at;
  let end: number;
  if (labelled) {
    end = texts.reduce((last, t, i) => (i >= at && rowsOn(t, r).some(Boolean) ? i + 1 : last), at);
  } else {
    if (!bare(lines[at], r, units)) return null;
    from = at + 1;
    end = from;
    for (let i = from; i < texts.length; i++) {
      if (texts[i] === "") continue;
      if (!rowsOn(texts[i], r).every(Boolean)) break;
      end = i + 1;
    }
  }
  const answer = texts.slice(from, end).join("\n");
  const found = parseBreakdown(answer, r.ctx.style);
  // A row written as only the other Number Style would write it makes no Breakdown, so it is asked back.
  if (!found || numbersIn(answer, r.ctx.style).some((n) => otherStyleReading(n.text, r.ctx.style) !== null)) return null;
  const sum = found.rows.reduce((a, row) => a + row.value, 0);
  const value = found.total ?? sum;
  if (!labelled) {
    const lone = lines[at].numbers[0]?.value;
    const same = (x: number) => lone !== null && lone !== undefined && Math.abs(x - lone) <= 1e-9 * Math.max(1, Math.abs(lone));
    if (!same(sum) || !same(value)) return null;
  }
  return { value, rows: found.rows, answer, after: texts.slice(end) };
}

/** The refusal for a number alone that follows the value, which leaves it open which one is meant. */
function secondNumber(first: Line, after: Line[], r: Reader, units: readonly string[]): Unread | null {
  // A line that is only a date holds no number once its period words are out.
  const more = after.filter((l) => l.numbers.length > 0 && numberAlone(l.rest, r.ctx.style, units));
  return more.length ? { ok: false, reason: "several_numbers", numbers: [first, ...more].map((l) => l.numbers[0]?.text ?? l.text) } : null;
}

/** The note under a value; a question is never one, and is answered instead. */
function noteBeside(under: string[], r: Reader, inline?: string): { note: ReplyNote | null; asked?: true } {
  // A note begun on the value line is in its paragraph already: in an email it ends at the first empty line.
  const rest = !inline ? noteUnder(under, r.ctx, r.languages) : r.ctx.email ? paragraph(under, r.ctx, r.languages) : under;
  const note = noteFrom([...(inline ? [inline] : []), ...rest]);
  return note && asks(note.text) ? { note: null, asked: true } : { note };
}

/** A label for a note, after the punctuation that ends what stands before it. */
const NOTE_LABEL = /[.,;!()\-–—] ?((?:note|notiz|hinweis|anmerkung|comment|kommentar) ?: ?(\S.*))$/iu;

/** A note said on the value line itself, labelled as one ("42 EUR. Note: includes 3 big orders"): the line without it,
 * and the note's words. Only right after a number, with at most its unit or a currency between; other words there are
 * not taken for a note. */
function inlineNote(text: string, unit: string | undefined): { said: string; note: string } | null {
  const m = NOTE_LABEL.exec(text);
  if (!m) return null;
  let before = text.slice(0, m.index).trimEnd().toLowerCase();
  const beside = [unit?.trim().toLowerCase() ?? "", ...ownUnit(unit), "euro", "euros", "dollar", "dollars", ...[...CURRENCIES].map((c) => c.toLowerCase())];
  const hit = beside.find((w) => w !== "" && before.endsWith(w) && !/\p{L}/u.test(before.charAt(before.length - w.length - 1)));
  if (hit) before = before.slice(0, -hit.length);
  if (!/\p{N}[^\p{L}\p{N}]{0,8}$/u.test(before)) return null;
  return { said: text.slice(0, text.length - m[1].length).trimEnd(), note: m[2] };
}

/** A value as one figure's first or new value, read from line `at` on, or why it records nothing. */
function valueAt(lines: Line[], at: number, figure: number, r: Reader, head: string, inline?: string): ReplyValue | Unread {
  const f = r.ctx.figures[figure];
  const units = unitsOf([f]);
  const value = (x: Omit<ReplyValue, "figure" | "note">, under: string[]): ReplyValue => ({ figure, ...x, ...noteBeside(under, r, inline) });
  const rows = breakdownAt(lines, at, r, units);
  if (rows) {
    // A Breakdown is for the period asked for, as it is today.
    const period = f.promptPeriod ?? periodStart(r.today, f.period, r.ctx.yearStart);
    return value({ value: rows.value, period, named: null, answer: rows.answer, rows: rows.rows }, rows.after);
  }
  // Everything down to the value line is read as today, so period words on it or above it name the period.
  // `head` comes without a note said on it: `answer` is kept in the intake log, which never holds a note's words.
  const answer = [...lines.slice(0, at).map((l) => l.text), head].join("\n");
  const reading = r.answerFor(f, answer);
  if (!reading.ok) return reading;
  const second = secondNumber(lines[at], lines.slice(at + 1), r, units);
  if (second) return second;
  return value({ value: reading.value, period: reading.period, named: reading.named, answer, rows: null }, lines.slice(at + 1).map((l) => l.text));
}

const oneValue = (v: ReplyValue): ReplyReading => ({ kind: "values", values: [v], notes: [], unread: [], closed: [], open: [] });

/** The first reply for one figure: the value line is the first that holds a number once period words are out. */
function firstValue(lines: Line[], r: Reader): ReplyReading {
  // In an email a signature's lines (an address, a phone number) are never read: everything from its closing on goes.
  if (r.ctx.email) {
    const end = lines.findIndex((l, i) => i > 0 && isSignature(l.text, r.languages, r.ctx.senderName));
    if (end > 0) lines = lines.slice(0, end);
  }
  const at = lines.findIndex((l) => l.numbers.length > 0);
  if (at < 0 && asks(wordsOf(lines.map((l) => l.text), r).join("\n"))) return { kind: "question", figure: 0 };
  if (at >= 0) {
    // In a message that numbered its only figure, "1:" says which one is meant and is no part of the value.
    const whole = (r.ctx.numbered ? numbered(lines[at].text, 1)?.rest : undefined) ?? lines[at].text;
    // A note said on the value line is cut off first, so that its words decide nothing about the value.
    const inline = inlineNote(whole, r.ctx.figures[0].unit);
    const head = inline?.said ?? whole;
    const read = head === lines[at].text ? lines : r.analyse(lines.map((l, i) => (i === at ? head : l.text)));
    // What the intake log gets instead of the whole reply where a note was cut off.
    const logged = inline ? { logged: [...lines.slice(0, at).map((l) => l.text), head].join("\n") } : {};
    const v = valueAt(read, at, 0, r, head, inline?.note);
    if (!("figure" in v)) return { kind: "not_read", figure: 0, reading: v, ...logged };
    // What is said with the number, in its paragraph: a Breakdown's own rows aside.
    const texts = read.map((l) => l.text);
    const stop = texts.findIndex((l, i) => i > at && (l === "" || (r.ctx.email && isSignature(l, r.languages, r.ctx.senderName))));
    // Under a note begun on the value line, the lines are the note's.
    const said = v.rows === null ? texts.slice(0, inline ? at + 1 : stop < 0 ? undefined : stop) : texts.slice(0, at);
    const open = hedged(said.join("\n"), r) || (v.rows === null && asks(texts[at]));
    if (open || (v.rows === null && !givesValue(read[at], r, r.ctx.figures[0]))) return { kind: "not_read", figure: 0, reading: unclear(v.value, r.ctx.style), ...logged };
    return oneValue(v);
  }
  const nothing: ReplyReading = { kind: "not_read", figure: 0, reading: { ok: false, reason: "no_number" } };
  if (lines.some((l) => l.setAside)) return nothing;
  // No line holds a number: read as a whole, as today ("2026" alone is a value; "Q3" alone has no number).
  const answer = lines.map((l) => l.text).join("\n").trim();
  const reading = r.answerFor(r.ctx.figures[0], answer);
  // A sentence that merely holds a date ("Out of office until 5 January.") is not a reply about another period.
  const beside = new Set([...replyWords(r.languages, "beforePeriod"), ...replyWords(r.languages, "filler")]);
  const sentence = lines.flatMap((l) => l.rest.match(/\p{L}+/gu) ?? []).filter((w) => !beside.has(w.toLowerCase())).length > 1;
  if (!reading.ok) return sentence ? nothing : { kind: "not_read", figure: 0, reading };
  return oneValue({ figure: 0, value: reading.value, period: reading.period, named: reading.named, answer, rows: null, note: null });
}

/** A note for a figure that is in, with the offer its one other number gives; nothing when no words are left. */
function noteReading(figure: number, lines: string[], r: Reader): ReplyReading {
  const note = noteFrom(lines);
  if (!note) return { kind: "nothing" };
  const f = r.ctx.figures[figure];
  const numbers = numbersOfNote(note, r);
  // A locked period takes a proposal whatever the rule; otherwise a rule that rejects a second value leaves no offer.
  const how: ReplyOffer["how"] | null = f.locked ? "correction" : f.rule === "reject" ? null : f.rule;
  // The numbers that are not the one in: a correction names both ("4.350, not 4.300").
  const others = [...new Set(numbers.flatMap((n) => (n.value === null || n.value === f.value ? [] : [n.value])))];
  const corrects = others.length === 1 && numbers.some((n) => n.value === f.value);
  const question = asks(note.text);
  const unsure = question || hedged(note.text, r);
  // "maybe 45?" and "Tim said it's 45" ask to confirm the number; a longer question is only answered.
  if (others.length === 1 && (corrects || (unsure && (!question || note.text.split(/\s+/).length <= 4)))) return { kind: "confirm_change", figure, value: others[0], how };
  if (question) return { kind: "question", figure };
  const other = numbers.length === 1 ? numbers[0].value : null;
  const offer = how && other !== null && other !== f.value ? { figure, value: other, how } : null;
  return { kind: "note", figure, note, offer, holdsNumber: numbers.length > 0, sendAlone: how !== null && numbers.length > 1 };
}

/** The numbers a note's words hold, period words not counted. */
const numbersOfNote = (note: ReplyNote, r: Reader) => r.analyse(note.text.split("\n")).flatMap((l) => l.numbers);

/** The one number a note's words hold, period words not counted; null when they hold none or several. What an offer
 * made from those words offered, read again when "yes" takes it. */
export function loneNumber(words: string, ctx: Pick<ReplyContext, "style" | "today" | "yearStart" | "languages" | "monthFirst">, unit?: string): number | null {
  // The Metric's unit counts as it did when the offer was made: a duration is a value of a Metric counted in time.
  const figures: ReplyFigure[] = [{ name: "", unit, period: "month", value: null, rule: "reject" }];
  const numbers = numbersOfNote({ text: words.slice(0, REPLY_CHARS), cut: false }, reader({ ...ctx, figures, email: false }));
  return numbers.length === 1 ? numbers[0].value : null;
}

/** The lines of a note that is the reply itself: in an email its first paragraph, whose first line never ends it unless
 * it is all there is and only signs off. */
function wordsOf(lines: string[], r: Reader): string[] {
  if (!r.ctx.email) return lines;
  const under = paragraph(lines.slice(1), r.ctx, r.languages);
  return !under.length && isSignature(lines[0], r.languages, r.ctx.senderName) ? [] : [lines[0], ...under];
}

/** "1:" before a number or words: the figure it numbers (an index) and what follows; null for anything else. */
function numbered(text: string, count: number): { figure: number; rest: string } | null {
  const m = /^(\d{1,2}) ?:(.*)$/.exec(text);
  const figure = m ? Number(m[1]) - 1 : -1;
  return m && figure >= 0 && figure < count ? { figure, rest: m[2].trim() } : null;
}

/** How far into a line a colon is looked for after a Metric's name. */
const NAME_CHARS = 300;

/** A line that starts with a figure's number, or with its full name and a colon; null for any other line, and for a
 * name two figures share. */
function labelled(text: string, r: Reader): { figure: number; rest: string } | null {
  const byNumber = numbered(text, r.ctx.figures.length);
  if (byNumber) return byNumber;
  for (let at = text.indexOf(":"); at >= 0 && at < NAME_CHARS; at = text.indexOf(":", at + 1)) {
    const head = plainLine(text.slice(0, at));
    const found = head === "" ? [] : r.names.flatMap((name, i) => (name === head ? [i] : []));
    if (found.length === 1) return { figure: found[0], rest: text.slice(at + 1).trim() };
  }
  return null;
}

/** A later reply for the one figure: a number alone or a Breakdown at its start is a new value; anything else is a note. */
function laterValue(lines: Line[], r: Reader): ReplyReading {
  // Period words may stand alone above the value ("October" and, under it, "45").
  const found = lines.findIndex((l) => l.text !== "" && !(l.words.length > 0 && !/[\p{L}\p{N}]/u.test(l.rest)));
  const at = Math.max(found, 0);
  const label = labelled(lines[at].text, r);
  const corrected = /^correction ?:(.*)$/i.exec(lines[at].text)?.[1].trim();
  const head = label?.rest ?? corrected ?? lines[at].text;
  const withHead = [...lines.slice(0, at), ...r.analyse([head]), ...lines.slice(at + 1)];
  const units = unitsOf(r.ctx.figures);
  if (bare(withHead[at], r, units) || breakdownAt(withHead, at, r, units)) {
    const v = valueAt(withHead, at, 0, r, head);
    return "figure" in v ? oneValue(v) : { kind: "not_read", figure: 0, reading: v };
  }
  // The note keeps the reply's words, but not the "1:" that only says which figure it is for.
  const texts = lines.map((l) => l.text);
  if (numbered(texts[0], 1)) texts[0] = numbered(texts[0], 1)!.rest;
  const from = texts.findIndex((t) => t !== "");
  return from < 0 ? { kind: "nothing" } : noteReading(0, wordsOf(texts.slice(from), r), r);
}

/** A reply whose lines say which figure they are for: each figure's number read clearly is a value; other words are a
 * note where its value is in. */
function labelledFigures(texts: string[], labels: ({ figure: number; rest: string } | null)[], r: Reader): ReplyReading {
  const { figures } = r.ctx;
  const starts = labels.flatMap((l, i) => (l ? [i] : []));
  const parts = starts.map((start, i) => ({ ...labels[start]!, under: texts.slice(start + 1, starts[i + 1] ?? texts.length) }));
  const values: ReplyValue[] = [];
  const notes: { figure: number; note: ReplyNote; holdsNumber: boolean }[] = [];
  const unread: { figure: number; reading: Unread; answer: string }[] = [];
  const closed: number[] = [];
  const noted: { figure: number; lines: string[] }[] = [];
  for (const figure of [...new Set(parts.map((p) => p.figure))].sort((a, b) => a - b)) {
    const f = figures[figure];
    if (f.closed) { closed.push(figure); continue; }
    const units = unitsOf([f]);
    const own = parts.filter((p) => p.figure === figure);
    const heads = own.map((p) => r.analyse([p.rest])[0]);
    const alone = heads.filter((h) => bare(h, r, units));
    if (!alone.length) {
      if (f.value === null) {
        // Words are no value: the figure stays open, with the reason where the number reader has one.
        const reading = r.answerFor(f, own[0].rest);
        if (!reading.ok) unread.push({ figure, reading, answer: inlineNote(own[0].rest, f.unit)?.said ?? own[0].rest });
        continue;
      }
      const lines = own.flatMap((p) => (r.ctx.email ? [p.rest, ...paragraph(p.under, r.ctx, r.languages)] : [p.rest, ...p.under]));
      noted.push({ figure, lines });
      continue;
    }
    const [part] = own;
    const reading = r.answerFor(f, part.rest);
    if (!reading.ok) { unread.push({ figure, reading, answer: part.rest }); continue; }
    if (hedged([part.rest, ...paragraph(part.under, r.ctx, r.languages)].join("\n"), r) || asks(part.rest)) { unread.push({ figure, reading: unclear(reading.value, r.ctx.style), answer: part.rest }); continue; }
    // Two lines for one figure, or a second number alone under it, leave it open which one is meant.
    const second = own.length > 1 ? { ok: false as const, reason: "several_numbers" as const, numbers: heads.flatMap((h) => h.numbers.map((n) => n.text)) } : secondNumber(heads[0], r.analyse(part.under), r, units);
    if (second) { unread.push({ figure, reading: second, answer: part.rest }); continue; }
    values.push({ figure, value: reading.value, period: reading.period, named: reading.named, answer: part.rest, rows: null, ...noteBeside(part.under, r) });
  }
  if (!values.length && !unread.length && !closed.length && noted.length === 1) return noteReading(noted[0].figure, noted[0].lines, r);
  for (const n of noted) {
    const note = noteFrom(n.lines);
    // A question is never published as a note.
    if (note && !asks(note.text)) notes.push({ figure: n.figure, note, holdsNumber: numbersOfNote(note, r).length > 0 });
  }
  return { kind: "values", values, notes, unread, closed, open: stillOpen(figures, values) };
}

const stillOpen = (figures: readonly ReplyFigure[], values: ReplyValue[]) =>
  figures.flatMap((f, i) => (f.value === null && !f.closed && !values.some((v) => v.figure === i) ? [i] : []));

/** A reply to a message for several figures. */
function severalFigures(lines: Line[], r: Reader): ReplyReading {
  const { figures } = r.ctx;
  const texts = lines.map((l) => l.text);
  const labels = texts.map((t) => labelled(t, r));
  if (labels.some(Boolean)) return labelledFigures(texts, labels, r);
  const open = stillOpen(figures, []);
  const units = unitsOf(figures);
  const alone = lines.flatMap((l, i) => (bare(l, r, units) ? [i] : []));
  const nothingRead = { kind: "values" as const, values: [], notes: [], unread: [], closed: [], open };
  // Numbers alone are taken in order only when there is exactly one for every figure the message numbered, those since
  // answered or closed included, whose numbers are left aside (decision 3). Any other count could mean other figures
  // than the order says, a lone number with one figure open too, so Ziffr asks.
  if (alone.length) {
    if (alone.length !== figures.length) return { ...nothingRead, unplaced: true };
    const values: ReplyValue[] = [];
    const unread: { figure: number; reading: Unread; answer: string }[] = [];
    const closed: number[] = [];
    const skipped: number[] = [];
    alone.forEach((at, figure) => {
      if (figures[figure].closed) { closed.push(figure); return; }
      if (figures[figure].value !== null) { skipped.push(figure); return; }
      const reading = r.answerFor(figures[figure], texts[at]);
      if (!reading.ok) { unread.push({ figure, reading, answer: texts[at] }); return; }
      const under = texts.slice(at + 1, alone[figure + 1] ?? texts.length);
      if (hedged([texts[at], ...paragraph(under, r.ctx, r.languages)].join("\n"), r) || asks(texts[at])) { unread.push({ figure, reading: unclear(reading.value, r.ctx.style), answer: texts[at] }); return; }
      values.push({ figure, value: reading.value, period: reading.period, named: reading.named, answer: texts[at], rows: null, ...noteBeside(under, r) });
    });
    return { kind: "values", values, notes: [], unread, closed, skipped, open: stillOpen(figures, values) };
  }
  const filled = figures.flatMap((f, i) => (f.value === null ? [] : [i]));
  if (!filled.length) return nothingRead;
  const { meant } = r.ctx;
  const one = meant !== undefined && filled.includes(meant) ? meant : filled.length === 1 ? filled[0] : null;
  if (one === null) return asks(wordsOf(texts, r).join("\n")) ? { kind: "question", figure: filled[0] } : { kind: "which_figure", figures: filled };
  return noteReading(one, wordsOf(texts, r), r);
}

/** Whether a line is one of these words, alone or with a sign-off behind it ("Ja, passt so. Gruß Stefan"). */
function saidOnLine(line: string, words: string[], r: Reader): boolean {
  if (words.includes(plainLine(line))) return true;
  if (!r.ctx.email) return false;
  return [...line.matchAll(/[.,!] /g)].some((m) => words.includes(plainLine(line.slice(0, m.index))) && isSignature(line.slice(m.index + 2).trim(), r.languages, r.ctx.senderName));
}

/** Whether a reply is one of these words and nothing else (an email's signature aside). */
function saysOnly(texts: string[], words: string[], r: Reader): boolean {
  const under = noteUnder(texts.slice(1), r.ctx, r.languages);
  return saidOnLine(texts[0], words, r) && under.every((t) => t === "");
}

/** Whether a "yes" takes the offer: nothing else is written after it, however far down, up to the signature (quoted text
 * is gone already). "Yes" and, lower down, "no wait, it is 45" takes nothing. */
function nothingFollows(texts: string[], r: Reader): boolean {
  const end = r.ctx.email ? texts.findIndex((l, i) => i > 0 && isSignature(l, r.languages, r.ctx.senderName)) : -1;
  return texts.slice(1, end < 0 ? undefined : end).every((t) => t === "");
}

/** Reads a text reply (spec 0064, "Reading a reply"). The same reader takes every Connector's replies; an email is
 * cleaned first. */
export function readReply(text: string, ctx: ReplyContext): ReplyReading {
  const r = reader(ctx);
  const texts = linesOf(text, ctx, r.languages);
  if (!texts.length) return { kind: "nothing" };
  const offer = ctx.openOffer;
  const yes = saysOnly(texts, replyWords(r.languages, "yes"), r);
  if (yes && offer && nothingFollows(texts, r)) return { kind: "accept_offer", figure: offer.figure, value: offer.value };
  // "Yes" with no open offer saves nothing: it never approves, sends back or confirms anything.
  if (yes && !offer && nothingFollows(texts, r)) return { kind: "nothing", yes: true };
  if (ctx.figures.some((f) => f.value !== null)) {
    if (saysOnly(texts, ["-", ...replyWords(r.languages, "no")], r)) return { kind: "closed" };
  }
  const lines = r.analyse(texts);
  if (ctx.figures.length > 1) return severalFigures(lines, r);
  return ctx.figures[0].value === null ? firstValue(lines, r) : laterValue(lines, r);
}
