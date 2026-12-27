// The words an answer may name its Period with, one file per language (spec 0022; GLOSSARY: Period, Answer Language).
// Pure data in one shape, so the reader in numbers.ts never depends on a language and adding one is adding a file
// (docs/guides/answer-languages.md).
import { de } from "./words/de";
import { en } from "./words/en";
import { es } from "./words/es";
import { fr } from "./words/fr";
import { it } from "./words/it";
import { nl } from "./words/nl";

/** The spans "this" and "last" are said of; "this day" and "last day" are "today" and "yesterday". */
export const RELATIVE_UNITS = ["day", "week", "month", "quarter", "year"] as const;

/** One span "this" and "last" are said of. */
export type RelativeUnit = (typeof RELATIVE_UNITS)[number];

/** The words `Intl` knows: "today" and "last week" from RelativeTimeFormat, the months from DateTimeFormat. */
export type IntlWords = {
  /** Per span, the words for the one running now and the one before ("this week", "last week"). */
  relative: Record<RelativeUnit, { this: string[]; last: string[] }>;
  /** Twelve lists, January first: each month's name and its short form ("october", "oct"). */
  months: string[][];
};

/** A word that stands before or after a number to name a week, quarter or half-year ("KW 46", "3. Quartal"). */
export type NumberedWords = { before: string[]; after: string[] };

/** The words added by hand: abbreviations, other ways of saying "last week", and the forms words take in a sentence. */
export type HandWords = {
  /** More ways to name this or the last span, including inflected forms ("in der letzten Woche"). */
  relative: Partial<Record<RelativeUnit, { this?: string[]; last?: string[] }>>;
  /** Twelve lists, January first: further forms of each month ("sept", "w październiku"); may be empty. */
  months: string[][];
  /** Month words that are also everyday words ("may"): read as a month only next to a day or a year. */
  monthsOnlyWithDate: string[];
  /** Words for a week with its number ("week 46", "KW 46", "46. KW"). */
  week: NumberedWords;
  /** Words for a quarter with its number ("Q3", "3rd quarter"). */
  quarter: NumberedWords;
  /** Words for a half-year with its number ("H1", "1. Halbjahr"). */
  half: NumberedWords;
  /** Words before a Fiscal Year ("FY 2026/27"). */
  fiscalYear: string[];
  /** What follows a number to make it an ordinal ("3rd", "3."), as in "12th Nov" or "46. KW". */
  ordinal: string[];
  /** Words between a day, its month and its year ("12 de noviembre de 2026", "12th of November"). */
  dateWords: string[];
  /** What a text reply is read with besides numbers and periods (spec 0064). Each entry is a whole reply or a whole
   * line, written without the punctuation it ends in. */
  reply: {
    /** The whole reply that takes an offer ("yes"). "ok" and thanks are never on it. */
    yes: string[];
    /** The whole reply that refuses or thanks: nothing is saved. */
    no: string[];
    /** How a greeting line starts ("hello", "dear"). */
    greetings: string[];
    /** A line that closes an email ("best regards"). */
    closings: string[];
    /** The line a mail app adds ("sent from my …"); "…" stands for the device's name. */
    sentFrom: string[];
    /** Words right before a telephone extension ("ext."): the number after them is no value. */
    extension: string[];
    /** Words that lead into a duration ("in 2 weeks"): with a time unit after the number, it is no value. */
    delay: string[];
    /** The time units such a duration is written in. */
    timeUnits: string[];
    /** Words that leave a number open (an approximation, a doubt, hearsay, a plan): it is asked back, never recorded. */
    hedge: string[];
    /** Politeness that may stand beside a value and says nothing about it ("sorry for the delay"). */
    polite: string[];
    /** Words that may stand beside a value without changing what it says ("about", "so far"). */
    filler: string[];
    /** Phrases right before a number that say it is the value ("it's", "we are at"). */
    gives: string[];
    /** A copula that gives the value when only filler and subject words stand before it ("the number is"). */
    is: string[];
    /** Words that may be the subject of such a sentence ("it", "our number"). */
    subject: string[];
    /** A word after the number that only adds to it ("but not confirmed"). */
    but: string[];
    /** Words that take the value back when they stand before it ("not"). */
    negation: string[];
    /** Words that only lead into a period ("in October"). */
    beforePeriod: string[];
  };
};

/** The words of one language: what `Intl` knows, then what was added by hand. Every word is written in lower case. */
export type AnswerWords = {
  /** The language's code, such as "de". */
  code: string;
  /** The language's name in English, such as "German". */
  name: string;
  /** Generated from `Intl` and checked in, so the file does not change with the runtime. */
  fromIntl: IntlWords;
  /** Added by hand. */
  byHand: HandWords;
};

/** Every language Ziffr reads answers in, by code. */
export const ANSWER_LANGUAGES: Readonly<Record<string, AnswerWords>> = { en, de, fr, es, it, nl };

/** The languages answers are read in when nothing else is known: English and German. */
export const DEFAULT_ANSWER_LANGUAGES: readonly string[] = ["en", "de"];

// The languages a country's people write in, where Ziffr has words for them, other than English, which is added to
// every Workspace's default. Several for a country with several (Belgium, Switzerland).
const COUNTRY_LANGUAGES: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(["DE", "AT", "LI"].map((c) => [c, ["de"]])),
  ...Object.fromEntries(["FR", "MC"].map((c) => [c, ["fr"]])),
  ...Object.fromEntries(["ES", "MX", "AR", "CO", "CL", "PE", "UY", "VE", "EC", "BO", "PY", "CR", "PA", "GT", "DO", "SV", "HN", "NI"].map((c) => [c, ["es"]])),
  ...Object.fromEntries(["IT", "SM"].map((c) => [c, ["it"]])),
  NL: ["nl"],
  BE: ["nl", "fr"],
  CH: ["de", "fr", "it"],
  LU: ["fr", "de"],
};

/** The Answer Languages a Workspace has until an Owner or Admin chooses: English plus its country's languages. */
export function answerLanguagesForCountry(country: string | null | undefined): string[] {
  const own = country && Object.hasOwn(COUNTRY_LANGUAGES, country) ? COUNTRY_LANGUAGES[country] : [];
  return ["en", ...own];
}

/** Whether a country writes a date such as "11/12" month first, as the US does; every other country day first. */
export function monthFirstIn(country: string | null | undefined): boolean {
  return country === "US";
}

/** A list of Answer Languages from untrusted input: known codes only, each once, in the registry's order; null when
 * the input is not such a list or picks none. */
export function checkAnswerLanguages(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 20 || !input.every((c) => typeof c === "string")) return null;
  if (!input.every((c) => Object.hasOwn(ANSWER_LANGUAGES, c))) return null;
  return Object.keys(ANSWER_LANGUAGES).filter((c) => input.includes(c));
}
