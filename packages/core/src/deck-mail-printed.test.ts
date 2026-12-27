// What a Deck Mail counts as printed by each slide (GLOSSARY: Deck Mail, Slide Type, Total).
import { describe, expect, it } from "vitest";

import { data, metric, slide } from "./deck-drawing/slides/test-slides";
import { mayPrint, shows } from "./deck-mail-printed";
import type { CanvasData } from "./types";

const month = (n: number) => `2026-${String(n).padStart(2, "0")}-01`;
const lead = metric(1, "Lead");
const other = metric(2, "Other");
// The lead ends in June, the other Metric in September.
const from = data([lead, other], {}, {
  series: { m1: [4, 5, 6].map((n) => ({ period: month(n), value: n })), m2: [4, 5, 6, 7, 8, 9].map((n) => ({ period: month(n), value: n })) },
} as Partial<CanvasData>);
const periods = (set?: Set<string>) => [...(set ?? [])].sort();

describe("what a slide of a Deck Mail shows", () => {
  it("claims nothing for a chart's part or reference, and reads them over the lead Metric's periods", () => {
    for (const role of ["part", "reference"]) {
      const chart = slide("chart", [1, 2], { [role]: true });
      expect(shows(chart, from).has(2)).toBe(false);
      expect(mayPrint(chart, other, from)).toEqual(expect.arrayContaining([month(4), month(5), month(6), month(9)]));
    }
  });

  it("counts a Metric that a worded headline writes, on a slide that prints no other figure", () => {
    for (const type of ["cover", "about", "definitions", "questions", "review"]) {
      expect(mayPrint(slide(type, [1, 2]), other, from)).toEqual([]);
      expect(mayPrint({ ...slide(type, [1, 2]), says: "Now {value:1}" }, other, from)).toEqual([month(8), month(9)]);
      expect(mayPrint({ ...slide(type, [1, 2]), says: "Up {change:1}" }, other, from)).toEqual([month(8), month(9)]);
    }
  });

  it("claims nothing from a gap table, a bridge, a driver tree, a mosaic or a chart beside cards, and reads them as printing every period", () => {
    const slides = [
      slide("gap-table", [1, 2], { total: true }),
      slide("bridge", [1, 2]),
      slide("driver-tree", [1, 2]),
      slide("mosaic", [1, 2]),
      slide("chart", [1, 2], { side: 1 }),
      slide("chart", [1, 2, 2], { bridge: true }),
      slide("table", [1, 2], { cards: 1 }),
    ];
    for (const s of slides) expect(shows(s, from).size, s.type).toBe(0);
    for (const s of slides.slice(0, 4)) expect(mayPrint(s, other, from), s.type).toHaveLength(6);
  });

  it("claims only the newest period of a summary's figures, and the chart's periods of its first Metric", () => {
    const shown = shows(slide("summary", [1, 2]), from);
    expect(periods(shown.get(1))).toEqual([month(4), month(5), month(6)]);
    expect(periods(shown.get(2))).toEqual([month(9)]);
  });

  it("counts every period under Ziffr's own headline", () => {
    const short = { ...slide("table", [2]), options: { periods: 2 } };
    expect(mayPrint(short, other, from).sort()).toEqual([4, 5, 6, 7, 8, 9].map(month));
    expect(mayPrint({ ...short, headline: "Mine" }, other, from)).toEqual([month(8), month(9)]);
  });

  it("counts a period of the chart without a value, where a Total's target is drawn", () => {
    const sum = metric(3, "Sum");
    const gap = data([sum], {}, {
      series: { m3: [4, 6].map((n) => ({ period: month(n), value: n })) },
      targets: { 3: [{ period: month(5), value: 9 }] },
    } as unknown as Partial<CanvasData>);
    const chart = { ...slide("chart", [3]), headline: "Mine" };
    expect(mayPrint(chart, sum, gap)).toEqual([month(4), month(5), month(6)]);
    expect(periods(shows(chart, gap).get(3))).toEqual([month(4), month(6)]);
  });
});
