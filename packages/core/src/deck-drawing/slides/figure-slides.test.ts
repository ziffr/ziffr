import { describe, expect, it } from "vitest";

import { STARTER_THEME } from "../../standard-themes";
import type { CanvasData, Metric } from "../../types";
import { drawChart } from "../chart";
import { drawDeck, type DeckDrawingInput } from "../draw-deck";
import { createMeasure } from "../measure";
import { createPen, flatten, type Obj } from "../objects";
import type { SlideType } from "../slide-type";
import { about } from "./about";
import { chartSlide } from "./chart-slide";
import { definitions } from "./definitions";
import { trendOf } from "./figures";
import { SLIDE_TYPES } from "./index";
import { NOT_THERE } from "./listed";
import { questions } from "./questions";
import { summary } from "./summary";
import { table } from "./table";
import { data, DECK, filled, metric, refused, slide, text , SEP } from "./test-slides";

const LONG = "Customer acquisition cost of the enterprise segment in German-speaking countries";
const revenue = metric(1, "Revenue", { unit: "€", target_min: 20 });
const plan = metric(2, "Plan", { unit: "€" });
const heads = metric(3, "Headcount");
const both = data([revenue, plan, heads], { 1: [10, 15], 2: [12, 18] });

const deckOf = (slides: DeckDrawingInput["slides"], from: CanvasData, more: Partial<DeckDrawingInput> = {}) =>
  drawDeck(
    {
      name: "Review",
      design: "band",
      emphasis: "strong",
      slides,
      data: from,
      theme: { ...STARTER_THEME, slides: { ...STARTER_THEME.slides, show_slide_number: true } },
      period: DECK.period,
      date: DECK.date,
      today: DECK.today,
      ...more,
    },
    SLIDE_TYPES,
  );
const cells = (objects: Obj[]) => flatten(objects).flatMap((o) => (o.type === "table" ? o.rows.flatMap((r) => r.cells.flatMap((c) => c.body.paras.flatMap((p) => p.runs))) : []));
/** Every word of each slide, those in tables too. */
const words = (drawn: ReturnType<typeof deckOf>) => drawn.slides.map((s) => [text(s.objects), ...cells(s.objects).map((run) => run.t)].join(" ").replaceAll("\n", " "));
const links = (drawn: ReturnType<typeof deckOf>) => drawn.slides.flatMap((s) => cells(s.objects).flatMap((run) => run.href ?? []));

describe.each([summary, chartSlide, table, definitions] as SlideType[])("a $id slide", (type) => {
  it("says nothing of any Metric where one it lists is not there, or it lists none", () => {
    expect(type.fill(slide(type.id, [1, 9]), both, DECK)).toBe(NOT_THERE);
    expect(type.fill(slide(type.id, []), both, DECK)).toBe(NOT_THERE);
  });
});

describe("a chart's axis", () => {
  it("keeps each period's name on one line, naming fewer where it is narrow", () => {
    const months = trendOf(revenue, data([revenue], { 1: [10, 15] }), { count: 12, target: false });
    expect(months.spec!.categories.every((name) => !name.includes(" "))).toBe(true);
    const measure = createMeasure({ head: "arial", body: "arial" });
    const drawn = text([drawChart(createPen(), measure, { x: 0, y: 0, w: 200, h: 200 }, months.spec!).object]);
    expect(drawn).toContain("Sep\u00a026");
  });
});

describe("a chart's target, average and change", () => {
  const spec = (m: Metric, from: CanvasData, more: Record<string, unknown> = {}) => trendOf(m, from, { count: 12, form: "columns", target: true, ...more }).spec!;
  const named = (s: ReturnType<typeof spec>) => s.series.flatMap((one) => one.endLabel ?? []);

  it("names the Metric's target with its figure, and both ends of a range", () => {
    expect(named(spec(revenue, both))).toEqual(["Target 20"]);
    const ranged = metric(1, "Revenue", { target_min: 20, target_max: 30 });
    expect(named(spec(ranged, data([ranged], { 1: [10, 15] })))).toEqual(["Target 20 – 30"]);
  });

  it("draws a quota that is the target once, under one name", () => {
    const quota = metric(2, "Quota");
    const from = data([revenue, quota], { 1: [10, 15], 2: [20, 20] });
    expect(named(spec(revenue, from, { reference: quota }))).toEqual(["Quota and target 20"]);
    expect(named(spec(revenue, data([revenue, quota], { 1: [10, 15], 2: [20, 25] }), { reference: quota }))).toEqual(["Quota 25", "Target 20"]);
  });

  it("steps one target line between the columns where it changes", () => {
    const drawn = drawChart(createPen(), createMeasure({ head: "arial", body: "arial" }), { x: 0, y: 0, w: 600, h: 300 }, {
      kind: "columns", categories: ["a", "b", "c"], alt: "x",
      series: [{ name: "Value", values: [5, 6, 7], color: "past" }, { name: "Target", values: [8, 8, 9], color: "ink", as: "level" }],
    });
    const lines = flatten([drawn.object]).flatMap((o) => (o.type === "shape" && o.alt?.startsWith("Target") ? [o] : []));
    const flat = lines.filter((o) => o.h < 2).sort((a, b) => a.x - b.x);
    const [rise] = lines.filter((o) => o.h >= 2);
    expect(flat).toHaveLength(2);
    expect(flat[0]!.x + flat[0]!.w).toBeCloseTo(flat[1]!.x, 0);
    expect(rise!.x + rise!.w / 2).toBeCloseTo(flat[1]!.x, 0);
  });

  it("gives an average only without a target, for values that go up and down around a level", () => {
    const m = metric(4, "Tickets");
    const of = (...values: number[]) => {
      const from = data([m]);
      from.series[m.slug] = values.map((value, i) => ({ period: `2026-0${i + 1}-01`, value }));
      return named(spec(m, from));
    };
    expect(of(10, 14, 8, 12, 9, 11)).toEqual(["Average 11"]);
    expect(of(1, 2, 3, 4, 5, 6)).toEqual([]);
  });

  it("says the change on the period before, and in a year where the chart shows that period", () => {
    expect(spec(revenue, both, { change: true }).bracket).toMatchObject({ words: expect.stringMatching(/^\+50\.0\s%\son Aug\s26$/) });
    const from = data([revenue]);
    from.series[revenue.slug] = [{ period: "2025-09-01", value: 10 }, { period: "2026-09-01", value: 12 }];
    const year = trendOf(revenue, from, { count: 13, target: false, change: true }).spec!.bracket;
    expect(year!.words).toMatch(/ in a year$/);
  });
});

describe("a week inside a sentence", () => {
  it("reads \"since the week of\" and, further on in a line, \"week of\"", () => {
    const leads = metric(4, "Leads", { unit: "leads", period: "week" });
    const weeks = data([leads], {});
    weeks.series[leads.slug] = [{ period: "2026-08-31", value: 1 }, { period: "2026-09-07", value: 3 }];
    expect(filled(summary, slide("summary", [4]), weeks).content.figures[0]!.since).toMatch(/ since the week of /);
    expect(JSON.stringify(deckOf([slide("table", [4])], weeks).slides[0]!.objects)).toContain("leads, week of ");
  });
});

describe("a calculated Metric listed without its inputs", () => {
  it("still says its change, from its own values", () => {
    const net = metric(5, "Net result", { formula: "m1 - m2" });
    const found = filled(summary, slide("summary", [5]), data([net], { 5: [10, 15] })).content.figures[0]!;
    expect(found.since).toMatch(/^\+50\.0\s% since /);
  });
});

describe("a summary and a table in one deck", () => {
  const two = data([revenue, heads], { 1: [10, 15], 3: [4, 5] });
  const headlines = (slides: DeckDrawingInput["slides"], from = two) => deckOf(slides, from).slides.map((s) => s.headline);
  const sum = slide("summary", [1, 3]);
  const tab = slide("table", [1, 3]);

  it("do not say the same headline, in whichever order they stand", () => {
    const alone = headlines([tab])[0];
    const [first, second] = headlines([sum, tab]);
    expect(first).toBe(alone);
    expect(second).not.toBe(first);
    expect(headlines([tab, sum])).toEqual([second, first]);
  });

  it("do not give the table the headline a chart has", () => {
    const [chart, below] = headlines([slide("chart", [1]), slide("table", [1])]);
    expect(below).not.toBe(chart);
  });

  it("give the table a plain headline where the rules have no other", () => {
    expect(headlines([slide("summary", [3]), slide("table", [3])], data([heads], { 3: [null, 5] }))[1]).toBe("The figures, Metric by Metric");
  });

  it("leave a person's own headline as it is", () => {
    const own = headlines([sum])[0]!;
    expect(headlines([sum, { ...tab, headline: own }])).toEqual([own, own]);
  });
});

describe("the summary", () => {
  it("gives each figure its change and target, and charts the first", () => {
    const out = filled(summary, slide("summary", [1, 3]), both);
    expect(out.content.figures.map((f) => [f.name, f.onTarget])).toEqual([
      ["Revenue", false],
      ["Headcount", null],
    ]);
    expect(out.content.figures[1]!.period).toBe("");
    expect(out.content.chart.spec).not.toBeNull();
    expect(out.source).toBe("Ziffr; Revenue, Headcount");
  });
  it("says that there is no value", () => {
    expect(refused(summary, slide("summary", [3]), both)).toBe("No value to show yet.");
  });
  it("writes each target whole where a design's blocks are narrow", () => {
    const four = [1, 2, 3, 4].map((i) => metric(i, `Rate ${i}`, { unit: "%", target_min: 90, target_max: null }));
    const from = data(four, { 1: [88, 91], 2: [88, 89], 3: [88, 92], 4: [88, 87] });
    from.targets = { 4: [{ period: "2026-09-01", value: 95 }] };
    const said = words(deckOf([slide("summary", [1, 2, 3, 4])], from, { design: "big-number" }))[0]!.replace(/\s+/g, " ");
    expect(said).toContain("Off target, target ≥ 90");
    expect(said).toContain("target as set for the period");
    expect(said).not.toContain("…");
  });
  it("says that it shows four", () => {
    const many = [1, 2, 3, 4, 5].map((i) => metric(i, `${LONG} ${i}`));
    const out = filled(summary, slide("summary", [1, 2, 3, 4, 5]), data(many, { 1: [-1, -2] }));
    expect(out.content.figures).toHaveLength(4);
    expect(out.note).toContain("4 figures");
  });
});

describe("a slide's large figure", () => {
  const none = { target_min: null, target_max: null };
  const aimed = metric(1, "Revenue", { target_min: 20, target_max: null });
  const plain = metric(2, "Plan", none);
  it("is the value of the one Metric a slide is about, with its unit small beside it", () => {
    const hours = metric(4, "Hours", { unit: "h" });
    const from = data([hours], { 4: [10, 12] });
    for (const out of [filled(summary, slide("summary", [4]), from), filled(table, slide("table", [4]), from), filled(chartSlide, slide("chart", [4]), from)]) {
      expect(out.big).toMatchObject({ label: "Hours, September 2026", value: "12", after: "h" });
    }
  });
  it("is the count on target of the Metrics shown that have a target", () => {
    const from = data([aimed, plain], { 1: [10, 15], 2: [12, 18] });
    expect(filled(summary, slide("summary", [1, 2]), from).big).toEqual({ label: "On target, September 2026", value: "0", after: "of 1", words: "Metrics with no target or value are not counted." });
    expect(filled(table, slide("table", [1, 2]), from).big).toMatchObject({ value: "0", after: "of 1" });
  });
  it("counts no Metric the slide does not list", () => {
    const other = metric(5, "Other", { target_min: 1, target_max: null });
    const from = data([aimed, plain, other], { 1: [10, 15], 2: [12, 18], 5: [2, 3] });
    expect(filled(table, slide("table", [1, 2]), from).big).toMatchObject({ after: "of 1" });
  });
  it("is none without targets, and none for two charts", () => {
    expect(filled(table, slide("table", [2, 3]), data([plain, metric(3, "Headcount", none)], { 2: [1, 2], 3: [1, 2] })).big).toBeUndefined();
    expect(filled(chartSlide, slide("chart", [1, 2]), both).big).toBeUndefined();
  });
});

describe("the chart slide", () => {
  it("draws two charts side by side", () => {
    expect(filled(chartSlide, slide("chart", [1, 2]), both).content.charts).toHaveLength(2);
  });
  it("draws one with a part", () => {
    expect(filled(chartSlide, slide("chart", [1, 2], { part: true }), both).content.charts).toHaveLength(1);
  });
  it("refuses what one chart cannot hold", () => {
    expect(refused(chartSlide, slide("chart", [1, 3], { part: true }), both)).toContain("another unit");
    expect(refused(chartSlide, slide("chart", [1, 2], { part: true, form: "line" }), both)).toContain("columns");
    expect(refused(chartSlide, slide("chart", [1], { reference: true }), both)).toContain("one or two Metrics");
    expect(refused(chartSlide, slide("chart", [3]), both)).toContain("No value of Headcount");
  });
});

describe("the table", () => {
  const many = Array.from({ length: 12 }, (_, i) => metric(i + 1, `${LONG} ${i + 1}`));
  const ids = many.map((m) => m.id);
  it("goes on to a second slide and drops no row", () => {
    const drawn = words(deckOf([slide("table", ids)], data(many, { 1: [4, -2] })));
    expect(drawn.length).toBeGreaterThan(1);
    expect(drawn.join(" ")).toContain("of 12");
  });
  it("says that there is no value", () => {
    expect(refused(table, slide("table", [3]), both)).toBe("No value to show yet.");
  });
});

describe("the questions slide", () => {
  const asked = (answers: { question: string; text: string; writtenOn: string | null }[], metrics = [1]) => ({ ...slide("questions", metrics), answers });
  it("dates an answer once a newer period has begun", () => {
    const out = filled(
      questions,
      asked([
        { question: "Why?", text: "Prices.", writtenOn: "2026-07-14" },
        { question: "Next?", text: "More.", writtenOn: "2026-10-02" },
        { question: "And?", text: "", writtenOn: null },
      ]),
      both,
    );
    expect(out.content.asked.map((a) => a.written !== null)).toEqual([true, false, false]);
    expect(out.content.asked[2]!.answer).toBe("");
    expect(filled(questions, asked([{ question: "Why?", text: " ", writtenOn: null }]), both).headline).toBe("One question");
  });
  it("needs no Metric, and says that no question is typed", () => {
    expect(filled(questions, asked([{ question: "Why?", text: "So.", writtenOn: null }], []), both).source).toBe("Ziffr");
    expect(refused(questions, asked([]), both)).toContain("No question");
  });
  it("shows nothing where a Metric it lists is not there", () => {
    expect(questions.fill(asked([{ question: "Why Revenue?", text: "Secret.", writtenOn: null }], [9]), both, DECK)).toBe(NOT_THERE);
  });
  it("goes on to a second slide where the answers do not fit", () => {
    const long = { question: `${LONG}?`, text: "A line of the answer.\n".repeat(11), writtenOn: null };
    expect(deckOf([asked([long, long, long])], both).slides.length).toBeGreaterThan(1);
  });
});

describe("the definitions", () => {
  it("says how each is calculated without writing out a formula", () => {
    const list: Metric[] = [
      metric(1, "Noted", { calculation_note: "Signed orders." }),
      metric(2, "Worked out", { formula: "{m9} + 1", description: "A sum." }),
      metric(3, "Added up", { total: { targets: "own", open: true }, formula: "{m9}" }),
      metric(4, "Bare", { description: "" }),
    ];
    const out = filled(definitions, slide("definitions", [1, 2, 3, 4]), data(list));
    expect(out.content.rows.map((r) => r.calculated)).toEqual(["Signed orders.", "Calculated from a formula.", "Total of other Metrics.", "No calculation described."]);
    expect(out.content.rows[3]!.description).toBe("No description.");
    expect(JSON.stringify(out)).not.toContain("m9");
  });
  it("cuts words that no slide holds, says where the rest is, and drops no row", () => {
    const list = Array.from({ length: 12 }, (_, i) => metric(i + 1, `M ${i + 1}`, { description: "Counts every signed order of the month. ".repeat(60) }));
    const drawn = deckOf([slide("definitions", list.map((m) => m.id))], data(list));
    expect(drawn.slides.length).toBeGreaterThan(1);
    expect(words(drawn).join(" ")).toContain("The rest is in Ziffr.");
    expect(words(drawn).join(" ")).toContain("of 12");
  });
});

describe("about these slides", () => {
  const fed = metric(1, "Revenue", { sources: ["api"], owner_id: "person-1" });
  const typed = metric(2, "Plan", { sources: ["web_form"] });
  const unlisted = metric(3, "Secret plan", { sources: ["web_form"] });
  const from = data([fed, typed, unlisted], { 1: [1, 2] });
  const slides = [slide("table", [1, 2]), slide("about", [])];
  const address = "https://ziffr.example.com/";

  it("names the Metrics of the other slides, their kind of source and latest period, and links to each", () => {
    const drawn = deckOf(slides, from, { address });
    const said = words(drawn)[1]!;
    expect(said).not.toContain("Secret plan");
    expect(said).not.toContain("person-1");
    expect(about.fill(slides[1]!, from, { ...DECK, listed: [1, 2] })).toMatchObject({
      content: { rows: [{ name: "Revenue", kind: "From a connected system" }, { name: "Plan", kind: "Typed in", latest: "No value yet" }] },
    });
    expect(links(drawn)).toEqual(["https://ziffr.example.com/metrics/m1", "https://ziffr.example.com/metrics/m2"]);
  });
  it("has no link through a View Link, or for an address that is not a web address", () => {
    expect(links(deckOf(slides, from))).toEqual([]);
    expect(links(deckOf(slides, from, { address: "javascript:alert(1)" }))).toEqual([]);
    expect(links(deckOf(slides, from, { address: "https://who:secret@ziffr.example.com" }))).toEqual([]);
  });
});

describe("a kicker design's worded headline", () => {
  const made = (listed: number[]) => words(deckOf([{ ...slide("table", listed), options: { cards: 1 }, says: "Sales of {value:0}" }], both, { design: "kicker" }))[0]!;

  it("writes the figure of a listed Metric", () => expect(made([1, 2])).toContain("Sales of 15"));

  it("says nothing of any Metric where one the slide lists is not there", () => {
    expect(made([1, 9])).toContain("This slide cannot be shown");
    expect(made([1, 9])).not.toMatch(/Sales of|15|Revenue/);
  });
});

describe("a table slide's column of what is behind the numbers", () => {
  const notes = { 1: { [SEP]: [{ id: 0, words: "A trade fair brought the visitors.", author: "", correctedBy: null, at: "", addedLater: false, writtenWhenItShowed: null }] } };
  const from = data([metric(1, "Visits")], { 1: [10, 14] }, { notes });
  const drawn = (options: Record<string, unknown>) => JSON.stringify(deckOf([slide("table", [1], options)], from).slides[0]!.objects);

  it("draws the newest period's note under its heading, and nothing of it with the column off", () => {
    expect(drawn({ notes: true })).toContain("What is behind it");
    expect(drawn({ notes: true })).toContain("trade fair");
    expect(drawn({})).not.toContain("trade fair");
    expect(drawn({})).not.toContain("What is behind it");
  });
});
