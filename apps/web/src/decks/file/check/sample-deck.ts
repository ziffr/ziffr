// The made-up deck whose files are checked (spec 0069; GLOSSARY: Deck, Slide, Slide Type): one coherent deck with every
// slide type, drawn by the real drawing from made-up numbers. The owner opens its files in PowerPoint and Keynote, and
// CI validates them. Test material: no screen imports it.
import { drawDeck, type DeckDrawing, type DeckDrawingInput } from "@ziffr/core/deck-drawing/draw-deck";
import type { DeckDesignId } from "@ziffr/core/deck-drawing/designs";
import type { SlideSource } from "@ziffr/core/deck-drawing/slide-type";
import type { BreakdownRow, CanvasData, Metric } from "@ziffr/core/types";
import { DECK, slideOf, THEMES } from "../../slides/check/samples";
import { plainTheme } from "../plain";
import { FONT_SET, type DeckFileKind } from "../write-deck-file";

const MONTHS = ["2025-10-01", "2025-11-01", "2025-12-01", "2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01"];
const [BEFORE, NOW] = [MONTHS[10]!, MONTHS[11]!];

const metric = (id: number, name: string, more: Partial<Metric> = {}) =>
  ({
    id,
    slug: `m${id}`,
    name,
    formula: null,
    polarity: "higher",
    period: "month",
    decimals: 1,
    unit: "M€",
    unit_position: "after",
    target_min: null,
    target_max: null,
    description: `${name} of the month, counted when the books close.`,
    calculation_note: null,
    sources: ["web_form"],
    ...more,
  }) as Metric;

const series = (values: number[]) => values.map((value, i) => ({ period: MONTHS[i]!, value }));

const REGIONS = ["Germany", "United Kingdom", "Nordic countries", "Southern Europe"];
const SEGMENTS = ["Enterprise", "Mid-market", "Small business"];

/** A month's Breakdown by region, each region cut into the three segments. */
const byRegion = (totals: number[]): BreakdownRow[] =>
  totals.map((value, i) => {
    const first = Math.round(value * 5) / 10;
    const second = Math.round(value * 3) / 10;
    return { label: REGIONS[i]!, value, parts: [first, second, Math.round((value - first - second) * 10) / 10].map((v, s) => ({ label: SEGMENTS[s]!, value: v })) };
  });

const revenue = [8.2, 8.6, 9.4, 9.1, 9.6, 10.1, 10.8, 11.0, 11.7, 11.2, 11.9, 12.4];
const costs = [3.1, 3.2, 3.6, 3.5, 3.7, 3.9, 4.2, 4.2, 4.5, 4.4, 4.6, 4.8];
const margins = revenue.map((r, i) => Math.round(((r - costs[i]!) / r) * 1000) / 10);

// Only what the made drawing reads; the rest of what a dashboard is sent is left out.
const PART: Partial<CanvasData> = {
  metrics: [
    metric(1, "Revenue", { target_min: 12 }),
    metric(2, "Quota"),
    metric(3, "Gross margin", { unit: "%", formula: "({m1} - {m4}) / {m1} * 100", target_min: 63, sources: [] }),
    metric(4, "Cost of sales", { polarity: "lower", sources: ["api"] }),
    metric(5, "New customers", { unit: "", decimals: 0 }),
  ],
  series: {
    m1: series(revenue),
    m2: series(revenue.map((r) => Math.round((r + 0.4) * 10) / 10)),
    m3: series(margins),
    m4: series(costs),
    m5: series([31, 28, 36, 30, 33, 38, 41, 39, 44, 40, 47, 52]),
  },
  breakdowns: {
    1: { [BEFORE]: byRegion([5.1, 3.2, 2.1, 1.5]), [NOW]: byRegion([5.6, 3.0, 2.4, 1.4]) },
    2: { [BEFORE]: byRegion([5.2, 3.4, 2.2, 1.5]), [NOW]: byRegion([5.4, 3.5, 2.2, 1.7]) },
  },
  targets: {},
  projections: {},
  yearStart: 1,
  numberStyle: "1,234.5",
};
const DATA = PART as CanvasData;

const slide = (type: string, metrics: number[], options: Record<string, unknown> = {}, more: Partial<SlideSource> = {}) => slideOf(type, { metrics, options, ...more });

/** The slides of the sample deck: every slide type once. */
export const SAMPLE_SLIDES: SlideSource[] = [
  slide("cover", []),
  slide("summary", [1, 3, 5], { periods: 12, target: true }),
  slide("chart", [1, 4], { periods: 12, target: true }),
  slide("table", [1, 2, 3, 4, 5]),
  slide("bridge", [1]),
  slide("mosaic", [1]),
  slide("gap-table", [1, 2]),
  slide("driver-tree", [3, 1, 4]),
  slide("questions", [1], {}, {
    answers: [
      { question: "What moved revenue this month?", text: "Two large renewals closed early in Germany.\nThe United Kingdom lost one account to a bundled offer.", writtenOn: NOW },
      { question: "What do we do before the next review?", text: "Price the support bundle and offer it to the ten largest accounts.", writtenOn: NOW },
    ],
  }),
  slide("section-summary", []),
  slide("section", [1, 3], { name: "Money", line: { show: "problems" }, cards: [{ x: 0, y: 0, w: 4, h: 4, metrics: [1], form: "number" }, { x: 4, y: 0, w: 8, h: 4, metrics: [3], form: "chart" }] }),
  slide("section", [5], { name: "Customers", line: { show: "problems" }, cards: [{ x: 0, y: 0, w: 6, h: 4, metrics: [5], form: "number" }] }, { id: "sl_customers" }),
  slide("definitions", [1, 3, 4]),
  slide("about", []),
];

/** What the sample deck is drawn from, for one design, Theme and kind of file. */
export const sampleInput = (design: DeckDesignId, kind: DeckFileKind, theme = "ziffr-light", more: Partial<DeckDrawingInput> = {}): DeckDrawingInput => ({
  ...DECK,
  name: "Northwind monthly review",
  period: "September 2026",
  data: DATA,
  design,
  emphasis: "strong",
  theme: kind === "plain" ? plainTheme(THEMES[theme]!) : THEMES[theme]!,
  fonts: FONT_SET[kind],
  slides: SAMPLE_SLIDES,
  ...more,
});

/** The sample deck drawn. */
export const sampleDrawing = (...args: Parameters<typeof sampleInput>): DeckDrawing => drawDeck(sampleInput(...args));
