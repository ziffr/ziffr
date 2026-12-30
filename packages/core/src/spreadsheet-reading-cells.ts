// What one cell of a Place (spec 0147) says: a period, a number, a label. Anything not certain is "no".
import * as XLSX from "xlsx";
import type { Cell } from "./spreadsheet-reading-file";
import type { HeldReason, PlaceSettings } from "./spreadsheet-source";

/** A label as compared: spaces and line breaks collapsed, footnote marks and case ignored. */
export function labelKey(text: string): string {
  const key = text
    .replace(/[⁰¹²³⁴-⁹]+/g, "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim();
  // Footnote stars at the end, by hand: a pattern for them is slow on a long run of stars in a made-up file.
  let end = key.endsWith(")") ? key.length - 1 : key.length;
  const stop = end;
  while (key[end - 1] === "*") end--;
  if (end === stop) return key.toLowerCase();
  return key.slice(0, key[end - 1] === " " ? end - 1 : end).toLowerCase();
}

const MISSING = new Set(["", "-", "–", "—", "n/a", "n.a.", "na"]);

/** True when a text means "nothing here". */
export const isMissing = (text: string) => MISSING.has(text.trim().toLowerCase());

const ERROR = /^(#(REF!|DIV\/0!|N\/A|VALUE!|NAME\?|NUM!|NULL!|SPILL!|CALC!)|Err:\d+)$/;

const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
const DAY = 86_400_000;

/** A time as yyyy-mm-dd. */
export const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** A yyyy-mm-dd text as a time, or null when it is no real date. */
export function fromIso(text: string): number | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(text);
  return parts ? realDay(Number(parts[1]), Number(parts[2]), Number(parts[3])) : null;
}

function realDay(y: number, m: number, d: number): number | null {
  const time = day(y, m, d);
  const date = new Date(time);
  return y >= 1990 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? time : null;
}

/** The first day of the period that `time` lies in. */
export function periodStart(time: number, length: PlaceSettings["periodLength"]): number {
  const date = new Date(time);
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  if (length === "day") return time;
  if (length === "week") return time - ((date.getUTCDay() + 6) % 7) * DAY;
  if (length === "month") return day(y, m, 1);
  if (length === "quarter") return day(y, m - ((m - 1) % 3), 1);
  return day(y, 1, 1);
}

/** The first day of the newest period that has ended before `today`. */
export function lastCompleted(today: number, length: PlaceSettings["periodLength"]): number {
  return periodStart(periodStart(today, length) - DAY, length);
}

const MONTH_WORDS = [
  "jan january januar janvier janv enero ene gennaio gen januari sty styczen",
  "feb february februar feber fevrier fevr febrero febbraio februari lut luty",
  "mar march marz maerz mars marzo mrt maart marzec",
  "apr april avril avr abril abr aprile kwi kwiecien",
  "may mai mayo maggio mag mei maj",
  "jun june juni juin junio giugno giu cze czerwiec",
  "jul july juli juillet juil julio luglio lug lip lipiec",
  "aug august aout agosto ago augustus sie sierpien",
  "sep sept september septembre septiembre settembre set wrz wrzesien",
  "oct october oktober okt octobre octubre ottobre ott paz pazdziernik",
  "nov november novembre noviembre lis listopad",
  "dec december dezember dez decembre diciembre dic dicembre gru grudzien",
];
const MONTHS = new Map(MONTH_WORDS.flatMap((words, i) => words.split(" ").map((word) => [word, i + 1] as const)));

const plain = (word: string) => word.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ź/g, "z");

const fullYear = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text));

/**
 * What a header or date cell says. `monthNo` and `week` still need a year; `serial` is a number without a date format,
 * which counts only in a line of such numbers.
 */
export type Dated =
  | { kind: "date"; time: number; serial?: boolean }
  | { kind: "monthNo"; month: number }
  | { kind: "week"; week: number };

/** The period a cell names, for a Place of this period length, or null when it names none. */
export function dated(cell: Cell | undefined, settings: PlaceSettings, date1904: boolean): Dated | null {
  if (!cell) return null;
  const length = settings.periodLength;
  if (cell.t === "n") {
    const n = cell.n!;
    const isDate = cell.z !== undefined && cell.z !== "General" && XLSX.SSF.is_date(cell.z);
    if (length === "year" && !isDate && Number.isInteger(n) && n >= 1990 && n <= 2100) return { kind: "date", time: day(n, 1, 1) };
    const serial = Math.floor(n) + (date1904 ? 1462 : 0);
    if (serial < 36526 || serial > 73051) return null;
    const time = day(1899, 12, 30) + serial * DAY;
    if (isDate) return { kind: "date", time };
    if (!Number.isInteger(n) || (cell.z !== undefined && cell.z !== "General")) return null;
    // Without a date format only the first or last day of a month, or a Monday, looks like a date.
    const d = new Date(time).getUTCDate();
    const likely = length === "week" ? new Date(time).getUTCDay() === 1 : length === "day" || d === 1 || new Date(time + DAY).getUTCDate() === 1;
    return likely ? { kind: "date", time, serial: true } : null;
  }
  if (cell.t !== "s") return null;
  const text = cell.s!.replace(/\s+/g, " ").trim();
  if (text.length > 30) return null;
  const at = (time: number | null): Dated | null => (time === null ? null : { kind: "date", time });
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text))) return at(realDay(+m[1]!, +m[2]!, +m[3]!));
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text))) return at(realDay(+m[3]!, +m[2]!, +m[1]!));
  if (length === "quarter") {
    if ((m = /^Q([1-4])[ \-/.']*(\d{4}|\d{2})$/i.exec(text))) return at(realDay(fullYear(m[2]!), +m[1]! * 3 - 2, 1));
    return null;
  }
  if (length === "week") {
    if ((m = /^(?:KW|CW|W|Wk|Week) ?(\d{1,2})$/i.exec(text)) && +m[1]! >= 1 && +m[1]! <= 53) return { kind: "week", week: +m[1]! };
    return null;
  }
  if (length === "year") return (m = /^(?:FY ?)?(\d{4})$/i.exec(text)) ? at(realDay(+m[1]!, 1, 1)) : null;
  if (length !== "month") return null;
  if ((m = /^FY ?(\d{4}|\d{2}) ?P ?(\d{1,2})$/i.exec(text))) {
    const fiscal = settings.fiscalYear;
    const known = /(\d{4}|\d{2})$/.exec(fiscal?.label ?? "");
    const starts = fromIso(fiscal?.starts ?? "");
    const month = +m[2]!;
    if (!known || starts === null || month < 1 || month > 12) return null;
    const first = new Date(starts);
    const years = fullYear(m[1]!) - fullYear(known[1]!);
    return at(day(first.getUTCFullYear() + years, first.getUTCMonth() + month, 1));
  }
  if ((m = /^M ?(\d{1,2})$/i.exec(text)) && +m[1]! >= 1 && +m[1]! <= 12) return { kind: "monthNo", month: +m[1]! };
  if ((m = /^(\d{4})[-/.](\d{1,2})$/.exec(text))) return at(realDay(+m[1]!, +m[2]!, 1));
  if ((m = /^(\d{1,2})[-/.](\d{4})$/.exec(text))) return at(realDay(+m[2]!, +m[1]!, 1));
  if ((m = /^(\p{L}+)\.?(?:[ \-/.']*(\d{4}|\d{2}))?$/u.exec(text))) {
    const month = MONTHS.get(plain(m[1]!));
    if (!month) return null;
    return m[2] ? at(realDay(fullYear(m[2]), month, 1)) : { kind: "monthNo", month };
  }
  return null;
}

/** A year written on its own, as the year above a row of month names or in a title cell. */
export function yearOf(cell: Cell | undefined): number | null {
  if (!cell) return null;
  const n = cell.t === "n" ? cell.n! : cell.t === "s" && /^\s*\d{4}\s*$/.test(cell.s!) ? Number(cell.s) : 0;
  return Number.isInteger(n) && n >= 1990 && n <= 2100 ? n : null;
}

/** The Monday of an ISO week. */
export const isoWeek = (year: number, week: number) => periodStart(day(year, 1, 4), "week") + (week - 1) * 7 * DAY;

// --- numbers ---------------------------------------------------------------------------------------------------------

const STYLES = {
  de: { group: "\\.", decimal: "," },
  en: { group: ",", decimal: "\\." },
  fr: { group: "[ \\u00a0\\u202f]", decimal: "," },
  ch: { group: "['’]", decimal: "\\." },
} as const;

/** A number typed as text, read only in the convention the Place says. */
function textNumber(text: string, settings: PlaceSettings): number | null {
  let t = text.trim().replace(/^(CHF|EUR|USD|GBP|€|\$|£)\s*/, "");
  // What ends the text is cut off without a leading `\s*`, which is slow on a long run of spaces.
  const currency = /(CHF|EUR|USD|GBP|€|\$|£)$/.exec(t);
  if (currency) t = t.slice(0, currency.index).trimEnd();
  let sign = 1;
  const bracket = /^\((.*)\)$/.exec(t);
  if (bracket) {
    sign = -1;
    t = bracket[1]!;
  }
  if (/^[-−]/.test(t) || /[-−]$/.test(t)) {
    if (sign < 0) return null;
    sign = -1;
    t = t.replace(/^[-−]|[-−]$/, "");
  }
  t = t.replace(/^(CHF|EUR|USD|GBP|€|\$|£)\s*/, "").trim();
  if (settings.percent && t.endsWith("%")) t = t.slice(0, -1).trimEnd();
  const style = settings.numberStyle ? STYLES[settings.numberStyle] : null;
  if (!style) return /^\d+$/.test(t) ? sign * Number(t) : null;
  const pattern = new RegExp(`^(?:\\d{1,3}(?:${style.group}\\d{3})+|\\d+)(?:${style.decimal}\\d+)?$`);
  if (!pattern.test(t)) return null;
  const number = Number(t.replace(new RegExp(style.group, "g"), "").replace(new RegExp(style.decimal), "."));
  return Number.isFinite(number) ? sign * number : null;
}

/** The number a value cell holds, in Ziffr's units, or why it is held. */
export function figure(cell: Cell | undefined, settings: PlaceSettings): { value: number } | { reason: HeldReason } {
  if (!cell) return { reason: "no_value" };
  if (cell.t === "e") return { reason: "broken" };
  if (cell.t === "none") return { reason: "formula_without_result" };
  let number: number | null;
  if (cell.t === "n") {
    // A percent Place needs a percent cell and the other way round, or the figure would be 100 times off.
    const percentCell = Boolean(cell.z && cell.z.replace(/"[^"]*"|\\./g, "").includes("%"));
    if (percentCell !== settings.percent) return { reason: "not_a_number" };
    number = settings.percent ? cell.n! * 100 : cell.n!;
  } else if (cell.t === "s") {
    if (isMissing(cell.s!)) return { reason: "no_value" };
    if (ERROR.test(cell.s!.trim())) return { reason: "broken" };
    number = textNumber(cell.s!, settings);
  } else number = null;
  if (number === null || !Number.isFinite(number)) return { reason: "not_a_number" };
  const value = Math.round(number * settings.scale * settings.sign * 1e9) / 1e9;
  return { value: value === 0 ? 0 : value };
}

/** True for a text that can name a row or a column: not a number, not a date, not "nothing". */
export function isLabel(cell: Cell | undefined, settings: PlaceSettings, date1904: boolean): boolean {
  if (cell?.t !== "s" || isMissing(cell.s!) || ERROR.test(cell.s!.trim())) return false;
  if (textNumber(cell.s!, { ...settings, percent: true }) !== null) return false;
  if (/^[\s\d.,'’()€$£%−-]+$/.test(cell.s!)) return false;
  return dated(cell, settings, date1904) === null;
}
