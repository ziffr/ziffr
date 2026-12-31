// The first guess of where each Metric's Place is (spec 0147), before anyone clicks: by the Metric's name, Other Names
// and the everyday finance words of a few languages. Only a suggestion: a person confirms every Place.
import { isLabel, labelKey } from "./spreadsheet-reading-cells";
import type { Book, Sheet } from "./spreadsheet-reading-file";
import { columnOf } from "./spreadsheet-reading-index";
import { cellName } from "./spreadsheet-reading-places";
import type { CellAddress, PlaceMetric, PlaceSettings } from "./spreadsheet-source";

const WORDS = [
  "revenue|umsatz|umsätze|chiffre d'affaires|ingresos|ricavi|omzet|przychody",
  "employees|headcount|mitarbeiter|effectif|empleados|dipendenti|medewerkers|pracownicy",
  "orders|aufträge|bestellungen|commandes|pedidos|ordini|bestellingen|zamówienia",
  "cash|liquidität|trésorerie|tesorería|liquidità|liquide middelen|gotówka",
  "costs|kosten|coûts|costes|costi|koszty",
].map((group) => group.split("|"));

const PLAIN: PlaceSettings = { scale: 1, sign: 1, percent: false, periodLength: "month", actuals: { kind: "up_to_last_completed" } };

/** One cell per Metric that has a label in the file, to start the mapping from. */
export function suggest(book: Book, metrics: PlaceMetric[]): { metricId: number; at: CellAddress }[] {
  const labels = new Map<string, { sheet: Sheet; r: number; c: number }[]>();
  for (const sheet of book.sheets) {
    for (const [r, cells] of sheet.rows) {
      for (const [c, cell] of cells) {
        if (!isLabel(cell, PLAIN, book.date1904)) continue;
        const key = labelKey(cell.s!);
        const list = labels.get(key);
        if (list) list.push({ sheet, r, c });
        else labels.set(key, [{ sheet, r, c }]);
      }
    }
  }
  const out: { metricId: number; at: CellAddress }[] = [];
  for (const metric of metrics) {
    const names = [metric.name, ...metric.otherNames].map(labelKey);
    const translated = WORDS.filter((group) => group.some((word) => names.includes(word))).flat();
    const spots = [...names, ...translated].flatMap((key) => labels.get(key) ?? []);
    // A label written over and over is not tried everywhere.
    for (const spot of spots.slice(0, 50)) {
      const at = valueCell(spot.sheet, spot.r, spot.c);
      if (!at) continue;
      out.push({ metricId: metric.id, at: { tab: spot.sheet.name, cell: at } });
      break;
    }
  }
  return out;
}

/** The last number in the label's row; for the head of a column, the last number below it. */
function valueCell(sheet: Sheet, r: number, c: number): string | null {
  let row = -1;
  for (const [col, cell] of sheet.rows.get(r) ?? []) {
    if (col > c && col > row && (cell.t === "n" || /^(\s|\(|−|-|CHF|EUR|USD|GBP|[€$£])*\d/.test(cell.s ?? ""))) row = col;
  }
  let below = -1;
  for (const [line, cell] of columnOf(sheet, c) ?? []) if (line > r && line > below && cell.t === "n") below = line;
  const right = sheet.rows.get(r)?.get(c + 1);
  // A head of a column has another head, or nothing, beside it.
  if (below >= 0 && (right === undefined || right.t === "s")) return cellName(below, c);
  if (row >= 0) return cellName(r, row);
  return below >= 0 ? cellName(below, c) : null;
}
