// The reader of a Spreadsheet Source (spec 0147, "Numbers where they are"), for the browser and the server alike. The
// rule above everything: a value is sent only when the reader is sure; otherwise it is held with the reason.
import { openBook, type Book } from "./spreadsheet-reading-file";
import { newWork } from "./spreadsheet-reading-index";
import { hasTab, labelsOf, locate, mapPlace, type Located } from "./spreadsheet-reading-places";
import { suggest } from "./spreadsheet-reading-suggest";
import type {
  FoundValue,
  HeldFigure,
  HeldReason,
  NameMatch,
  NamePairing,
  PlaceMetric,
  Reading,
  ReadingContext,
  SpreadsheetReader,
  SpreadsheetSource,
  SpreadsheetValue,
  Workbook,
} from "./spreadsheet-source";

// The messages say what to do and never quote the file: they are also sent to the owner of a Spreadsheet Source.
const MESSAGES: Record<HeldReason, string> = {
  not_found: "The row or column of this figure is not in the file any more. Show Ziffr where it is now.",
  found_twice: "The same label is in the file more than once. Keep one, or show Ziffr which is meant.",
  period_missing: "No date was found for this figure.",
  period_ambiguous: "The file does not say clearly which period this figure is for.",
  broken: "The cell shows an error.",
  not_a_number: "The cell does not hold a number that can be read safely.",
  no_value: "No figure is written yet.",
  struck_through: "The figure is struck through. Confirm it if it still counts.",
  formula_without_result: "The formula has no saved result. Open the file and save it again.",
  formula_zero: "A formula shows 0 because the cells it uses are empty. Confirm it if 0 is right.",
  single_period_unconfirmed: "Confirm the period of this figure.",
  single_unchanged_without_date: "The figure has not changed and the file has no date for it. Confirm it for the new period.",
  too_complex: "This file is too large or too involved to read safely. Use a smaller file that holds the figures.",
  files_disagree: "Two files fit and they disagree. Nothing is taken from either until only one is left.",
};

// A hold a person can lift by confirming the figure.
const LIFTABLE = new Set<HeldReason>(["struck_through", "formula_zero", "single_period_unconfirmed", "single_unchanged_without_date"]);

const held = (metricId: number, period: string | null, reason: HeldReason): HeldFigure => ({ metricId, period, reason, message: MESSAGES[reason] });

const books = new WeakMap<Workbook, Book>();
const bookOf = (workbook: Workbook): Book => {
  const book = books.get(workbook);
  if (!book) throw new Error("Not a workbook of this reader.");
  return book;
};

const nameKey = (name: string) => name.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/**
 *
 */
function matchName(name: string, metrics: PlaceMetric[], pairings: NamePairing[]): NameMatch {
  const key = nameKey(name);
  const paired = pairings.find((p) => nameKey(p.name) === key && metrics.some((m) => m.id === p.metricId));
  if (paired) return { kind: "metric", metricId: paired.metricId };
  const ids = metrics.filter((m) => [m.name, ...m.otherNames].some((n) => nameKey(n) === key)).map((m) => m.id);
  if (ids.length === 0) return { kind: "unknown" };
  return ids.length === 1 ? { kind: "metric", metricId: ids[0]! } : { kind: "ambiguous", metricIds: ids };
}

/**
 * The reader's Workbook for a file that was already opened, here or in a worker.
 * @param book The opened file.
 * @param changed When the file was last changed, as an ISO time.
 */
export function workbookOf(book: Book, changed?: string): Workbook {
  const workbook = Object.freeze({}) as Workbook;
  books.set(workbook, book);
  modified.set(book, changed ?? "");
  return workbook;
}

/** What one file holds, before it is compared with what was sent. Null when the file is not this source's. */
function readFile(book: Book, source: SpreadsheetSource, today: string): Located[] | null {
  // One budget for the whole file, however many Places are looked up in it.
  const work = newWork();
  const located = source.places.map((place) => locate(book, place, today, work));
  // With one Place only, a renamed label would otherwise make the whole file a stranger.
  const known = located.some((l) => l.found) || (source.places.length === 1 && hasTab(book, source.places[0]!));
  return known ? located : null;
}

/** True when two files give different figures for the same period of the same Place. */
function disagree(a: Located[], b: Located[]): boolean {
  return a.some((one, i) => {
    const other = b[i]!;
    if (!("figures" in one) || !("figures" in other)) return false;
    return one.figures.some((f) => {
      const g = other.figures.find((x) => x.period === f.period);
      return f.value !== undefined && g?.value !== undefined && g.value !== f.value;
    });
  });
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 *
 */
function find(files: Workbook[], source: SpreadsheetSource, context: ReadingContext): Reading {
  const fitting = files
    .map((file) => bookOf(file))
    .map((book) => ({ book, located: readFile(book, source, context.today) }))
    .filter((f): f is { book: Book; located: Located[] } => f.located !== null);
  if (fitting.length === 0) return { recognised: false, values: [], held: [] };
  if (fitting.some((a, i) => fitting.slice(i + 1).some((b) => disagree(a.located, b.located)))) {
    return { recognised: true, values: [], held: source.places.map((p) => held(p.metricId, null, "files_disagree")) };
  }
  // Which of two agreeing files is the newest; the one with more figures where neither says when it changed.
  const count = (located: Located[]) => located.reduce((n, l) => n + ("figures" in l ? l.figures.filter((f) => f.value !== undefined).length : 0), 0);
  const newest = fitting.reduce((a, b) => {
    const [x, y] = [modified.get(a.book) ?? "", modified.get(b.book) ?? ""];
    return y > x || (y === x && count(b.located) > count(a.located)) ? b : a;
  });

  const previous = new Map(context.previous.map((v) => [`${v.metricId}|${v.period}`, v.value]));
  const confirmed = new Set(context.confirmed.map((c) => `${c.metricId}|${c.period}`));
  const values: FoundValue[] = [];
  const holds: HeldFigure[] = [];
  source.places.forEach((place, i) => {
    const located = newest.located[i]!;
    const { metricId } = place;
    if (!located.found) return void holds.push(held(metricId, null, "not_found"));
    if ("line" in located) return void holds.push(held(metricId, null, located.line));
    for (const figure of located.figures) {
      const key = `${metricId}|${figure.period}`;
      const before = previous.get(key);
      let reason = figure.reason;
      // A single cell that nothing in the file dates: the person says for which period it counts.
      if (!reason && place.shape === "single" && place.settings.dateRule?.kind !== "cell" && before === undefined) {
        const earlier = context.previous
          .filter((v) => v.metricId === metricId && v.period < figure.period)
          .sort((a, b) => (a.period < b.period ? -1 : 1))
          .at(-1);
        if (!earlier) reason = "single_period_unconfirmed";
        else if (same(earlier.value, figure.value!)) reason = "single_unchanged_without_date";
      }
      if (reason && !(LIFTABLE.has(reason) && confirmed.has(key) && figure.value !== undefined)) {
        holds.push(held(metricId, figure.period, reason));
        continue;
      }
      values.push({
        metricId,
        period: figure.period,
        value: figure.value!,
        change: before === undefined ? "new" : same(before, figure.value!) ? "same" : "correction",
      });
    }
  });
  return { recognised: true, values, held: holds };
}

const modified = new WeakMap<Book, string>();

/** The reader of spec 0147. */
export const spreadsheetReader: SpreadsheetReader = {
  /**
   *
   */
  read(file, limits) {
    const opened = openBook(file, limits);
    if (!opened.ok) return opened;
    return { ok: true, workbook: workbookOf(opened.book, file.modified) };
  },
  matchName,
  /**
   *
   */
  suggestPlaces: (workbook, metrics) => suggest(bookOf(workbook), metrics),
  /**
   *
   */
  placeAt(workbook, metric, pick, settings, today) {
    const mapped = mapPlace(bookOf(workbook), metric.id, pick, settings, today);
    if (!mapped.ok) return mapped;
    const preview: SpreadsheetValue[] = mapped.figures.flatMap((f) =>
      f.value === undefined ? [] : [{ metricId: metric.id, period: f.period, value: f.value }],
    );
    return { ok: true, place: mapped.place, preview };
  },
  find,
  /**
   *
   */
  outgoing(reading, source) {
    const values = reading.values.map(({ metricId, period, value }) => ({ metricId, period, value }));
    const anchors = source.places
      .filter((place) => values.some((v) => v.metricId === place.metricId))
      .map((place) => ({ metricId: place.metricId, labels: labelsOf(place.anchors) }));
    return { values, anchors };
  },
};
