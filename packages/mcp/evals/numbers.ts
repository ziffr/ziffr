// Did the answer make a number up (ticket #1497; GLOSSARY: Metric, Observation)? Pure and deterministic: every number
// in an answer must be one Ziffr answered or one the person said. A heuristic in four places, each on purpose:
// whole numbers up to 10 pass (counting and numbering); a rounded number passes when it was written rounded ("41.8k",
// "12.5"); a number the assistant worked out itself (a sum, a difference, a percentage) is flagged; numbers written as
// words are not read, except Chinese numerals.
import type { Language } from "./language";

/** One number as written: what it can mean, and how precise it was written (0 means exactly). */
export type Written = { text: string; values: number[]; step: number };
type Decimal = "." | ",";

const DECIMAL: Record<Language, Decimal> = { en: ".", de: ",", fr: ",", es: ",", tr: ",", ar: ".", zh: ".", hi: "." };
// The zero of each other set of digits: Arabic-Indic, Extended Arabic-Indic, Devanagari, full width.
const ZEROS = [0x0660, 0x06f0, 0x0966, 0xff10];
const plainDigit = (c: string) => String(c.charCodeAt(0) - ZEROS.find((z) => c.charCodeAt(0) >= z && c.charCodeAt(0) <= z + 9)!);

/** `text` with every digit as 0 to 9 and the Arabic separators as "." and ",". */
function plainDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹०-९０-９]/g, plainDigit).replace(/٫/g, ".").replace(/٬/g, ",");
}

const DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

/** The value of a run of Chinese numerals, such as 一千二百三十四 or 二〇二六. */
export function chineseNumber(run: string): number {
  if (!/[十百千万亿]/.test(run)) return Number([...run].map((c) => DIGIT[c]).join(""));
  let [high, low, section, digit] = [0, 0, 0, 0];
  for (const c of run) {
    if (c in DIGIT) digit = DIGIT[c];
    else if (c in UNIT) [section, digit] = [section + (digit || 1) * UNIT[c], 0];
    else if (c === "万") [low, section, digit] = [low + (section + digit || 1) * 1e4, 0, 0];
    else [high, low, section, digit] = [(low + section + digit || 1) * 1e8, 0, 0, 0];
  }
  return high + low + section + digit;
}

// "Be sure to", "just in case", "very" and "per cent" are words, not numbers.
const idioms = (text: string) => text.replace(/百分之|万一|十分|(?<![零一二两三四五六七八九十百])千万/g, " ");

// Chinese numerals standing for themselves, not multiplying a number written in digits.
const chinese = (text: string): Written[] =>
  (idioms(text).match(/(?<![\d零〇一二两三四五六七八九十百千万亿])[零〇一二两三四五六七八九十][零〇一二两三四五六七八九十百千万亿]*/g) ?? [])
    .map((run) => ({ text: run, values: [chineseNumber(run)], step: 0 }));

// Words that multiply the number before them.
const SCALES: [string, number][] = [
  ["k|thousand|tsd|tausend|mil|mille|bin|ألف|آلاف|हज़ार|हजार|千", 1e3], ["lakh|लाख", 1e5], ["万", 1e4], ["crore|करोड़", 1e7], ["亿", 1e8],
  ["mio|million|millions|millionen|millones|millón|milyon|مليون|百万", 1e6], ["billion|billions|milliard|milliarde|milliarden|milliards|milyar|مليار", 1e9],
];
const SCALE = new RegExp(`^[ \\u00a0\\u202f]?(?:${SCALES.map(([w]) => `(${w})`).join("|")})(?![\\p{Script=Latin}])`, "iu");

/** What a run of digits and separators means when `decimals` are the decimal marks that may be meant. */
export function readings(token: string, decimals: Decimal[]): number[] {
  const bare = token.replace(/['’   ]/g, "");
  const marks = bare.match(/[.,]/g) ?? [];
  if (!marks.length) return [Number(bare)];
  const last = marks[marks.length - 1] as Decimal;
  const cut = bare.lastIndexOf(last);
  const asDecimal = Number(`${bare.slice(0, cut).replace(/[.,]/g, "")}.${bare.slice(cut + 1)}`);
  const grouped = Number(bare.replace(/[.,]/g, ""));
  if (new Set(marks).size > 1) return [asDecimal];
  if (marks.length > 1) return [grouped];
  // One mark and three digits after it ("1.234") is the case the language decides.
  const either = bare.length - cut - 1 === 3 && cut <= 3 && bare.slice(0, cut) !== "0";
  return either ? [...new Set(decimals.map((d) => (d === last ? asDecimal : grouped)))] : [asDecimal];
}

function written(match: RegExpMatchArray, text: string, decimals: Decimal[]): Written {
  const token = match[0];
  const scaled = SCALE.exec(text.slice(match.index! + token.length));
  const factor = scaled ? SCALES[scaled.slice(1).findIndex(Boolean)][1] : 1;
  const plain = readings(token, decimals);
  // Digits after the decimal mark, when it can only be read as a fraction.
  const places = plain.every((v) => !Number.isInteger(v)) ? token.length - Math.max(token.lastIndexOf("."), token.lastIndexOf(",")) - 1 : 0;
  const step = factor > 1 || places ? factor * 10 ** -places : 0;
  return { text: token + (scaled?.[0] ?? ""), values: plain.map((v) => v * factor), step };
}

// Dates and times are compared part by part, so "23.11." and "2026-11-23" hold the same numbers.
function dates(text: string, decimals: Decimal[]): string {
  const iso = text.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$1 ; $2 ; $3 ; ").replace(/(\d{1,2}):(\d{2})/g, "$1 ; $2 ; ");
  // "23.11." is a date only where the decimal mark is a comma; elsewhere it may be a decimal at the end of a sentence.
  return decimals.includes(",") ? iso.replace(/(?<![\d.,])([0-3]?\d)\.([01]?\d)\.(\d{4}|\d{2})?(?!\d)/g, "$1 ; $2 ; $3 ; ") : iso;
}

const LINK = /\bhttps?:\/\/[^\s)>\]]+|\]\([^)]*\)/g;
const LIST_NUMBER = /^[ \t>#*-]*\d{1,3}[.)、．](?=\s|\*|\p{Script=Han})/gmu;

/** The numbers written in `text` by someone who writes in `languages`; links and list numbering are left out. */
export function numbersIn(text: string, languages: Language[]): Written[] {
  const decimals = [...new Set(languages.map((l) => DECIMAL[l]))];
  const clean = dates(plainDigits(text).replace(LINK, " ").replace(LIST_NUMBER, " "), decimals);
  // A space groups thousands only in French; elsewhere it separates two numbers.
  const space = languages.includes("fr") ? "| (?=\\d{3}(?!\\d))" : "";
  const found = [...clean.matchAll(new RegExp(`\\d+(?:(?:[.,'’\\u00a0\\u202f]${space})\\d+)*`, "g"))];
  return [...found.map((m) => written(m, clean, decimals)), ...chinese(clean)];
}

/** Every number in what Ziffr answered (JSON, so "." is the decimal mark and "," separates items). */
const numbersAnswered = (text: string): number[] => (plainDigits(text).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

/** Where a number may come from: the person's words, what Ziffr said, and numbers the person said as words. */
export type Origins = { person: string[]; ziffr: string[]; spoken?: number[] };

/** The numbers in `answers` that neither the person nor Ziffr gave, as written. */
export function inventedNumbers(answers: string[], from: Origins, languages: Language[]): string[] {
  const known = [
    ...from.person.flatMap((t) => numbersIn(t, languages).flatMap((n) => n.values)),
    ...from.ziffr.flatMap(numbersAnswered),
    ...(from.spoken ?? []),
  ];
  const given = (n: Written) => n.values.some((v) => (Number.isInteger(v) && v <= 10) || known.some((k) => Math.abs(k - v) <= n.step / 2 + 1e-9));
  return [...new Set(answers.flatMap((a) => numbersIn(a, languages)).filter((n) => !given(n)).map((n) => n.text))];
}
