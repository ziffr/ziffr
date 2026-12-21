// What may be stored of a made deck's description, after a form's change or a Metric's deletion (GLOSSARY: Deck
// Description; spec 0069).
import { checkDeckDescription } from "@ziffr/pack/deck-description";
import { describe, expect, it, vi } from "vitest";
import { changedDescription, describedFrom, descriptionAfterDeletion, descriptionAround, descriptionWithSlide, widgetSlide } from "./deck-edits";
import { deckWithout } from "./metric-delete-rules";

vi.mock("./made-decks-on", () => ({ MADE_DECKS_ON: true }));

/** A deck about Metrics 11 and 22, and what is left of it without the slides that list Metric 22. */
const made = describedFrom([11, 22]);
const left = { ...made, slides: made.slides.filter((s) => !s.metrics.includes(22)) };

describe("a form's change of a made deck", () => {
  const by = { sees: () => true, words: (text: string) => text, today: "2026-11-30" };

  it("sets the design and the emphasis, and keeps what it does not name", () => {
    expect(changedDescription(made, { emphasis: "quiet" }, by)).toEqual({ ...made, emphasis: "quiet" });
    expect(changedDescription(made, { design: "column-right" }, by)).toEqual({ ...made, design: "column-right" });
  });

  it("refuses an emphasis Ziffr does not know", () => {
    expect(() => changedDescription(made, { emphasis: "loud" }, by)).toThrow();
  });
});

describe("a form's change of a slide's chart", () => {
  const by = { sees: () => true, words: (text: string) => text, today: "2026-11-30" };
  const index = made.slides.findIndex((s) => s.type === "chart" || s.type === "summary");
  const { id } = made.slides[index]!;
  const options = (description: typeof made, change: object) => changedDescription(description, { slides: [{ id, ...change }] }, by).slides[index]!.options;

  it("keeps a chosen form, number of periods and hidden target, and drops them again", () => {
    const chosen = changedDescription(made, { slides: [{ id, form: "line", periods: 12, target: false }] }, by);
    expect(chosen.slides[index]!.options).toMatchObject({ form: "line", periods: 12, target: false });
    const back = options(chosen, { form: null, periods: null, target: true });
    for (const key of ["form", "periods", "target"]) expect(back).not.toHaveProperty(key);
  });

  it("refuses a form or a number of periods outside the format, and a slide without a chart", () => {
    expect(() => options(made, { form: "pie" })).toThrow();
    expect(() => options(made, { periods: 500 })).toThrow();
    expect(() => options(made, { target: "no" })).toThrow();
    const other = made.slides.find((s) => s.type !== "chart" && s.type !== "summary")!;
    expect(() => changedDescription(made, { slides: [{ id: other.id, form: "line" }] }, by)).toThrow();
  });
});

describe("a form's change between a chart and a table", () => {
  const by = { sees: () => true, words: (text: string) => text, today: "2026-11-30" };
  const chart = { id: "sl_c", type: "chart" as const, metrics: [11], options: { periods: 12, target: false }, headline: null, hidden: false, answers: [] };
  const deck = { ...made, slides: [chart] };
  const change = (from: typeof made, form: string) => changedDescription(from, { slides: [{ id: "sl_c", form }] }, by);

  it("keeps the Metrics and the periods, and drops what a table has not", () => {
    const table = change(deck, "table");
    expect(table.slides[0]).toMatchObject({ type: "table", metrics: [11], options: { periods: 12 } });
    expect(table.slides[0]!.options).not.toHaveProperty("target");
    expect(change(table, "line").slides[0]).toMatchObject({ type: "chart", metrics: [11], options: { periods: 12, form: "line" } });
  });

  it("refuses a table of a chart that draws more than charts", () => {
    expect(() => change({ ...deck, slides: [{ ...chart, metrics: [11, 22], options: { part: true } }] }, "table")).toThrow();
  });
});

describe("a made deck's description after a Metric's deletion", () => {
  it("is kept as it is when it passes the checks", () => {
    expect(descriptionAfterDeletion(left)).toEqual(left);
  });

  it("is what dropping the slides leaves", () => {
    expect(deckWithout(made, new Set([22]), true).document).toEqual(left);
  });

  it("keeps only a cover and the last slide, with no Metric and no words, when it would fail them", () => {
    // A headline no write takes, on a slide that stays.
    const failing = { ...left, slides: left.slides.map((s) => (s.type === "chart" ? { ...s, headline: "x".repeat(200) } : s)) };
    expect(checkDeckDescription(failing).ok).toBe(false);
    const kept = descriptionAfterDeletion(failing);
    expect(checkDeckDescription(kept).ok).toBe(true);
    expect(kept.slides.map((s) => [s.type, s.metrics, s.headline, s.answers])).toEqual([
      ["cover", [], null, []],
      ["about", [], null, []],
    ]);
  });
});

describe("the slide a Widget becomes", () => {
  const of = (template: string, ids: number[], title: string | null = null) => widgetSlide({ template, title }, ids, "sl_new");

  it("is a chart of 1 or 2 Metrics, else a table, with the Widget's title as headline where one holds it", () => {
    expect(of("number", [11], " Revenue ")).toMatchObject({ type: "chart", metrics: [11], options: {}, headline: "Revenue" });
    expect(of("line", [11, 22])).toMatchObject({ type: "chart", options: { form: "line" }, headline: null });
    expect(of("table", [11])).toMatchObject({ type: "table" });
    expect(of("matrix", [11, 22, 33])).toMatchObject({ type: "table", metrics: [11, 22, 33] });
    for (const title of ["x".repeat(141), "two\nlines"]) expect(of("line", [11], title).headline).toBeNull();
  });

  it("is none without a Metric or with more than a slide lists", () => {
    expect(() => of("note", [])).toThrow(/no Metric/);
    expect(() => of("table", Array.from({ length: 13 }, (_, i) => i + 1))).toThrow(/12 Metrics at most/);
  });

  it("goes before the about slide, or at the end where there is none, and stands in a new deck of its own", () => {
    const slide = of("line", [33]);
    expect(descriptionWithSlide(made, slide).slides.slice(-2).map((s) => s.type)).toEqual(["chart", "about"]);
    expect(descriptionWithSlide({ ...made, slides: made.slides.slice(0, -1) }, slide).slides.at(-1)).toEqual(slide);
    expect(descriptionAround(slide).slides.map((s) => s.type)).toEqual(["cover", "chart", "about"]);
  });
});
