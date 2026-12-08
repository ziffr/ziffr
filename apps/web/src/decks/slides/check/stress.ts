// The stress samples of the browser check (spec 0069; GLOSSARY: Slide, Slide Type, Metric): numbers very unlike the
// demo's, as data shapes, each put on every slide that draws figures. A new shape is one line in SHAPES, a new form of
// slide one line in FORMS. Test material: no screen imports it.
import type { SlideSource } from "@ziffr/core/deck-drawing/slide-type";
import type { BreakdownRow, CanvasData, Metric } from "@ziffr/core/types";

/** Numbers of one kind: values by month, oldest first, and what they are read against. */
type Shape = {
  values: number[];
  /** The target of the month at `i`; absent: none. */
  aim?: (i: number) => number;
  metric?: Partial<Metric>;
  style?: CanvasData["numberStyle"];
};

const run = (count: number, at: (i: number) => number) => Array.from({ length: count }, (_, i) => Math.round(at(i) * 1000) / 1000);
const wave = (from: number, by: number, count = 12) => run(count, (i) => from + by * Math.sin(i * 1.7));
const flat = (v: number) => () => v;

/** The shapes of numbers a slide must stand. */
export const SHAPES: Record<string, Shape> = {
  "target far above": { values: wave(110, 15), aim: flat(1000) },
  "target far below": { values: wave(1100, 90), aim: flat(12) },
  "target jumps": { values: wave(300, 40), aim: (i) => (i % 3 ? 320 : 900) },
  "target crossed": { values: run(12, (i) => (i % 2 ? 130 : 70)), aim: flat(100) },
  "target just above": { values: wave(500, 6), aim: flat(515) },
  "target at the top of low columns": { values: [900, 40, 35, 50, 45, 30, 55, 40, 38, 42, 36, 44], aim: flat(70) },
  "range target": { values: wave(100, 25), metric: { polarity: "target", target_min: 90, target_max: 110 } },
  "one outlier": { values: run(12, (i) => (i === 4 ? 98_000 : 40 + i)), aim: flat(60) },
  "nearly equal": { values: run(12, (i) => 1000 + (i % 4) / 10), aim: flat(1000.2) },
  "all negative": { values: wave(-420, 130), aim: flat(-300), metric: { polarity: "lower" } },
  "mixed signs": { values: run(12, (i) => (i % 3 ? 25 + i : -60 + i)), aim: flat(0) },
  "some zeros": { values: [0, 0, 12, 0, 7, 0, 0, 3, 0, 9, 0, 0], aim: flat(5) },
  "all zeros": { values: run(12, () => 0), aim: flat(10) },
  "one period": { values: [42], aim: flat(100) },
  "two periods": { values: [-3, 4_800_000], aim: flat(5_000_000) },
  "24 periods": { values: wave(5_200, 900, 24), aim: (i) => 4_800 + i * 60 },
  "24 periods of small wide figures": { values: wave(-12.345, 6, 24), metric: { decimals: 3 } },
  billions: { values: run(12, (i) => 987_000_000_000 + i * 13_400_000_000), aim: flat(1_100_000_000_000) },
  thousandths: { values: run(12, (i) => 0.003 + (i % 5) / 1000), aim: flat(0.004), metric: { decimals: 3, unit: "" } },
  "percent near 0": { values: run(12, (i) => (i % 4) / 10), aim: flat(0.5), metric: { unit: "%", polarity: "lower" } },
  "percent near 100": { values: run(12, (i) => 99.2 + (i % 5) / 5), aim: flat(99.5), metric: { unit: "%" } },
  "comma decimals": { values: wave(1_234_567.8, 210_000), aim: flat(1_300_000.5), style: "1.234,5" },
  "long unit words": { values: wave(12_500, 3_000), aim: flat(14_000), metric: { unit: "enterprise subscriptions" } },
  "no target": { values: wave(70_000, 9_000) },
};

const month = (back: number) => new Date(Date.UTC(2026, 8 - back, 1)).toISOString().slice(0, 10);

type Form = {
  type: string;
  options?: Record<string, unknown>;
  /** The Metrics listed, each as a share of the shape's values and targets; negative turns them round. */
  shares?: number[];
  metric?: (i: number) => Partial<Metric>;
};

const shares = (count: number) => Array.from({ length: count }, (_, i) => 1 - i * 0.11);

/** The slides that draw figures, in their forms. */
const FORMS: Record<string, Form> = {
  chart: { type: "chart" },
  line: { type: "chart", options: { form: "line" } },
  "two charts": { type: "chart", shares: [1, -0.4] },
  "part and reference": { type: "chart", shares: [1, 0.55, 1.15], options: { part: true, reference: true } },
  board: { type: "chart", shares: [1, 0.5, 0.3], options: { side: 2, lead: true } },
  "board stacked": { type: "chart", shares: [1, 0.6, 0.3], options: { part: true, rest: "The rest", side: 1 } },
  "cards over chart": { type: "chart", shares: [1, 0.3, 0.2, 0.1], options: { bridge: true } },
  summary: { type: "summary", shares: shares(4) },
  "summary of one": { type: "summary" },
  "summary of eight": { type: "summary", shares: shares(8) },
  table: { type: "table", shares: shares(6) },
  bridge: { type: "bridge", shares: [0.5, 1, 0.3, 0.2], metric: (i) => (i ? {} : { formula: "{m2} - {m3} - {m4}" }) },
  "bridge by part": { type: "bridge" },
  "driver tree": { type: "driver-tree", shares: [1, 0.02, 50], metric: (i) => (i ? {} : { formula: "{m2} * {m3}" }) },
  mosaic: { type: "mosaic" },
  "gap table": { type: "gap-table", shares: [1, 1.1] },
};

/** One stress sample: a deck of one slide and its data. */
export type Stress = { name: string; slide: Partial<SlideSource> & { type: string }; data: Partial<CanvasData> };

const PARTS = ["Germany", "North America", "Nordic countries", "Asia and Pacific", "Africa"];

function sample(shapeName: string, formName: string): Stress {
  const shape = SHAPES[shapeName]!;
  const form = FORMS[formName]!;
  const list = form.shares ?? [1];
  const count = shape.values.length;
  const dated = (share: number, value: (i: number) => number) => run(count, (i) => value(i) * share).map((v, i) => ({ period: month(count - 1 - i), value: v }));
  const metrics = list.map(
    (_, i) =>
      ({ id: i + 1, slug: `m${i + 1}`, name: i ? `Revenue of ${PARTS[(i - 1) % PARTS.length]}` : "Revenue", formula: null, polarity: "higher", period: "month", decimals: 1, unit: "€", unit_position: "after", target_min: null, target_max: null, ...shape.metric, ...form.metric?.(i) }) as Metric,
  );
  // The newest value and the one before it, split over parts, for the slides that read Breakdowns.
  const rows = (value: number): BreakdownRow[] => [0.4, 0.3, 0.2, 0.1, 0].map((part, r) => ({ label: PARTS[r]!, value: value * part, parts: [{ label: "Large", value: value * part * 0.7 }, { label: "Small", value: value * part * 0.3 }] }));
  const [before, now] = [shape.values.at(-2), shape.values.at(-1)!];
  const options = { periods: count, target: true, ...form.options };
  return {
    name: `${shapeName}, ${formName}`,
    slide: { type: form.type, metrics: metrics.map((m) => m.id), options },
    data: {
      metrics,
      series: Object.fromEntries(list.map((share, i) => [`m${i + 1}`, dated(share, (at) => shape.values[at]!)])),
      targets: shape.aim ? Object.fromEntries(list.map((share, i) => [i + 1, dated(share, shape.aim!)])) : {},
      breakdowns: Object.fromEntries(list.map((share, i) => [i + 1, Object.fromEntries([[month(0), rows(now * share)], ...(before === undefined ? [] : [[month(1), rows(before * share)]])])])),
      projections: {},
      yearStart: 1,
      numberStyle: shape.style ?? "1,234.5",
    },
  };
}

/** Every shape on every form. */
export const stressSamples = (): Stress[] => Object.keys(SHAPES).flatMap((shape) => Object.keys(FORMS).map((form) => sample(shape, form)));

/** The cases hardest to draw well, for a person to look at (the contact sheet of slides.browser.test.ts). */
export const HARDEST = [
  "target far above, chart",
  "target far below, two charts",
  "target jumps, chart",
  "target crossed, line",
  "target just above, board",
  "target at the top of low columns, chart",
  "range target, chart",
  "one outlier, board",
  "one outlier, summary",
  "nearly equal, two charts",
  "all negative, board stacked",
  "all negative, chart",
  "mixed signs, part and reference",
  "mixed signs, bridge",
  "all zeros, chart",
  "some zeros, mosaic",
  "one period, chart",
  "two periods, cards over chart",
  "24 periods, board",
  "24 periods of small wide figures, two charts",
  "billions, cards over chart",
  "billions, table",
  "thousandths, driver tree",
  "percent near 100, summary of eight",
  "percent near 0, two charts",
  "comma decimals, bridge by part",
  "long unit words, cards over chart",
  "long unit words, table",
  "long unit words, driver tree",
  "no target, gap table",
];
