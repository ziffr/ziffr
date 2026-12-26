// How the cards of one Section share slides (GLOSSARY: Section, Slide Type): as they stand on the Dashboard where that can be read on a slide, else wrapped into rows that can; a slide
// breaks only between rows, and nothing is made smaller than it can be read or left out. It reads the cards alone, never the data or the Deck Design, so the number of slides is known
// before a deck is made and is the same for every viewer who sees the same cards. Pure.
import type { SectionSlideCard } from "@ziffr/pack";

/** A card's place in its row, each from 0 to 1. `metrics` is what this slide shows of it: a long table goes on over several. */
export type SectionCell = { card: SectionSlideCard; metrics: number[]; from: number; x: number; y: number; w: number; h: number };
/** One row of cards. `figures`: single figures only, which need little height. `units`: its share of a slide's height. */
export type SectionRow = { figures: boolean; units: number; cells: SectionCell[] };

/** The gap between two cards. */
export const CARD_GAP = 20;
/** The height of a row of single figures beside other rows. */
export const FIGURE_H = 136;

// What a slide has for the cards in the least roomy Deck Design, and the smallest a card can still be read at.
const WIDTH = 1128;
const HEIGHT: Record<number, number> = { 2: 212, 3: 322, 4: 444 };
// Under this a chart in its card is too flat to read.
const CHART_H = 204;
const PAGE_UNITS = 4, PAGE_FIGURES = 6, ROW_FIGURES = 4;
// The most rows of a table one slide shows, and of one that may stand beside other cards.
const TABLE_ROWS = 7, SHORT_TABLE = 4;

const smallest = (c: SectionSlideCard) => (c.form === "number" ? { w: 200, h: FIGURE_H } : c.form === "chart" ? { w: 400 * c.metrics.length, h: CHART_H } : { w: 700, h: 100 + 52 * c.metrics.length });
const isFigure = (c: SectionSlideCard) => c.form === "number";
const isLong = (c: SectionSlideCard) => c.form === "table" && c.metrics.length > SHORT_TABLE;
const whole = (card: SectionSlideCard, at: Pick<SectionCell, "x" | "y" | "w" | "h">): SectionCell => ({ card, metrics: card.metrics, from: 0, ...at });

/** The cards in groups that stand side by side: each reaches into the height of another of its group. */
function bandsOf(cards: readonly SectionSlideCard[]): SectionSlideCard[][] {
  const bands: SectionSlideCard[][] = [];
  let end = -1;
  for (const c of [...cards].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (c.y >= end) bands.push([c]);
    else bands.at(-1)!.push(c);
    end = Math.max(end, c.y + c.h);
  }
  return bands;
}

/** The group exactly as on the Dashboard, or null where a card would be too small to read. */
function asPlaced(band: SectionSlideCard[]): SectionRow | null {
  const figures = band.every(isFigure);
  const left = Math.min(...band.map((c) => c.x)), top = Math.min(...band.map((c) => c.y));
  // One or two single figures keep their width; anything else fills the slide.
  const across = Math.max(figures ? 6 : 1, ...band.map((c) => c.x + c.w - left)), down = Math.max(...band.map((c) => c.y + c.h)) - top;
  const cells = band.map((c) => whole(c, { x: (c.x - left) / across, y: (c.y - top) / down, w: c.w / across, h: c.h / down }));
  const fits = (height: number) => cells.every((c) => c.w * (WIDTH + CARD_GAP) - CARD_GAP >= smallest(c.card).w && c.h * (height + CARD_GAP) - CARD_GAP >= smallest(c.card).h);
  if (figures) return band.length <= ROW_FIGURES && fits(FIGURE_H) ? { figures, units: 1, cells } : null;
  const units = [2, 3, 4].find((u) => fits(HEIGHT[u]!));
  return units && band.filter(isFigure).length <= PAGE_FIGURES ? { figures, units, cells } : null;
}

/** One row of cards beside each other, each as wide as its kind asks. */
function rowOf(cards: SectionSlideCard[]): SectionRow {
  const share = (c: SectionSlideCard) => (isFigure(c) ? 1 : 2);
  const figures = cards.every(isFigure);
  const all = Math.max(figures ? 2 : 1, cards.reduce((n, c) => n + share(c), 0));
  let x = 0;
  const cells = cards.map((c) => {
    const cell = whole(c, { x: x / all, y: 0, w: share(c) / all, h: 1 });
    x += share(c);
    return cell;
  });
  return { figures, units: figures ? 1 : cards.some((c) => c.form === "table" && c.metrics.length > 2) ? 3 : 2, cells };
}

/** The group's cards wrapped into rows, in their order: up to four figures, two charts, or a table. */
function wrapped(band: SectionSlideCard[]): SectionRow[] {
  // Figures first, as evenly as they go, so that five are three and two and not four and one.
  const figures = band.filter(isFigure), others = band.filter((c) => !isFigure(c));
  const rows: SectionSlideCard[][] = [];
  const lines = Math.ceil(figures.length / ROW_FIGURES);
  for (let i = 0, at = 0; i < lines; i++) {
    const n = Math.ceil((figures.length - at) / (lines - i));
    rows.push(figures.slice(at, at + n));
    at += n;
  }
  for (const c of others) {
    const last = rows.at(-1);
    const single = (k: SectionSlideCard) => k.form === "chart" && k.metrics.length === 1;
    if (single(c) && last?.length === 1 && single(last[0]!)) last.push(c);
    else rows.push([c]);
  }
  return rows.map(rowOf);
}

/** A long table as slides of its own; every one of them repeats the headings. */
function tablePages(card: SectionSlideCard): SectionRow[][] {
  const parts = Math.ceil(card.metrics.length / TABLE_ROWS);
  const per = Math.ceil(card.metrics.length / parts);
  return Array.from({ length: parts }, (_, i) => [{ figures: false, units: PAGE_UNITS, cells: [{ card, metrics: card.metrics.slice(i * per, (i + 1) * per), from: i * per, x: 0, y: 0, w: 1, h: 1 }] }]);
}

/** Whether the rows leave every row that is not of single figures the height a chart needs. */
function fitsHeight(rows: SectionRow[]): boolean {
  const figures = rows.filter((r) => r.figures).length, others = rows.length - figures;
  return !others || HEIGHT[4]! - figures * FIGURE_H - (rows.length - 1) * CARD_GAP >= others * CHART_H;
}

const figuresIn = (rows: SectionRow[]) => rows.reduce((n, r) => n + r.cells.filter((c) => isFigure(c.card)).length, 0);

/** The slides of one Section, each as its rows from top to bottom. Every card is on one of them; a long table on as many as it needs. */
export function sectionPages(cards: readonly SectionSlideCard[]): SectionRow[][] {
  const pages: SectionRow[][] = [];
  let open: SectionRow[] | null = null;
  for (const band of bandsOf(cards)) {
    const beside = band.filter((c) => !isLong(c));
    const placed = beside.length ? asPlaced(beside) : null;
    for (const row of placed ? [placed] : wrapped(beside)) {
      if (open && open.reduce((n, r) => n + r.units, row.units) <= PAGE_UNITS && figuresIn([...open, row]) <= PAGE_FIGURES && fitsHeight([...open, row])) open.push(row);
      else pages.push((open = [row]));
    }
    for (const table of band.filter(isLong)) {
      pages.push(...tablePages(table));
      open = null;
    }
  }
  return pages;
}
