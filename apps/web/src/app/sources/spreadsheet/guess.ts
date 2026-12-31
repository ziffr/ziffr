// First guesses for how a Place in a file is read (spec 0147; GLOSSARY: Place in a file): the unit's scale, the sign of
// costs, percent cells and which columns are actual. Pure. A guess is only shown; the person sees the values as they would
// be recorded and confirms or changes it. Words of the file are only compared, never kept or sent.
import type { ActualsRule, CellAddress, PlaceSettings, SpreadsheetValue } from "@ziffr/core/spreadsheet-source";
import type { Book, Sheet } from "@ziffr/core/spreadsheet-reading-file";

/** The settings a Place starts from. */
export const PLAIN_SETTINGS: PlaceSettings = { scale: 1, sign: 1, percent: false, periodLength: "month", actuals: { kind: "up_to_last_completed" } };

const COST = /opex|capex|\bcost|expense|spend|kosten|aufwand|ausgaben|charge|frais|cout|coût/i;
const THOUSANDS = /\bthousands?\b|\bteur\b|\btsd\b|\btausend\b|\bk€|\bkeur\b|\bkusd\b|€\s?k\b|'000|\bmilliers\b/i;
const MILLIONS = /\bmillions?\b|\bmillionen\b|\bmio\b|\bmeur\b|\bmusd\b|€\s?m\b/i;
const ACTUAL = /^(actuals?|act\.?|ist|real|réel|reel)$/i;
const PLAN = /(^|[^\p{L}])(plan|planned|budget|forecast|fc|prognose|soll|ziel)([^\p{L}]|$)/iu;

/** The text cells of a tab, the first hundred rows of it. */
function texts(sheet: Sheet): string[] {
  const out: string[] = [];
  for (const [r, row] of sheet.rows) if (r < 100) for (const cell of row.values()) if (cell.t === "s" && cell.s) out.push(cell.s.trim());
  return out;
}

/** Which columns are actual, where the tab says so in words. */
export function guessActuals(sheet: Sheet | undefined): ActualsRule {
  const all = sheet ? texts(sheet) : [];
  const word = all.find((t) => ACTUAL.test(t));
  return word && all.some((t) => PLAN.test(t)) ? { kind: "header_words", words: [word] } : { kind: "up_to_last_completed" };
}

/** A cell by its address, such as `B7`. */
export function cellAt(book: Book, at: CellAddress) {
  const m = /^([A-Z]+)(\d+)$/.exec(at.cell);
  if (!m) return undefined;
  const c = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return book.sheets.find((s) => s.name === at.tab)?.rows.get(Number(m[2]) - 1)?.get(c);
}

/** Scale, percent and sign for a picked cell; `preview` are the values as read with the plain settings. */
export function guessReading(book: Book, at: CellAddress, label: string, preview: SpreadsheetValue[]): Pick<PlaceSettings, "scale" | "sign" | "percent"> {
  const sheet = book.sheets.find((s) => s.name === at.tab);
  const percent = !!cellAt(book, at)?.z?.includes("%");
  const all = sheet ? texts(sheet) : [];
  // A unit is said in a title or a header; a long sentence somewhere else is not read as one.
  const units = all.filter((t) => t.length <= 80);
  const scale = percent ? 1 : units.some((t) => MILLIONS.test(t)) ? 1_000_000 : units.some((t) => THOUSANDS.test(t)) ? 1000 : 1;
  const negative = preview.length > 0 && preview.every((v) => v.value <= 0) && preview.some((v) => v.value < 0);
  return { scale, percent, sign: negative && COST.test(label) ? -1 : 1 };
}
