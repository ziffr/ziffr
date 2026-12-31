// Where a Place (spec 0147) is in an opened file, and what its cells say. A table is read through a View: lines that
// hold one Metric each, and positions that hold one period each. For a table "down" rows and columns change places, so
// one set of rules serves both.
import { type Dated, dated, figure, fromIso, iso, isLabel, isoWeek, labelKey, lastCompleted, periodStart, yearOf } from "./spreadsheet-reading-cells";
import type { Book, Cell, Sheet } from "./spreadsheet-reading-file";
import { filled, merged, newWork, spend, textCells, TooMuchWork, type Work } from "./spreadsheet-reading-index";
import type { HeldReason, Place, PlaceSettings } from "./spreadsheet-source";

/** One period of a Place: its figure, or why it is held (a value goes with a hold that a person can lift). */
export type PeriodFigure = { period: string; value?: number; reason?: HeldReason };

/** What one file says about one Place. `found` is false when nothing in the file answers to it. */
export type Located = { found: false } | { found: true; line: HeldReason } | { found: true; figures: PeriodFigure[] };

// Anchors that are not labels of a row or column carry a prefix that no label of a cell has.
const SEPARATOR = "\u001f";
const tagged = (tag: string, value: string) => `${tag}${SEPARATOR}${value}`;
const tagOf = (anchors: string[], tag: string) =>
  anchors.find((anchor) => anchor.startsWith(tag + SEPARATOR))?.slice(tag.length + 1);

/** The labels among a Place's anchors, the nearest one first. */
export const labelsOf = (anchors: string[]) => anchors.filter((anchor) => !/^(tab|section|title|lead|date|datetab|offset)\u001f/.test(anchor));

/** A cell, or the first cell of the merged area that covers it. */
function cellAt(work: Work, sheet: Sheet, r: number, c: number): Cell | undefined {
  spend(work);
  const own = sheet.rows.get(r)?.get(c);
  if (own) return own;
  const area = merged(work, sheet, r, c);
  return area ? sheet.rows.get(area.r)?.get(area.c) : undefined;
}

type View = {
  sheet: Sheet;
  down: boolean;
  lines: number;
  positions: number;
  /** The positions of a line that hold something, merged areas included, in order. */
  filled(line: number): number[];
  at(line: number, pos: number): Cell | undefined;
  own(line: number, pos: number): Cell | undefined;
  /** True when the merged area of this cell reaches the other line too. */
  spans(line: number, pos: number, other: number): boolean;
};

function viewOf(work: Work, sheet: Sheet, down: boolean): View {
  return {
    sheet,
    down,
    lines: (down ? sheet.lastCol : sheet.lastRow) + 1,
    positions: (down ? sheet.lastRow : sheet.lastCol) + 1,
    filled: (line) => filled(work, sheet, down, line),
    at: (line, pos) => (down ? cellAt(work, sheet, pos, line) : cellAt(work, sheet, line, pos)),
    own: (line, pos) => (down ? sheet.rows.get(pos)?.get(line) : sheet.rows.get(line)?.get(pos)),
    spans: (line, pos, other) => {
      const area = down ? merged(work, sheet, pos, line) : merged(work, sheet, line, pos);
      if (!area) return false;
      return down ? other >= area.c && other <= area.c2 : other >= area.r && other <= area.r2;
    },
  };
}

type Ctx = { book: Book; settings: PlaceSettings; today: number; work: Work; kind: string };
type Cache = Map<number, Map<number, Dated>>;

// How far above a line its header, or the name of its section, is looked for.
const LOOK_UP = 5_000;
const DAY = 86_400_000;
// Excel's own limit of a formula.
const FORMULA_CHARS = 8_192;

/** What of the settings decides how a cell's text is read. */
const kindOf = (s: PlaceSettings) => JSON.stringify([s.periodLength, s.numberStyle, s.fiscalYear]);

// A file is untrusted: what a text says is paid for by its length and worked out once per cell and kind of settings.
const labels = new WeakMap<Cell, Map<string, boolean>>();
const dates = new WeakMap<Cell, Map<string, Dated | null>>();
const keys = new WeakMap<Work, Map<string, string>>();

function once<T>(ctx: Ctx, memo: WeakMap<Cell, Map<string, T>>, cell: Cell, read: () => T): T {
  spend(ctx.work);
  let byKind = memo.get(cell);
  if (!byKind) memo.set(cell, (byKind = new Map()));
  let found = byKind.get(ctx.kind);
  if (found === undefined) {
    spend(ctx.work, cell.s!.length);
    byKind.set(ctx.kind, (found = read()));
  }
  return found;
}

const label = (ctx: Ctx, cell: Cell | undefined) =>
  cell?.t === "s" && once(ctx, labels, cell, () => isLabel(cell, ctx.settings, ctx.book.date1904));

/** `dated` for the cells of a sheet. */
function dateOf(ctx: Ctx, cell: Cell | undefined, settings = ctx.settings): Dated | null {
  const read = () => dated(cell, settings, ctx.book.date1904);
  return cell?.t === "s" && settings === ctx.settings ? once(ctx, dates, cell, read) : read();
}

/** `labelKey`, paid for and worked out once per text. */
function keyOf(ctx: Ctx, text: string): string {
  spend(ctx.work);
  let memo = keys.get(ctx.work);
  if (!memo) keys.set(ctx.work, (memo = new Map()));
  let found = memo.get(text);
  if (found === undefined) {
    spend(ctx.work, text.length);
    memo.set(text, (found = labelKey(text)));
  }
  return found;
}

/** Which period of its length a time is, counted in whole periods. */
function ordinal(time: number, length: PlaceSettings["periodLength"]): number {
  const d = new Date(periodStart(time, length));
  if (length === "day" || length === "week") return d.getTime() / (length === "day" ? DAY : 7 * DAY);
  if (length === "year") return d.getUTCFullYear();
  const months = d.getUTCFullYear() * 12 + d.getUTCMonth();
  return length === "quarter" ? months / 3 : months;
}

/**
 * Which numbers without a date format are the dates of a header: those in a run that steps by one period, forwards or
 * backwards (a period may repeat, as actual beside plan), over two periods at least, three for days. Amounts of that
 * size (41,000 is a day in 2012) land on month starts by chance, but not in step. The rest heads nothing.
 */
function inStep(times: number[], length: PlaceSettings["periodLength"]): Set<number> {
  const at = times.map((t) => ordinal(t, length));
  const out = new Set<number>();
  for (let start = 0, i = 1, direction = 0, periods = 1; i <= at.length; i++) {
    const step = i < at.length ? at[i]! - at[i - 1]! : NaN;
    if (step === 0) continue;
    if (Math.abs(step) === 1 && (direction === 0 || step === direction)) {
      direction = step;
      periods++;
      continue;
    }
    if (periods >= (length === "day" ? 3 : 2)) for (let j = start; j < i; j++) out.add(j);
    start = i;
    direction = 0;
    periods = 1;
  }
  return out;
}

/** The dates a header line holds, by position. Numbers that only might be dates count together or not at all. */
function headerDates(ctx: Ctx, view: View, line: number, cache: Cache): Map<number, Dated> {
  let found = cache.get(line);
  if (found) return found;
  found = new Map();
  const serials: number[] = [];
  for (const pos of view.filled(line)) {
    const value = dateOf(ctx, view.at(line, pos));
    if (!value) continue;
    found.set(pos, value);
    if (value.kind === "date" && value.serial) serials.push(pos);
  }
  const times = serials.sort((a, b) => a - b).map((pos) => (found.get(pos) as { time: number }).time);
  spend(ctx.work, serials.length);
  const dated = inStep(times, ctx.settings.periodLength);
  serials.forEach((pos, i) => dated.has(i) || found.delete(pos));
  cache.set(line, found);
  return found;
}

/** The nearest line above `line` that dates a position after `after`. */
function headerAbove(ctx: Ctx, view: View, line: number, test: (dates: Map<number, Dated>) => boolean, cache: Cache): number {
  for (let h = line - 1; h >= Math.max(0, line - LOOK_UP); h--) {
    const dates = headerDates(ctx, view, h, cache);
    spend(ctx.work, dates.size + 1);
    if (test(dates) && !isRecord(ctx, view, h, dates)) return h;
  }
  return -1;
}

/** A line of figures that also holds dates (a start date, an end date) heads nothing: it has more numbers than dates. */
function isRecord(ctx: Ctx, view: View, line: number, dates: Map<number, Dated>): boolean {
  let first = Infinity;
  for (const pos of dates.keys()) if (pos < first) first = pos;
  let numbers = 0;
  for (const pos of view.filled(line)) {
    spend(ctx.work);
    if (pos > first && !dates.has(pos) && view.own(line, pos)?.t === "n") numbers++;
  }
  return numbers > dates.size;
}

/** A position that belongs to another table's labels: nothing heads it and the line has a text there. */
const otherLabel = (ctx: Ctx, view: View, header: number, line: number, pos: number) =>
  view.at(header, pos) === undefined && label(ctx, view.at(line, pos));

/** The dated positions of the table that starts after `lc`. */
function block(ctx: Ctx, view: View, header: number, line: number, lc: number, cache: Cache): number[] {
  const dates = headerDates(ctx, view, header, cache);
  const out: number[] = [];
  // Only a dated position or one with a cell on this line can matter.
  const spots = [...new Set([...dates.keys(), ...view.filled(line)])].sort((a, b) => a - b);
  spend(ctx.work, spots.length);
  for (const pos of spots) {
    if (pos <= lc) continue;
    if (dates.has(pos)) out.push(pos);
    else if (out.length > 0 && otherLabel(ctx, view, header, line, pos)) break;
  }
  return out;
}

/** The label positions before the first dated position of a table, nearest first. */
function labelsBefore(ctx: Ctx, view: View, header: number, line: number, first: number, cache: Cache): number[] {
  const dates = headerDates(ctx, view, header, cache);
  const out: number[] = [];
  let stop = -1;
  for (const pos of dates.keys()) if (pos < first && pos > stop) stop = pos;
  const spots = view.filled(line);
  spend(ctx.work, spots.length + dates.size);
  for (let i = spots.length - 1; i >= 0 && spots[i]! > stop; i--) {
    const pos = spots[i]!;
    if (pos >= first) continue;
    // A text that also covers the header line is the title of the table, not the name of this line.
    if (label(ctx, view.at(line, pos)) && !view.spans(line, pos, header)) out.push(pos);
  }
  return out;
}

// What one row says to the three searches above a line, per tab: every line under a header asks the same rows.
const rowsRead = new WeakMap<Sheet, Map<string, Map<number, unknown>>>();

/**
 * Reads each row above a line once for the same header, label column and positions. The positions of a table are those
 * with dates after its label column up to where it ends, so their number names them.
 */
function rowReader<T>(ctx: Ctx, view: View, what: string, header: number, lc: number, positions: number[], read: (r: number, wanted: Set<number>) => T): (r: number) => T {
  let byKey = rowsRead.get(view.sheet);
  if (!byKey) rowsRead.set(view.sheet, (byKey = new Map()));
  const key = `${what}|${ctx.kind}|${header}|${lc}|${positions.length}`;
  let rows = byKey.get(key) as Map<number, T> | undefined;
  if (!rows) byKey.set(key, (rows = new Map()));
  spend(ctx.work, positions.length);
  const wanted = new Set(positions);
  return (r) => {
    spend(ctx.work);
    let found = rows.get(r);
    if (found === undefined && !rows.has(r)) rows.set(r, (found = read(r, wanted)));
    return found as T;
  };
}

/** The section a line of a table "across" stands under: a text with nothing else in its row. */
function sectionOf(ctx: Ctx, view: View, header: number, line: number, lc: number, positions: number[]): string | undefined {
  if (view.down) return undefined;
  const row = rowReader(ctx, view, "section", header, lc, positions, (r, wanted) => {
    const cell = view.own(r, lc);
    if (cell?.t !== "s") return undefined;
    for (const pos of view.sheet.rows.get(r)!.keys()) {
      spend(ctx.work);
      if (wanted.has(pos)) return undefined;
    }
    return label(ctx, cell) ? cell.s : undefined;
  });
  for (let r = line - 1; r > Math.max(header, line - LOOK_UP); r--) {
    const section = row(r);
    if (section !== undefined) return section;
  }
  return undefined;
}

// Plan and variance columns under the same month are not the figure that happened.
/**
 * The title of the block a line is in, where it stands left of the labels: the nearest row above with a text there and
 * no figure of its own. One header over several blocks with the same lines.
 */
function titleOf(ctx: Ctx, view: View, header: number, line: number, lc: number, positions: number[]): string | undefined {
  if (view.down) return undefined;
  const row = rowReader(ctx, view, "title", header, lc, positions, (r, wanted) => {
    const cells = view.sheet.rows.get(r);
    if (!cells) return undefined;
    for (const [c, cell] of cells) {
      spend(ctx.work);
      if (wanted.has(c) && (cell.t !== "s" || cell.f)) return undefined;
    }
    let title: { c: number; text: string } | undefined;
    for (const [c, cell] of cells) {
      spend(ctx.work);
      if (c < lc && label(ctx, cell) && !(title && title.c < c)) title = { c, text: cell.s! };
    }
    return title?.text;
  });
  for (let r = line - 1; r > Math.max(header, line - LOOK_UP); r--) {
    const title = row(r);
    if (title !== undefined) return title;
  }
  return undefined;
}

/**
 * The first line of the group a line is in, a group being the rows since the last empty one: a line with figures of its
 * own can head the lines below it without being a section heading. None for the first line itself.
 */
function leadOf(ctx: Ctx, view: View, header: number, line: number, lc: number, positions: number[]): string | undefined {
  if (view.down) return undefined;
  const row = rowReader(ctx, view, "lead", header, lc, positions, (r, wanted) => {
    let text: { c: number; text: string } | undefined;
    let used = false;
    for (const [c, cell] of view.sheet.rows.get(r) ?? []) {
      spend(ctx.work);
      if (c > lc && !wanted.has(c)) continue;
      used = true;
      if (c <= lc && label(ctx, cell) && !(text && text.c > c)) text = { c, text: cell.s! };
    }
    return { used, text: text?.text };
  });
  let lead: string | undefined;
  for (let r = line - 1; r > Math.max(header, line - LOOK_UP); r--) {
    const found = row(r);
    if (!found.used) return lead;
    lead = found.text;
  }
  return lead;
}

// What tells a line apart where its labels and section are there twice, tried in this order when it is mapped.
const TELLING = [["title", titleOf], ["lead", leadOf]] as const;

const PLAN = /(^|[^\p{L}])(plan|planned|budget|forecast|fc|prior year|previous year|vorjahr|target|soll|ziel|prognose|outlook|var|variance|varianz|abw|abweichung|delta|diff|Δ)([^\p{L}]|$)/iu;

/** The header texts of a position: the header itself, what stands above it, and sub-headers below it. */
function stacks(ctx: Ctx, view: View, header: number, line: number, lc: number): (pos: number) => string[] {
  const levels: number[] = [];
  for (let h = Math.max(0, header - 3); h < line; h++) {
    spend(ctx.work);
    if (h > header && view.own(h, lc) !== undefined) continue;
    if (view.filled(h).length > 0) levels.push(h);
  }
  return (pos) => {
    const out: string[] = [];
    for (const h of levels) {
      const cell = view.at(h, pos);
      if (cell?.t === "s") out.push(cell.s!);
    }
    return out;
  };
}

/** The periods of the positions of a table, or why the whole line is held. */
function periods(ctx: Ctx, view: View, header: number, positions: number[], cache: Cache): Map<number, number> | HeldReason {
  const { settings } = ctx;
  const dates = headerDates(ctx, view, header, cache);
  const out = new Map<number, number>();
  let assumed = false;
  let last = 0;
  let previous = 0;
  for (const pos of positions) {
    const value = dates.get(pos)!;
    if (value.kind === "date") {
      out.set(pos, periodStart(value.time, settings.periodLength));
      continue;
    }
    let year: number | null = null;
    for (let h = header - 1; h >= Math.max(0, header - 2) && year === null; h--) year = yearOf(view.at(h, pos));
    if (year === null && settings.yearCell) {
      const at = address(settings.yearCell.cell);
      const sheet = ctx.book.sheets.find((s) => s.name === settings.yearCell!.tab) ?? view.sheet;
      year = at ? yearOf(cellAt(ctx.work, sheet, at.r, at.c)) : null;
    } else if (year === null && settings.year !== undefined) {
      year = settings.year;
      assumed = true;
      const n = value.kind === "week" ? value.week : value.month;
      // The numbers start again and nothing says that a new year does.
      if (n <= previous) return "period_ambiguous";
      previous = n;
      last = Math.max(last, value.kind === "week" ? (n >= 52 ? 12 : 1) : n);
    }
    if (year === null) return "period_ambiguous";
    out.set(pos, value.kind === "week" ? isoWeek(year, value.week) : Date.UTC(year, value.month - 1, 1));
  }
  // A year given once at mapping: a later year's file with only its first months cannot be told from the old one.
  if (assumed && new Date(ctx.today).getUTCFullYear() > settings.year! && last < 12) return "period_ambiguous";
  return out;
}

/**
 * Whether a text holds one of the words. A file is untrusted: each different text is paid for by its length times the
 * number of words before it is read, and read only once.
 */
function wordTest(work: Work, words: string[]): (text: string) => boolean {
  const wanted = words.map(labelKey);
  const read = new Map<string, boolean>();
  return (text) => {
    spend(work);
    let found = read.get(text);
    if (found === undefined) {
      spend(work, text.length * wanted.length);
      const parts = new Set(labelKey(text).split(/[^\p{L}\p{N}]+/u));
      read.set(text, (found = wanted.some((word) => parts.has(word))));
    }
    return found;
  };
}

// The status lines found further off, per tab: every Metric of a table would otherwise search for the same one.
const statusLines = new WeakMap<Sheet, Map<string, number[]>>();

/**
 * The lines across the table that say something for every position, one of the words among it: a status column beside
 * a table that was moved further off.
 */
function farFlags(ctx: Ctx, view: View, header: number, positions: number[], words: string[], has: (text: string) => boolean): number[] {
  let cache = statusLines.get(view.sheet);
  if (!cache) statusLines.set(view.sheet, (cache = new Map()));
  const key = JSON.stringify([view.down, header, positions[0], positions.length, words]);
  let found = cache.get(key);
  if (!found) {
    found = filled(ctx.work, view.sheet, !view.down, positions[0]!).filter(
      (l) => positions.every((pos) => textOf(view.at(l, pos)) !== "") && positions.some((pos) => has(textOf(view.at(l, pos)))),
    );
    cache.set(key, found);
  }
  return found;
}

/** Which positions are actual figures, or why the line is held. */
function actualPositions(ctx: Ctx, view: View, header: number, line: number, lc: number, positions: number[]): number[] | HeldReason {
  const rule = ctx.settings.actuals;
  const stack = stacks(ctx, view, header, line, lc);
  if (rule.kind === "header_words") {
    const has = wordTest(ctx.work, rule.words);
    return positions.filter((pos) => stack(pos).some(has));
  }
  const planned = new Set(positions.filter((pos) => stack(pos).some((t) => PLAN.test(t))));
  if (rule.kind === "up_to_last_completed") {
    // Where every column says "plan", the word is the title of the table.
    return planned.size === positions.length ? positions : positions.filter((pos) => !planned.has(pos));
  }
  const at = address(rule.cell.cell);
  const given = at ? (view.down ? at.c : at.r) : -1;
  const near = [given, header - 1, header - 2, header + 1];
  const has = wordTest(ctx.work, rule.words);
  const flagged = (l: number) => l >= 0 && l !== line && positions.some((pos) => has(textOf(view.at(l, pos))));
  let flags = near.find(flagged);
  if (flags === undefined && positions.length > 0) {
    const found = farFlags(ctx, view, header, positions, rule.words, has).filter((l) => l !== line);
    if (found.length === 1) flags = found[0];
  }
  return flags === undefined ? "period_ambiguous" : positions.filter((pos) => has(textOf(view.at(flags, pos))));
}

const textOf = (cell: Cell | undefined) => (cell?.t === "s" ? cell.s! : "");

/** "B7" as row and column from 0. */
export function address(cell: string): { r: number; c: number } | null {
  const parts = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/.exec(cell);
  if (!parts) return null;
  const c = [...parts[1]!].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  return { r: Number(parts[2]) - 1, c };
}

/** A row and column from 0 as "B7". */
export function cellName(r: number, c: number): string {
  let letters = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters + (r + 1);
}

/** True when a formula shows 0 only because every cell it points to is empty. */
function zeroFromNothing(ctx: Ctx, sheet: Sheet, cell: Cell): boolean {
  if (cell.t !== "n" || cell.n !== 0 || !cell.f) return false;
  // Longer than any spreadsheet allows: not read, and the 0 is held.
  if (cell.f.length > FORMULA_CHARS) return true;
  const formula = cell.f.replace(/"[^"]*"/g, "");
  const refs = /(\[[^\]]*\])?(?:('(?:[^']|'')+'|[\p{L}\p{N}_.]+)!)?\$?\b([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![\p{L}\p{N}_(!])/gu;
  let pointed = false;
  for (const [, external, tab, col, row, col2, row2] of formula.matchAll(refs)) {
    if (external || tab?.includes("[")) return false;
    const name = tab?.replace(/^'|'$/g, "").replace(/''/g, "'");
    const target = name ? ctx.book.sheets.find((s) => s.name === name) : sheet;
    const from = address(col! + row!);
    const to = col2 ? address(col2 + row2!) : from;
    if (!target || !from || !to) return false;
    pointed = true;
    // Walk whichever is smaller: the rows of the area, or the rows of the tab.
    const few = to.r - from.r < target.rows.size;
    const rows = few ? Array.from({ length: Math.max(0, to.r - from.r + 1) }, (_, i) => from.r + i) : [...target.rows.keys()];
    spend(ctx.work, rows.length);
    for (const r of rows) {
      const cells = r >= from.r && r <= to.r ? target.rows.get(r) : undefined;
      if (!cells) continue;
      spend(ctx.work, cells.size);
      for (const [c, other] of cells) if (c >= from.c && c <= to.c && !(other.t === "s" && other.s === "")) return false;
    }
  }
  return pointed;
}

/** One value cell for one period. */
function read(ctx: Ctx, sheet: Sheet, cell: Cell | undefined, period: number): PeriodFigure {
  const out = figure(cell, ctx.settings);
  const at = iso(period);
  if (cell?.struck) return "value" in out ? { period: at, value: out.value, reason: "struck_through" } : { period: at, reason: "struck_through" };
  if (!("value" in out)) return { period: at, reason: out.reason };
  if (zeroFromNothing(ctx, sheet, cell!)) return { period: at, value: out.value, reason: "formula_zero" };
  return { period: at, value: out.value };
}

type Candidate = { sheet: Sheet; line: number; lc: number; header: number; positions: number[] };

/** The figures of one found line, for every completed period. */
function lineFigures(ctx: Ctx, c: Candidate, down: boolean): Located {
  const view = viewOf(ctx.work, c.sheet, down);
  const cache = new Map() as Cache;
  const actual = actualPositions(ctx, view, c.header, c.line, c.lc, c.positions);
  if (typeof actual === "string") return { found: true, line: actual };
  const dates = periods(ctx, view, c.header, actual, cache);
  if (typeof dates === "string") return { found: true, line: dates };
  const newest = lastCompleted(ctx.today, ctx.settings.periodLength);
  const byPeriod = new Map<number, number[]>();
  for (const [pos, period] of dates) {
    if (period > newest) continue;
    const list = byPeriod.get(period);
    if (list) list.push(pos);
    else byPeriod.set(period, [pos]);
  }
  // One figure merged over several periods (a quarter's across its months) belongs to none of them.
  const covers = new Map<Cell, Set<number>>();
  for (const [pos, period] of dates) {
    const cell = view.at(c.line, pos);
    if (cell) covers.set(cell, (covers.get(cell) ?? new Set()).add(period));
  }
  const figures = [...byPeriod]
    .sort(([a], [b]) => a - b)
    .map(([period, positions]): PeriodFigure => {
      const cell = view.at(c.line, positions[0]!);
      const shared = !!cell && covers.get(cell)!.size > 1;
      // A period's columns that are one merged cell are one figure.
      const one = positions.length === 1 || (!!cell && positions.every((pos) => view.at(c.line, pos) === cell));
      return !one || shared ? { period: iso(period), reason: "period_ambiguous" } : read(ctx, c.sheet, cell, period);
    });
  return { found: true, figures };
}

/** Every line in the file whose labels are the ones remembered. */
function candidates(ctx: Ctx, down: boolean, anchors: string[]): Candidate[] {
  const labels = labelsOf(anchors).map(labelKey);
  const section = tagOf(anchors, "section");
  const out: Candidate[] = [];
  for (const sheet of ctx.book.sheets) {
    const view = viewOf(ctx.work, sheet, down);
    const cache: Cache = new Map();
    for (const { r, c: col, cell } of textCells(sheet, labels[0]!)) {
      spend(ctx.work);
      if (!label(ctx, cell)) continue;
      const [line, lc] = down ? [col, r] : [r, col];
      const header = headerAbove(ctx, view, line, (dates) => [...dates.keys()].some((pos) => pos > lc), cache);
      if (header < 0) continue;
      const positions = block(ctx, view, header, line, lc, cache);
      spend(ctx.work, positions.length);
      if (!positions.some((pos) => view.own(line, pos))) continue;
      const before = labelsBefore(ctx, view, header, line, positions[0]!, cache);
      if (before.indexOf(lc) < 0) continue;
      spend(ctx.work, before.length * labels.length);
      const texts = new Set(before.map((pos) => keyOf(ctx, view.at(line, pos)!.s!)));
      if (!labels.every((l) => texts.has(l))) continue;
      if (section !== undefined) {
        const under = sectionOf(ctx, view, header, line, lc, positions);
        if (under === undefined || keyOf(ctx, under) !== keyOf(ctx, section)) continue;
      }
      const told = TELLING.every(([tag, of]) => {
        const wanted = tagOf(anchors, tag);
        if (wanted === undefined) return true;
        const found = of(ctx, view, header, line, lc, positions);
        return found !== undefined && keyOf(ctx, found) === keyOf(ctx, wanted);
      });
      if (!told) continue;
      out.push({ sheet, line, lc, header, positions });
      // Two on one tab already mean "found twice", whatever else there is.
      if (out.filter((o) => o.sheet === sheet).length > 1) break;
    }
  }
  return out;
}

/** The candidates on the remembered tab; only when that tab is gone (renamed) those of all tabs. */
function onTab<T extends { sheet: Sheet }>(ctx: Ctx, anchors: string[], all: T[]): T[] {
  const tab = tagOf(anchors, "tab");
  return ctx.book.sheets.some((s) => s.name === tab) ? all.filter((c) => c.sheet.name === tab) : all;
}

// --- single cells ----------------------------------------------------------------------------------------------------

/** The value right of a label: the first cell with something in it, at most three columns on. */
function rightOf(sheet: Sheet, r: number, c: number): { c: number; cell: Cell | undefined } {
  for (let i = 1; i <= 3; i++) {
    const cell = sheet.rows.get(r)?.get(c + i);
    if (cell) return { c: c + i, cell };
  }
  return { c: c + 1, cell: undefined };
}

function labelCells(ctx: Ctx, text: string): { sheet: Sheet; r: number; c: number }[] {
  const wanted = labelKey(text);
  const out: { sheet: Sheet; r: number; c: number }[] = [];
  for (const sheet of ctx.book.sheets) {
    for (const { r, c, cell } of textCells(sheet, wanted)) {
      spend(ctx.work);
      if (label(ctx, cell)) out.push({ sheet, r, c });
    }
  }
  return out;
}

/** True when the cell right of the label is a column of a table with dates above it. */
function inTable(ctx: Ctx, sheet: Sheet, r: number, lc: number, cache: Cache): boolean {
  const view = viewOf(ctx.work, sheet, false);
  const c = rightOf(sheet, r, lc).c;
  for (let h = r - 1; h >= Math.max(0, r - LOOK_UP) && view.at(h, lc + 1) !== undefined; h--) {
    // One date alone is a date cell beside a figure, not the head of a table.
    const dates = headerDates(ctx, view, h, cache);
    if (dates.size > 1 && dates.has(c)) return true;
  }
  return false;
}

/** The period a single cell is for, by its date cell or its rule. */
function singlePeriod(ctx: Ctx, sheet: Sheet, labelAt: { r: number; c: number }, anchors: string[]): number | HeldReason {
  const rule = ctx.settings.dateRule!;
  const length = ctx.settings.periodLength;
  if (rule.kind === "current") return periodStart(ctx.today, length);
  if (rule.kind === "last_completed") return lastCompleted(ctx.today, length);
  const [dr, dc] = (tagOf(anchors, "offset") ?? "").split(",").map(Number);
  if (dr === undefined || dc === undefined) return "period_missing";
  const name = tagOf(anchors, "date");
  const other = tagOf(anchors, "datetab");
  if (other !== undefined) {
    const found = ctx.book.sheets.find((s) => s.name === other);
    if (!found) return "period_missing";
    sheet = found;
  }
  let r = labelAt.r + dr;
  let c = labelAt.c + dc;
  if (name !== undefined) {
    const named = labelCells(ctx, name).filter((cell) => cell.sheet === sheet);
    const same = named.find((cell) => cell.r === r && cell.c === c - 1);
    const only = same ?? (named.length === 1 ? named[0] : undefined);
    if (!only) return named.length ? "period_ambiguous" : "period_missing";
    r = only.r;
    c = rightOf(sheet, only.r, only.c).c;
  }
  const cell = sheet.rows.get(r)?.get(c);
  spend(ctx.work, cell?.s?.length ?? 1);
  const value = dateOf(ctx, cell, { ...ctx.settings, periodLength: "month" });
  if (value?.kind !== "date") return "period_missing";
  return value.time > ctx.today ? "period_ambiguous" : periodStart(value.time, length);
}

function locateSingle(ctx: Ctx, anchors: string[]): Located {
  const caches = new Map<Sheet, Cache>();
  const cacheOf = (sheet: Sheet) => caches.get(sheet) ?? caches.set(sheet, new Map()).get(sheet)!;
  const all = labelCells(ctx, labelsOf(anchors)[0] ?? "").filter((found) => !inTable(ctx, found.sheet, found.r, found.c, cacheOf(found.sheet)));
  const found = onTab(ctx, anchors, all);
  if (found.length === 0) return { found: false };
  if (found.length > 1) return { found: true, line: "found_twice" };
  const at = found[0]!;
  const period = singlePeriod(ctx, at.sheet, at, anchors);
  if (typeof period === "string") return { found: true, line: period };
  return { found: true, figures: [read(ctx, at.sheet, rightOf(at.sheet, at.r, at.c).cell, period)] };
}

// --- find and map ----------------------------------------------------------------------------------------------------

/** Looks a Place up in one opened file. */
export function locate(book: Book, place: Place, today: string, work: Work = newWork()): Located {
  const time = fromIso(today);
  if (time === null || labelsOf(place.anchors).length === 0) return { found: false };
  const ctx: Ctx = { book, settings: place.settings, today: time, work, kind: kindOf(place.settings) };
  try {
    return lookUp(ctx, place);
  } catch (error) {
    if (error instanceof TooMuchWork) return { found: true, line: "too_complex" };
    throw error;
  }
}

function lookUp(ctx: Ctx, place: Place): Located {
  if (place.shape === "single") return place.settings.dateRule ? locateSingle(ctx, place.anchors) : { found: false };
  const down = place.shape === "down";
  const found = onTab(ctx, place.anchors, candidates(ctx, down, place.anchors));
  if (found.length === 0) return { found: false };
  return found.length > 1 ? { found: true, line: "found_twice" } : lineFigures(ctx, found[0]!, down);
}

/** True when the file still has the tab this Place was on. */
export function hasTab(book: Book, place: Place): boolean {
  const tab = tagOf(place.anchors, "tab");
  return book.sheets.some((sheet) => sheet.name === tab);
}

/** The Place a person means who clicks one value cell. */
export function mapPlace(
  book: Book,
  metricId: number,
  pick: { tab: string; cell: string },
  settings: PlaceSettings,
  today: string,
): { ok: true; place: Place; figures: PeriodFigure[] } | { ok: false; reason: HeldReason } {
  const time = fromIso(today);
  const sheet = book.sheets.find((s) => s.name === pick.tab);
  const at = address(pick.cell);
  if (time === null || !sheet || !at) return { ok: false, reason: "not_found" };
  const ctx: Ctx = { book, settings, today: time, work: newWork(), kind: kindOf(settings) };
  try {
    return placeFrom(ctx, sheet, at, metricId, today);
  } catch (error) {
    if (error instanceof TooMuchWork) return { ok: false, reason: "too_complex" };
    throw error;
  }
}

function placeFrom(
  ctx: Ctx,
  sheet: Sheet,
  at: { r: number; c: number },
  metricId: number,
  today: string,
): ReturnType<typeof mapPlace> {
  const { book, settings } = ctx;
  const tab = tagged("tab", sheet.name);
  const done = (shape: Place["shape"], anchors: string[]) => {
    const place: Place = { metricId, shape, settings, anchors };
    const found = locate(book, place, today);
    if (!found.found) return { ok: false as const, reason: "not_found" as const };
    if ("line" in found) return { ok: false as const, reason: found.line };
    return { ok: true as const, place, figures: found.figures };
  };

  if (settings.dateRule) {
    let lc = at.c - 1;
    while (lc >= 0 && !label(ctx, sheet.rows.get(at.r)?.get(lc))) lc--;
    if (lc < 0) return { ok: false, reason: "not_found" };
    const anchors = [sheet.rows.get(at.r)!.get(lc)!.s!, tab];
    if (settings.dateRule.kind === "cell") {
      const date = address(settings.dateRule.cell.cell);
      const dateSheet = book.sheets.find((s) => s.name === (settings.dateRule as { cell: { tab: string } }).cell.tab);
      if (!date || !dateSheet) return { ok: false, reason: "period_missing" };
      if (dateSheet !== sheet) anchors.push(tagged("datetab", dateSheet.name));
      let named = date.c - 1;
      while (named >= 0 && !label(ctx, dateSheet.rows.get(date.r)?.get(named))) named--;
      if (named >= 0) anchors.push(tagged("date", dateSheet.rows.get(date.r)!.get(named)!.s!));
      anchors.push(tagged("offset", `${date.r - at.r},${date.c - lc}`));
    }
    return done("single", anchors);
  }

  // The dates are above the cell (a table across) or left of it (a table down): the nearer header with a label wins.
  let best: { down: boolean; anchors: string[]; distance: number; told: () => string[] } | null = null;
  for (const down of [false, true]) {
    const view = viewOf(ctx.work, sheet, down);
    const cache: Cache = new Map();
    const [line, pos] = down ? [at.c, at.r] : [at.r, at.c];
    const header = headerAbove(ctx, view, line, (dates) => dates.has(pos), cache);
    if (header < 0) continue;
    const dates = headerDates(ctx, view, header, cache);
    let first = pos;
    for (let j = pos - 1; j >= 0; j--) {
      if (dates.has(j)) first = j;
      else if (otherLabel(ctx, view, header, line, j)) break;
    }
    const before = labelsBefore(ctx, view, header, line, first, cache);
    if (before.length === 0 || (best && best.distance <= line - header)) continue;
    const anchors = before.map((j) => view.at(line, j)!.s!);
    const lc = before[0]!;
    const positions = block(ctx, view, header, line, lc, cache);
    const section = sectionOf(ctx, view, header, line, lc, positions);
    if (section !== undefined) anchors.push(tagged("section", section));
    const told = () =>
      TELLING.flatMap(([tag, of]) => {
        const text = of(ctx, view, header, line, lc, positions);
        return text === undefined ? [] : [tagged(tag, text)];
      });
    best = { down, anchors: [...anchors, tab], distance: line - header, told };
  }
  if (!best) return { ok: false, reason: "not_found" };
  const shape = best.down ? "down" : "across";
  const plain = done(shape, best.anchors);
  if (plain.ok || plain.reason !== "found_twice") return plain;
  // One more thing is remembered only where it is needed, and only if it then means the clicked line and no other.
  for (const more of best.told()) {
    const anchors = [...best.anchors, more];
    const found = onTab(ctx, anchors, candidates(ctx, best.down, anchors));
    const only = found.length === 1 ? found[0]! : undefined;
    if (only?.sheet === sheet && only.line === (best.down ? at.c : at.r)) return done(shape, anchors);
  }
  return plain;
}
