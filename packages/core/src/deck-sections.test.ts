// How the Sections of a Dashboard become slides (GLOSSARY: Section, Slide Type): their order, the appendix, how cards share slides, what a viewer who sees fewer Metrics gets, and that a
// deck that would be too long is refused before anything is made.
import type { SectionSlideCard } from "@ziffr/pack";
import { describe, expect, it } from "vitest";
import { describedFromDashboard } from "./deck-edits";
import { sectionPages } from "./deck-drawing/section-pages";
import { assertDeckFits, DeckTooLong, sectionFor, sectionsForDeck, sectionsLeftOut, sectionSlide, slidesFor } from "./deck-sections";

type W = Parameters<typeof describedFromDashboard>[0][number];
let id = 0;
const bar = (y: number, title: string, settings = {}) => ({ id: ++id, template: "section", title, settings, x: 0, y, w: 12, h: 1, metrics: [] }) as unknown as W;
const widget = (template: string, metrics: number[], x: number, y: number, w = 3, h = 4) => ({ id: ++id, template, title: null, settings: {}, x, y, w, h, metrics }) as unknown as W;
const number = (metric: number, x: number, y = 0): SectionSlideCard => ({ form: "number", metrics: [metric], x, y, w: 3, h: 4 });
const chart = (metric: number, x: number, y: number, w = 6): SectionSlideCard => ({ form: "chart", metrics: [metric], x, y, w, h: 6 });
const shown = (cards: SectionSlideCard[]) => sectionPages(cards).map((rows) => rows.map((r) => r.cells.map((c) => c.metrics)));

describe("a deck of a Dashboard with Sections", () => {
  const first = bar(0, "Will we make the quarter?"), folded = bar(10, "How it moved", { sectionFolded: true }), last = bar(20, "Who pays");
  const widgets = [first, widget("big-number", [1], 0, 1), folded, widget("line", [2], 0, 11), last, widget("bar", [3], 0, 21)];
  const types = (list: W[], leaveOut: number[] = []) => describedFromDashboard(list, new Set(), leaveOut).slides.map((s) => (s.type === "section" ? (s.options as { name: string }).name : s.type));

  it("lists the Sections first, gives each a slide and puts folded ones at the end", () => {
    const made = types(widgets);
    expect(made.slice(0, 4)).toEqual(["cover", "section-summary", "Will we make the quarter?", "Who pays"]);
    expect(made.indexOf("How it moved")).toBeGreaterThan(made.indexOf("Who pays"));
    expect(made.at(-1)).toBe("about");
  });

  it("has no Summary for one Section, and leaves out what the person leaves out", () => {
    expect(types(widgets, [folded.id, last.id].map(Number))).not.toContain("section-summary");
    expect(types(widgets, [Number(last.id)])).not.toContain("Who pays");
    expect(types([first, widget("big-number", [1], 0, 1)])).not.toContain("section-summary");
  });

  it("draws a Number card as a number, not as a chart", () => {
    const cards = sectionsForDeck([bar(0, "This month"), widget("number", [1], 0, 1)]).sections[0]!.options.cards;
    expect(cards.map((c) => c.form)).toEqual(["number"]);
  });

  it("gives an empty Section no slide, and a Dashboard without Sections none of this", () => {
    expect(sectionsForDeck([bar(0, "Notes only"), widget("note", [], 0, 1)]).sections).toEqual([]);
    expect(types([widget("line", [2], 0, 0)]).filter((t) => t.startsWith("section"))).toEqual([]);
  });

  it("refuses a deck that would be too long and names its Sections with their slides", () => {
    const { sections } = sectionsForDeck(widgets);
    expect(() => assertDeckFits(40, sections)).not.toThrow();
    let refused: unknown;
    try { assertDeckFits(41, sections); } catch (e) { refused = e; }
    expect(refused).toBeInstanceOf(DeckTooLong);
    expect((refused as DeckTooLong).sections[0]).toEqual({ id: Number(first.id), name: "Will we make the quarter?", slides: 1 });
    expect(sectionsLeftOut([1, "2", -3, 1.5, null])).toEqual([1]);
    expect(sectionsLeftOut("1")).toEqual([]);
  });
});

describe("the slides of one Section", () => {
  it("keeps figures above two charts on one slide", () => {
    expect(shown([number(1, 0), number(2, 3), number(3, 6), number(4, 9), chart(5, 0, 4), chart(6, 6, 4)])).toEqual([[[[1], [2], [3], [4]], [[5], [6]]]]);
  });

  it("breaks only between rows, wraps a crowded row and never loses a card", () => {
    const pages = shown([chart(1, 0, 0), chart(2, 6, 0), chart(3, 0, 6), chart(4, 6, 6), chart(5, 0, 12), chart(6, 6, 12)]);
    expect(pages.length).toBeGreaterThan(1);
    for (const row of pages.flat()) expect(row).toHaveLength(2);
    const crowd = Array.from({ length: 9 }, (_, i) => ({ ...number(i + 1, i), w: 1 }));
    const rows = shown(crowd).flat();
    expect(Math.max(...rows.map((r) => r.length))).toBeLessThanOrEqual(4);
    expect(rows.flat(2).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("gives a long table slides of its own", () => {
    const table: SectionSlideCard = { form: "table", metrics: Array.from({ length: 12 }, (_, i) => i + 10), x: 0, y: 4, w: 12, h: 6 };
    const pages = shown([number(1, 0), table, number(2, 0, 10)]);
    expect(pages).toHaveLength(4);
    expect(pages.slice(1, 3).flat(3)).toEqual(table.metrics);
  });
});

describe("a Section slide for somebody who sees less", () => {
  const slide = { ...sectionSlide("sl_1", { name: "Money", line: { show: "metrics", metrics: [1, 2] }, cards: [number(1, 0), number(2, 3)] }), headline: "Worded by hand" };
  type Any = { type: string; metrics: number[]; options: unknown };

  it("holds only the cards and picks they see, without the headline worded about the whole", () => {
    const cut = sectionFor(slide, (m) => m === 1)!;
    expect(cut).toMatchObject({ metrics: [1], headline: null, options: { line: { metrics: [1] } } });
    expect(JSON.stringify(cut)).not.toContain('"metrics":[2]');
    expect(sectionFor(slide, () => false)).toBeNull();
    expect(sectionFor(slide, () => true)).toBe(slide);
  });

  it("keeps none of the words typed about the whole Section, nor its answers", () => {
    const typed = { ...sectionSlide("sl_1", { name: "Money", line: { show: "words", words: "Payroll is a worry" }, cards: [number(1, 0), number(2, 3)] }), kicker: "Payroll", says: "Payroll eats the margin", answers: [{ question: "Why?", text: "Payroll grew", writtenOn: null }] };
    const cut = sectionFor(typed, (m) => m === 1)!;
    expect(cut.options).toMatchObject({ line: { show: "problems" } });
    expect(JSON.stringify(cut)).not.toMatch(/Payroll|words/);
    expect(JSON.stringify(sectionFor({ ...slide, options: { ...slide.options, line: { show: "metrics", metrics: [1], words: "Payroll" } } } as typeof slide, (m) => m === 1))).not.toContain("Payroll");
  });

  it("takes the Summary along once fewer than two Sections are left", () => {
    const all: Any[] = [{ type: "section-summary", metrics: [], options: {} }, slide, sectionSlide("sl_2", { name: "Pay", cards: [number(3, 0)] })];
    expect(slidesFor(all, () => true)).toHaveLength(3);
    expect(slidesFor(all, (m) => m < 3).map((s) => s.type)).toEqual(["section"]);
  });
});
