// Reads the chat words about one's own Away dates (GLOSSARY: Away), in English and German. Pure: no database, no clock.
// Only a WHOLE message counts, so a sentence, a Thread reply or an answer that merely contains these words is never taken
// for one, and a question (ending in "?") never changes anything.

/** What a message asks for. `unclear` and `past` change nothing and get a help line. */
export type AwayAsk = { language: "en" | "de" } & (
  | { kind: "show" } | { kind: "clear" } | { kind: "unclear" } | { kind: "past" }
  | { kind: "set"; starts: string; ends: string }
);

const BACK_EN = /^(?:\/back|(?:(?:i'm|i am|im) )?back again|(?:i'm|i am|im) back|(?:(?:i'm|i am|im) )?back in the office(?: again)?|(?:i'm|i am|im) (?:available|in the office) again|(?:(?:i'm|i am|im) )?no longer away|(?:(?:i'm|i am|im) )?not away any ?more)$/;
const BACK_DE = /^(?:(?:ich )?bin (?:jetzt )?(?:wieder (?:da|zurück|im büro|verfügbar)|zurück|nicht mehr (?:weg|abwesend))|wieder da)$/;

const WEEKDAYS: Record<string, number> = {
  monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6, sunday: 0, sun: 0,
  montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6, sonnabend: 6, sonntag: 0,
};
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
  januar: 1, februar: 2, "märz": 3, mai: 5, juni: 6, juli: 7, okt: 10, oktober: 10, dez: 12, dezember: 12,
};
const GERMAN = / (?:bis|vom|von|ab|heute|morgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag|nächste|januar|februar|märz|mai|juni|juli|oktober|dezember) /;
const DAY_MS = 86_400_000;

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const plus = (d: string, n: number) => day(at(d) + n * DAY_MS);
const build = (y: number, m: number, d: number): string | null => {
  const made = new Date(Date.UTC(y, m - 1, d));
  return made.getUTCMonth() === m - 1 && made.getUTCDate() === d ? day(made.getTime()) : null;
};

/** A date as written, before a year is chosen. */
type Written = { exact: string } | { month: number; dayOfMonth: number; year: number | null } | { dayOnly: number };

function readDate(words: string, today: string): Written | null {
  const w = words.replace(/^(?:the |den |dem |am |on )/, "").trim();
  if (w === "today" || w === "heute") return { exact: today };
  if (w === "tomorrow" || w === "morgen") return { exact: plus(today, 1) };
  if (Object.hasOwn(WEEKDAYS, w)) return { exact: plus(today, (WEEKDAYS[w] - new Date(at(today)).getUTCDay() + 7) % 7) };
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w);
  if (m) return { month: Number(m[2]), dayOfMonth: Number(m[3]), year: Number(m[1]) };
  m = /^(\d{1,2})\.(\d{1,2})\.?(\d{4})?$/.exec(w);
  if (m) return { month: Number(m[2]), dayOfMonth: Number(m[1]), year: m[3] ? Number(m[3]) : null };
  m = /^(\d{1,2})(?:st|nd|rd|th|\.)? (?:of )?([a-zä]+)\.?(?: (\d{4}))?$/.exec(w);
  if (m && Object.hasOwn(MONTHS, m[2])) return { month: MONTHS[m[2]], dayOfMonth: Number(m[1]), year: m[3] ? Number(m[3]) : null };
  m = /^([a-zä]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/.exec(w);
  if (m && Object.hasOwn(MONTHS, m[1])) return { month: MONTHS[m[1]], dayOfMonth: Number(m[2]), year: m[3] ? Number(m[3]) : null };
  m = /^(\d{1,2})(?:st|nd|rd|th|\.)?$/.exec(w);
  return m ? { dayOnly: Number(m[1]) } : null;
}

/** The first day on or after `from` that the written date names. A date without a year that passed in the last 60 days is
 * meant as that past day, not as next year's. */
function onOrAfter(w: Written, from: string): string | null {
  if ("exact" in w) return w.exact;
  if ("dayOnly" in w) return null;
  if (w.year !== null) return build(w.year, w.month, w.dayOfMonth);
  const year = Number(from.slice(0, 4));
  const here = build(year, w.month, w.dayOfMonth);
  if (here && here >= from) return here;
  for (const past of [here, build(year - 1, w.month, w.dayOfMonth)]) if (past && past < from && at(from) - at(past) <= 60 * DAY_MS) return past;
  return build(year + 1, w.month, w.dayOfMonth);
}

/** The last day on or before `until` that the written date names: the start of a range, given its end. */
function onOrBefore(w: Written, until: string): string | null {
  if ("exact" in w) return w.exact;
  if ("dayOnly" in w) return build(Number(until.slice(0, 4)), Number(until.slice(5, 7)), w.dayOnly);
  const year = w.year ?? Number(until.slice(0, 4));
  const here = build(year, w.month, w.dayOfMonth);
  return here && (w.year !== null || here <= until) ? here : build(year - 1, w.month, w.dayOfMonth);
}

type Read = { starts: string; ends: string } | "unclear" | "past";

/** The two halves of "A to B", or null where the phrase names no range. */
function halves(phrase: string): [string, string] | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(phrase)) return null;
  const bare = phrase.replace(/^(?:from|vom|von|ab) /, "");
  const words = bare.split(/ (?:to|until|till|bis zum|bis|-|–) /);
  if (words.length === 2) return [words[0], words[1]];
  // "24-26 Dec" and "24.12.-2.1.": a dash without spaces, never inside a date written with dashes.
  const dash = words.length === 1 && !/\d{4}-\d/.test(bare) ? bare.split(/[-–]/) : [];
  return dash.length === 2 ? [dash[0], dash[1]] : null;
}

/** The days a phrase such as "24 Dec to 2 Jan", "until Friday" or "tomorrow" names, counted from `today`. */
function readDays(phrase: string, today: string): Read {
  if (phrase === "next week" || phrase === "nächste woche") {
    const monday = plus(today, ((8 - new Date(at(today)).getUTCDay()) % 7) || 7);
    return { starts: monday, ends: plus(monday, 6) };
  }
  let from: string | null = null;
  let to: string;
  const until = /^(?:until|till|bis(?: zum| einschließlich)?) ([^]+)$/.exec(phrase);
  const range = until ? null : halves(phrase);
  if (until) to = until[1];
  else if (range) [from, to] = range;
  else from = to = phrase;
  const last = readDate(to, today);
  const first = from === null ? null : readDate(from, today);
  if (!last || "dayOnly" in last || (from !== null && !first)) return "unclear";
  const ends = onOrAfter(last, today);
  if (ends === null) return "unclear";
  if (ends < today) return "past";
  const starts = first === null ? today : onOrBefore(first, ends);
  if (starts === null || starts > ends || at(ends) - at(starts) > 366 * DAY_MS) return "unclear";
  return { starts, ends };
}

/** Whether words after "away" without a slash are clearly meant as dates, so a help line is better than silence. */
const datey = (rest: string) => /^(?:until|till|bis|from|vom|von|ab|today|tomorrow|heute|morgen)(?: |$)/.test(rest) && /\d|today|tomorrow|heute|morgen|day|tag/.test(rest);

/** The message in one form: lower case, plain apostrophe, one space, no closing punctuation (a date's own dot stays). */
function tidy(message: string): string {
  let text = message.normalize("NFC").replace(/[’‘ʼ´`]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
  const dated = /\d{1,2}\.\d{1,2}\.$/;
  while (/[.!…,; ]$/.test(text) && !dated.test(text)) text = text.slice(0, -1);
  return text;
}

/** What the message asks about the sender's own Away, or null where it is about something else. `today` is the day in
 * the Workspace's time zone. */
export function readAwayMessage(message: string, today: string): AwayAsk | null {
  if (message.length > 120) return null;
  // Slack's and Telegram's ways of writing the command: "/ziffr away", "/away@the_bot".
  const text = tidy(message).replace(/^\/ziffr (away|back)(?= |$)/, "/$1").replace(/^\/(away|back)@[a-z0-9_]+/, "/$1");
  if (BACK_EN.test(text)) return { kind: "clear", language: "en" };
  if (BACK_DE.test(text)) return { kind: "clear", language: "de" };
  if (text.endsWith("?")) return null;

  const slash = /^\/away(?: ([^]*))?$/.exec(text);
  let rest: string | null = null;
  if (slash) rest = slash[1] ?? "";
  else {
    const said = /^(?:(?:i'm |i am |im )?away|(?:ich bin )?abwesend) ([^]+)$/.exec(text)
      ?? /^(?:(?:ich )?bin )?((?:bis|ab|vom|von|heute|morgen|nächste woche)(?= )[^]*?) (?:weg|abwesend)$/.exec(text)
      ?? /^weg ((?:bis|ab|vom|von) [^]+)$/.exec(text);
    if (said) rest = said[1];
  }
  if (rest === null) return null;
  const language = GERMAN.test(` ${rest} `) || /^(?:(?:ich )?bin |abwesend|weg)/.test(text) ? "de" : "en";
  if (!rest) return { kind: "show", language };
  if (rest === "off" || rest === "clear" || rest === "none" || rest === "aus") return { kind: "clear", language };
  const days = readDays(rest, today);
  if (typeof days === "object") return { kind: "set", ...days, language };
  return slash || datey(rest) ? { kind: days, language } : null;
}
