// The Deck Template format that lists Slide Types, ziffr.deck-template/4 (GLOSSARY: Deck Template, Slot, Slide Type,
// Pack; spec 0069): its limits and the words it refuses, the Ziffr version a Starter Kit holding one must state, that a Pack
// keeps such templates, and leaves them aside while decks Ziffr makes are switched off, and that slides the Metrics
// cannot carry are not made.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkDescribedDeckTemplateFile, DESCRIBED_DECK_TEMPLATE_LIMITS } from "@ziffr/pack/described-deck-template";
import { checkPackValue as checkAll } from "@ziffr/pack/pack";
import { describeFromTemplate } from "./deck-template-slides";
import { checkPack } from "./pack";
import kit from "../../../packs/sales-forecast.pack.json";
import { withoutKitGoals } from "./test/without-goals";

// Without the kit's Goal: a Rating asks for a later Ziffr than the decks these cases are about.
const salesForecast = withoutKitGoals(kit);

const made = vi.hoisted(() => ({ on: true }));
vi.mock("./made-decks-on", () => ({ get MADE_DECKS_ON() { return made.on; } }));
beforeEach(() => { made.on = true; });

const base = { format: "ziffr.deck-template/4", name: "Weekly", slots: [{ label: "Revenue" }, { label: "Quota" }], slides: [{ type: "cover" }, { type: "summary", slots: [0, 1] }] };
const check = (over: Record<string, unknown>) => checkDescribedDeckTemplateFile(JSON.stringify({ ...base, ...over }));
const withSlide = (slide: Record<string, unknown>) => check({ slides: [slide] });

describe("ziffr.deck-template/4", () => {
  it("takes a template of Slide Types and Slots", () => {
    expect(check({}).ok).toBe(true);
    expect(withSlide({ type: "questions", slots: [0], questions: ["What moved?"] }).ok).toBe(true);
  });

  it.each([
    ["no slide", { slides: [] }],
    ["too many slides", { slides: Array.from({ length: DESCRIBED_DECK_TEMPLATE_LIMITS.slides + 1 }, () => ({ type: "cover" })) }],
    ["an unknown field", { script: "x" }],
  ])("refuses %s", (_what, over) => expect(check(over).ok).toBe(false));

  it.each([
    ["an unknown Slide Type", { type: "iframe" }],
    ["the slide Ziffr writes itself", { type: "about", slots: [0] }],
    ["an unknown option", { type: "chart", slots: [0], options: { colour: "red" } }],
    ["a position", { type: "chart", slots: [0], x: 1 }],
    ["a Slot that is not there", { type: "chart", slots: [2] }],
    ["a Slot named twice", { type: "summary", slots: [0, 0] }],
    ["no Slot where one is needed", { type: "bridge" }],
    ["two Slots for a bridge", { type: "bridge", slots: [0, 1] }],
    ["a gap table of one Slot without a Total", { type: "gap-table", slots: [0] }],
    ["a chart part without its Slot", { type: "chart", slots: [0], options: { part: true } }],
    ["two questions on a table", { type: "table", slots: [0], questions: ["Why?", "And now?"] }],
    ["a questions slide without a question", { type: "questions", slots: [0] }],
    ["a headline that is too long", { type: "table", slots: [0], headline: "a".repeat(DESCRIBED_DECK_TEMPLATE_LIMITS.headline + 1) }],
    ["markup", { type: "table", slots: [0], headline: "<img src=x onerror=alert(1)>" }],
    ["a web address", { type: "questions", slots: [0], questions: ["Read https://example.test first"] }],
    ["two lines", { type: "table", slots: [0], headline: "one\ntwo" }],
    ["words that turn their direction", { type: "table", slots: [0], headline: "abc‮def" }],
  ])("refuses %s", (_what, slide) => expect(withSlide(slide).ok).toBe(false));

  it("names no Theme outside a Pack", () => expect(check({ theme: "navy" }).ok).toBe(false));

  it("needs a Pack that says it needs Ziffr 0.23", () => {
    // Without the audience (its "any", spec 0140), the tags and the Version Note, each of which asks for a later Ziffr of its own.
    const pack23 = Object.fromEntries(Object.entries(salesForecast).filter(([field]) => field !== "audience" && field !== "tags" && field !== "whatsNew"));
    const older = checkAll({ ...pack23, ziffr: ">=0.21" }, new Map(), "0.55.0");
    expect(older.ok ? [] : older.problems.map((p) => p.path)).toEqual(["ziffr"]);
    expect(checkAll(salesForecast, new Map(), "0.56.0").ok).toBe(true);
  });

  const formats = () => {
    const res = checkPack(JSON.stringify(salesForecast), "0.56.0");
    return res.ok ? res.pack.contents.decks?.map((d) => d.template.format) : res.problems;
  };

  it("comes with its Pack, and is left aside while decks Ziffr makes are switched off", () => {
    expect(formats()).toEqual(["ziffr.deck-template/3", "ziffr.deck-template/4"]);
    made.on = false;
    expect(formats()).toEqual(["ziffr.deck-template/3"]);
  });
});

describe("making a deck description from a template", () => {
  const metric = (id: number, over: Record<string, unknown> = {}) => ({ id, slug: `m${id}`, name: `Metric ${id}`, formula: null, total: undefined, unit: "", period: "month" as const, ...over });
  const metrics = [metric(1, { formula: "{m2} - {m3}" }), metric(2), metric(3), metric(4, { unit: "EUR" })];
  const template = {
    format: "ziffr.deck-template/4" as const, name: "T", slots: [{ label: "A" }, { label: "B" }],
    slides: [{ type: "bridge" as const, slots: [0] }, { type: "gap-table" as const, slots: [0], options: { total: true } }, { type: "chart" as const, slots: [0, 1], options: { reference: true } }],
  };

  it("adds the inputs a slide reads and says why a slide is not made", () => {
    const made = describeFromTemplate(template, [[1], [4]], metrics, () => true);
    expect(made.document.slides.map((s) => [s.type, s.metrics])).toEqual([["bridge", [1, 2, 3]], ["about", []]]);
    expect(made.notes.map((n) => [n.slide, n.made])).toEqual([[2, false], [3, false]]);
  });

  it("does not count the inputs of a Metric to a maker who does not see them", () => {
    const parts = Array.from({ length: 60 }, (_, i) => ({ ...metrics[0]!, id: 100 + i, slug: `p${i}`, name: `Part ${i}`, formula: null, total: undefined }));
    const big = { ...metrics[0]!, id: 99, slug: "big", name: "Big", formula: parts.map((p) => `{${p.slug}}`).join(" + "), total: undefined };
    const slides = [{ type: "bridge" as const, slots: [0] }, { type: "table" as const, slots: [0] }];
    const why = (sees: (id: number) => boolean) => describeFromTemplate({ ...template, slides }, [[99], [99]], [...parts, big], sees).notes[0]!.why;
    expect(why(() => true)).toContain("made of 60 Metrics");
    expect(why((id) => id !== 100)).toBe("It reads a Metric you cannot see.");
  });

  it("leaves out a slide that would read a Metric the maker does not see, naming nothing", () => {
    expect(() => describeFromTemplate({ ...template, slides: [template.slides[0]!] }, [[1], [4]], metrics, (id) => id !== 3)).toThrow(/No slide/);
    const made = describeFromTemplate(template, [[1], [2]], metrics, (id) => id !== 3);
    expect(made.document.slides.flatMap((s) => s.metrics)).not.toContain(3);
    expect(made.notes[0]!.why).toBe("It reads a Metric you cannot see.");
  });
});
