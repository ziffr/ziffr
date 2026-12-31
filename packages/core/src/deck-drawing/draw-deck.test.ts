import { describe, expect, it } from "vitest";

import { STARTER_THEME } from "../standard-themes";
import type { CanvasData } from "../types";
import { drawDeck, type DeckDrawingInput } from "./draw-deck";
import { boundsOf, createPen, flatten, keep, type Obj, type TextObj } from "./objects";
import type { SlideSource, SlideType } from "./slide-type";
import { SLIDE_TYPES } from "./slides";

/** A slide type that says its own id and draws one line. */
const saying = (id: string, section: string, more: Partial<SlideType> = {}): SlideType => ({
  id,
  section,
  fill: () => ({ headline: `The ${id} slide says what it found`, source: "Ziffr; Revenue", content: id }),
  draw: (content, { x, y, pen }) => [pen.text({ x, y, w: 300, h: 20 }, [content as string])],
  ...more,
});

const types: Record<string, SlideType> = {
  ...SLIDE_TYPES,
  ...Object.fromEntries(
    [
      saying("summary", "Summary"),
      saying("chart", "Performance"),
      saying("table", "Performance"),
      saying("bridge", "Drivers", { wide: true }),
      saying("questions", "Questions"),
      saying("definitions", "Definitions", { agenda: false }),
      saying("roadmap", "Plan"),
      saying("empty", "Drivers", { fill: () => ({ headline: "This cannot be shown", source: "Ziffr", cannot: "The values are gone." }) }),
    ].map((t) => [t.id, t]),
  ),
};

const slide = (type: string, more: Partial<SlideSource> = {}): SlideSource => ({ id: `sl_${type}`, type, metrics: [], options: {}, headline: null, ...more });

const input = (more: Partial<DeckDrawingInput> = {}): DeckDrawingInput => ({
  name: "Quarterly review",
  design: "band",
  emphasis: "strong",
  slides: [slide("cover"), slide("summary"), slide("chart"), slide("table"), slide("bridge"), slide("definitions")],
  data: { metrics: [], series: {} } as unknown as CanvasData,
  theme: STARTER_THEME,
  period: "Third quarter 2026",
  date: "9 October 2026",
  today: "2026-10-09",
  ...more,
});

const words = (objects: Obj[]) => flatten(objects).flatMap((o) => (o.type === "text" ? [o.body.paras.map((p) => p.runs.map((r) => r.t).join("")).join("\n")] : []));
const role = (objects: Obj[], name: string) => flatten(objects).find((o): o is TextObj => o.type === "text" && o.role === name);
const said = (o: TextObj | undefined) => o && words([o])[0]!.replaceAll("\n", " ").replaceAll(" ", " ");

describe("drawing a deck", () => {
  it("draws a Snapshot slide from the numbers it kept, under its own line", () => {
    const kept = { type: "table", metrics: [1], options: {}, data: { metrics: [], series: {} } as unknown as CanvasData, title: "Sales as it was", line: "Numbers as of 1 October · Sales, September 2026", period: "September 2026" };
    const drawn = drawDeck(input({ slides: [slide("snapshot")], kept: { sl_snapshot: kept } }), types);
    const all = words(drawn.slides[0]!.objects).join(" ").replaceAll("\n", " ").replaceAll("\u00a0", " ");
    expect(all).toContain("Sales as it was");
    expect(all).toContain("Numbers as of 1 October");
    const gone = drawDeck(input({ slides: [slide("snapshot")] }), types);
    expect(words(gone.slides[0]!.objects).join(" ").replaceAll("\n", " ")).toContain("deleted");
  });

  it("says which numbers of a slide are provisional, in words and with the day", () => {
    const data = { metrics: [{ id: 1, name: "Revenue", unit: null, unit_position: "after", decimals: 0 }], series: {}, provisional: { 1: { period: "2026-10-01", asOf: "2026-10-14", value: 1240 } } } as unknown as CanvasData;
    const drawn = drawDeck(input({ slides: [slide("chart", { metrics: [1] }), slide("table"), slide("definitions", { metrics: [1] })], data }), types);
    expect(said(role(drawn.slides[0]!.objects, "provisional"))).toBe("Revenue 1,240 (provisional, 14 Oct)");
    expect(role(drawn.slides[1]!.objects, "provisional")).toBeUndefined();
    expect(role(drawn.slides[2]!.objects, "provisional")).toBeUndefined();
  });

  it("draws every slide in order, and leaves out the hidden ones", () => {
    const drawn = drawDeck(input({ slides: [slide("cover"), slide("summary", { hidden: true }), slide("chart")] }), types);
    expect(drawn.slides.map((s) => s.type)).toEqual(["cover", "chart"]);
  });

  it("numbers the content slides, not the cover, counted from what is drawn", () => {
    const drawn = drawDeck(input({ slides: [slide("cover"), slide("summary", { hidden: true }), slide("chart"), slide("table")] }), types);
    expect(drawn.slides.map((s) => said(role(s.objects, "page")))).toEqual([undefined, "1", "2"]);
  });

  it("shows no page number where the Theme shows none", () => {
    const drawn = drawDeck(input({ theme: { ...STARTER_THEME, slides: { ...STARTER_THEME.slides, show_slide_number: false } } }), types);
    expect(drawn.slides.some((s) => role(s.objects, "page"))).toBe(false);
  });

  it("makes the cover's agenda from the first headline of each section, four at most, without the definitions", () => {
    const slides = [slide("cover"), slide("definitions"), slide("summary"), slide("chart"), slide("table"), slide("bridge"), slide("questions"), slide("roadmap")];
    const cover = words(drawDeck(input({ slides }), types).slides[0]!.objects).join(" | ").replaceAll("\n", " ");
    for (const type of ["summary", "chart", "bridge", "questions"]) expect(cover).toContain(`The ${type} slide`);
    for (const type of ["table", "definitions", "roadmap"]) expect(cover).not.toContain(`The ${type} slide`);
  });

  it("puts the person's own headline in place of Ziffr's, on the slide and the agenda", () => {
    const drawn = drawDeck(input({ slides: [slide("cover"), slide("chart", { headline: "We are late on the commit and say so" })] }), types);
    expect(said(role(drawn.slides[1]!.objects, "title"))).toBe("We are late on the commit and say so");
    expect(words(drawn.slides[0]!.objects).join(" ").replaceAll("\n", " ")).toContain("We are late on the commit");
    expect(drawn.slides[1]!.headline).toBe("We are late on the commit and say so");
  });

  it("names the deck on the cover, or the cover's own headline", () => {
    expect(drawDeck(input(), types).slides[0]!.headline).toBe("Quarterly review");
    expect(drawDeck(input({ slides: [slide("cover", { headline: "The year ahead" })] }), types).slides[0]!.headline).toBe("The year ahead");
  });

  it("shows the sections in the tracker, the current one set apart", () => {
    const tracker = role(drawDeck(input(), types).slides[2]!.objects, "tracker")!;
    const runs = tracker.body.paras[0]!.runs.filter((r) => r.t.trim());
    expect(runs.map((r) => r.t)).toEqual(["Summary", "Performance", "Drivers", "Definitions"]);
    expect(runs.filter((r) => r.bold).map((r) => r.t)).toEqual(["Performance"]);
  });

  it("keeps a slide whose data cannot carry it, with the sentence that says why", () => {
    const drawn = drawDeck(input({ slides: [slide("empty")] }), types);
    expect(words(drawn.slides[0]!.objects)).toContain("The values are gone.");
  });

  it("keeps a slide of a kind it does not know, and says so", () => {
    for (const type of ["assessment", "constructor"]) {
      const drawn = drawDeck(input({ slides: [slide(type)] }), types);
      expect(words(drawn.slides[0]!.objects)).toContain("Ziffr cannot draw this kind of slide.");
    }
  });

  it("gives content the whole width in the band design unless a so-what stands beside it", () => {
    const withAside = saying("summary", "Summary", { fill: () => ({ headline: "With a figure", source: "Ziffr", content: "x", aside: { figure: { value: "12", words: "Twelve" } } }) });
    const drawn = drawDeck(input({ slides: [slide("summary"), slide("chart")] }), { ...types, summary: withAside });
    expect(drawn.slides.map((s) => s.form)).toEqual(["full", "wide"]);
    expect(drawDeck(input({ design: "column", slides: [slide("chart"), slide("bridge")] }), types).slides.map((s) => s.form)).toEqual(["full", "wide"]);
  });

  it("mirrors the column design: the panel at the right, the content at the left", () => {
    const [left, right] = (["column", "column-right"] as const).map((design) => drawDeck(input({ design, footer: "Deck words" }), types));
    for (const [i, s] of right!.slides.entries()) {
      const panel = s.layout.objects[0] as { x: number; w: number };
      expect(panel.x + panel.w).toBe(1280);
      expect(s.form).toBe(left!.slides[i]!.form);
      expect(words(s.objects)).toEqual(words(left!.slides[i]!.objects));
    }
    // The cover's footer words stand beside the panel in both.
    expect([left!, right!].map((d) => role(d.slides[0]!.objects, "footer")!.x)).toEqual([408, 64]);
  });

  it("draws a logo only from a picture carried as data, never an address to fetch", () => {
    const logo = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>').toString("base64");
    const pictures = (src: string) => flatten(drawDeck(input({ theme: { ...STARTER_THEME, slides: { ...STARTER_THEME.slides, logo: src } } }), types).slides[1]!.layout.objects).filter((o) => o.type === "picture");
    expect(pictures(logo)).toHaveLength(1);
    expect(pictures("https://example.com/logo.png")).toEqual([]);
  });

  it("takes the deck's footer words before the Theme's", () => {
    const theme = { ...STARTER_THEME, slides: { ...STARTER_THEME.slides, footer: "Theme words" } };
    expect(said(role(drawDeck(input({ theme }), types).slides[1]!.objects, "footer"))).toBe("Theme words");
    expect(said(role(drawDeck(input({ theme, footer: "Deck words" }), types).slides[1]!.objects, "footer"))).toBe("Deck words");
  });

  it("draws the same deck the same way every time, with names unique on a slide", () => {
    const first = drawDeck(input({ design: "column" }), types);
    expect(drawDeck(input({ design: "column" }), types)).toEqual(first);
    for (const s of first.slides) {
      const ids = flatten([...s.layout.objects, ...s.objects]).map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("is drawn in the fonts any computer has when asked", () => {
    const theme = { ...STARTER_THEME, tokens: { ...STARTER_THEME.tokens, fontHeading: "playfair" as const, fontBody: "inter" as const } };
    expect(drawDeck(input({ theme }), types).look.fonts).toEqual({ head: "playfair", body: "inter" });
    expect(drawDeck(input({ theme, fonts: "office" }), types).look.fonts).toEqual({ head: "georgia", body: "arial" });
  });

  it("makes the takeaway bar tall under a so-what and slim without one, with a strip naming each section", () => {
    const told = saying("told", "Summary", {
      fill: () => ({ headline: "It rose", source: "Ziffr", aside: { points: [{ lead: "Why", words: "Large accounts" }] }, content: "told" }),
    });
    const slides = drawDeck(input({ design: "takeaway-bar", slides: [slide("told"), slide("chart")] }), { ...types, told }).slides;
    expect(slides.map((s) => [s.form, s.layout.objects.some((o) => o.type === "shape" && o.shape === "homePlate")])).toEqual([
      ["full", true],
      ["wide", false],
    ]);
    expect(words(slides[0]!.objects)).toEqual(expect.arrayContaining(["So what", "Why\nLarge accounts"]));
    expect(flatten(slides[1]!.objects).flatMap((o) => (o.type === "text" && o.role === "tracker" ? [said(o)] : []))).toEqual(["Summary", "Performance"]);
  });

  it("sets an editorial headline large and not bold, and names only the slide's own section", () => {
    const slides = drawDeck(input({ design: "editorial", slides: [slide("summary"), slide("chart")] }), types).slides;
    expect(slides.map((s) => said(role(s.objects, "tracker")))).toEqual(["1. Summary", "2. Performance"]);
    for (const s of slides) {
      expect(role(s.objects, "title")!.body).toMatchObject({ size: 40, face: "head", bold: false });
      expect(s.objects.some((o) => o.role === "badge")).toBe(false);
    }
  });
});

describe("the open design", () => {
  it("has no panel but a rule, keeps the so-what in columns under the content and draws round badges", () => {
    const told = saying("told", "Summary", {
      fill: () => ({ headline: "It rose", source: "Ziffr", aside: { points: [{ lead: "Why", words: "Large accounts" }] }, content: "told" }),
    });
    const slides = drawDeck(input({ design: "open", slides: [slide("cover"), slide("told")] }), { ...types, told }).slides;
    // The only thing in the panel's colour is the thin rule above the foot.
    for (const s of slides) expect(s.layout.objects.find((o) => o.id === "Design panel")).toMatchObject({ y: 657, h: 3 });
    const badges = slides[0]!.objects.filter((o) => o.role === "badge");
    expect(badges.length).toBeGreaterThan(0);
    expect(badges.every((o) => o.type === "shape" && o.shape === "ellipse")).toBe(true);
    const content = slides[1]!;
    expect(content.objects.some((o) => o.role === "badge")).toBe(false);
    expect(content.regions).toEqual([expect.objectContaining({ y: 140, h: 396 }), expect.objectContaining({ y: 546, h: 104 })]);
    expect(words(content.objects)).toEqual(expect.arrayContaining(["So what", "Why\nLarge accounts"]));
  });
});

describe("the big number design", () => {
  const counted = saying("counted", "Performance", {
    wide: true,
    fill: () => ({ headline: "Four are on target", source: "Ziffr", big: { label: "On target, Q3 2026", value: "4", after: "of 7" }, content: "counted" }),
  });
  const told = saying("told", "Summary", {
    fill: () => ({ headline: "It rose", source: "Ziffr", aside: { points: [{ lead: "Why", words: "Large accounts" }], figure: { value: "+6 %", words: "on the quarter" } }, content: "told" }),
  });
  const drawn = (slides: SlideSource[], more: Partial<DeckDrawingInput> = {}) =>
    drawDeck(input({ design: "big-number", slides, ...more }), { ...types, counted, told }).slides;
  const large = (objects: Obj[]) => flatten(objects).filter((o): o is TextObj => o.type === "text" && o.body.size >= 56);

  it("writes a slide's figure large at the left and gives the content the rest", () => {
    const [slide_] = drawn([slide("counted")]);
    expect(slide_!.form).toBe("full");
    expect(large(slide_!.objects).map(said)).toEqual(["4 of 7"]);
    expect(large(slide_!.objects)[0]).toMatchObject({ x: 64, w: 384, body: { size: 144, face: "head" } });
    expect(slide_!.regions[0]).toMatchObject({ x: 496, w: 720 });
  });

  it("writes a so-what's own figure large, and the so-what under it", () => {
    const [slide_] = drawn([slide("told")]);
    expect(large(slide_!.objects).map(said)).toEqual(["+6 %"]);
    expect(words(slide_!.objects)).toEqual(expect.arrayContaining(["on the quarter", "So what", "Why\nLarge accounts"]));
  });

  it("writes nothing large on a slide without a figure, and gives its content the width", () => {
    const slides = drawn([slide("definitions"), slide("empty")]);
    for (const s of slides) {
      expect(s.form).toBe("wide");
      expect(large(s.objects)).toEqual([]);
      expect(s.regions).toEqual([expect.objectContaining({ x: 64, w: 1152 })]);
      expect(s.layout.objects.find((o) => o.id === "Design panel")).toMatchObject({ y: 0, h: 8 });
    }
  });

  it("writes the period large on the cover, its year under it, and nothing where there is no period", () => {
    const [cover] = drawn([slide("cover")], { period: "Q3 2026" });
    const left = (objects: Obj[]) => large(objects).filter((o) => o.x === 88).map(said);
    expect(left(cover!.objects)).toEqual(["Q3", "2026"]);
    expect(left(drawn([slide("cover")], { period: "" })[0]!.objects)).toEqual([]);
  });

  it("shows a figure in no other design", () => {
    const slides = drawDeck(input({ design: "band", slides: [slide("counted")] }), { ...types, counted }).slides;
    expect(words(slides[0]!.objects).join(" ")).not.toContain("of 7");
  });
});

describe("the compact design", () => {
  const told = saying("told", "Summary", {
    fill: () => ({ headline: "It rose", source: "Ziffr", aside: { points: [{ lead: "Why", words: "Large accounts" }] }, content: "told" }),
  });
  const drawn = (slides: SlideSource[], more: Partial<DeckDrawingInput> = {}) => drawDeck(input({ design: "compact", slides, ...more }), { ...types, told }).slides;

  it("names every section as a tab, the current one bold, and the deck beside them", () => {
    const [, chart] = drawn([slide("summary"), slide("chart")]);
    const tabs = flatten(chart!.objects).filter((o): o is TextObj => o.type === "text" && o.role === "tracker");
    expect(tabs.map(said)).toEqual(["Summary", "Performance"]);
    expect(tabs.map((t) => Boolean(t.body.paras[0]!.runs[0]!.bold || t.body.bold))).toEqual([false, true]);
    expect(said(role(chart!.objects, "section"))).toBe("Quarterly review");
  });

  it("sets a so-what at the foot under the thick rule, and gives the content that room where there is none", () => {
    const [with_, without] = drawn([slide("told"), slide("chart")]);
    expect(with_!.form).toBe("full");
    expect(words(with_!.objects)).toEqual(expect.arrayContaining(["So what", "Why\nLarge accounts"]));
    expect(with_!.regions).toEqual([expect.objectContaining({ x: 40, w: 1200, h: 462 }), expect.objectContaining({ y: 592, h: 64 })]);
    expect(without!.form).toBe("wide");
    expect(without!.regions).toEqual([expect.objectContaining({ x: 40, w: 1200, h: 532 })]);
    expect(without!.layout.objects.find((o) => o.id === "Design panel")).toMatchObject({ y: 655, h: 3 });
  });
});

describe("the drawing's objects", () => {
  it("join two shapes with a connector and group them, with the rectangle each covers", () => {
    const pen = createPen();
    const a = pen.rect({ x: 0, y: 0, w: 10, h: 10 }, "accent");
    const b = pen.shape("diamond", { x: 40, y: 20, w: 10, h: 10 });
    const connector = pen.connector(a, b);
    expect(connector).toMatchObject({ from: a.id, to: b.id, x1: 10, y1: 5, x2: 40, y2: 25 });
    const table = pen.table(0, 40, [20, 30], [{ h: 12, cells: [] }, { h: 14, cells: [] }]);
    const group = pen.group("Tree", "A tree", [a, b, connector, table, pen.picture({ x: 1, y: 1, w: 2, h: 2 }, "data:image/png;base64,AA==", "Logo")]);
    expect(boundsOf(group)).toEqual({ x: 0, y: 0, w: 50, h: 66 });
    expect(boundsOf(connector)).toEqual({ x: 10, y: 5, w: 30, h: 20 });
    expect(flatten([group])).toHaveLength(5);
    expect(boundsOf(pen.group("Empty", "Nothing", []))).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });

  it("holds a number and its unit together, and takes typed words as words", () => {
    expect(keep("12.4 M€ and 3 % in 2 hours")).toBe("12.4 M€ and 3 % in 2 hours");
    expect(createPen().text({ x: 0, y: 0, w: 1, h: 1 }, ["**<b>typed</b>**"]).body.paras[0]!.runs).toEqual([{ t: "**<b>typed</b>**" }]);
  });
});

describe("a Section slide", () => {
  const data = { metrics: [{ id: 1, name: "Revenue", slug: "revenue", unit: "€", format: "number", decimals: 0, period: "month", polarity: "higher", kind: "number" }], series: { 1: [] } } as unknown as CanvasData;
  const part = (headline: string | null = null) => slide("section", { metrics: [1], headline, options: { name: "This month", line: { show: "none" }, cards: [{ form: "number", metrics: [1], x: 0, y: 0, w: 3, h: 4 }] } });

  it("says its name once, also in a design that has a line over the headline", () => {
    for (const design of ["band", "kicker"] as const) {
      const all = words(drawDeck(input({ design, slides: [part()], data })).slides[0]!.objects).join("\n").toLowerCase();
      expect(all.split("this month")).toHaveLength(2);
    }
  });

  it("keeps the name over a headline of the person's own", () => {
    const all = words(drawDeck(input({ slides: [part("A good month")], data })).slides[0]!.objects);
    expect(all.filter((t) => t === "This month")).toHaveLength(1);
  });

  it("frames every widget and draws a number card with its value, period and change, and no line", () => {
    const series = { revenue: [{ period: "2026-08-01", value: 100 }, { period: "2026-09-01", value: 120 }] };
    const known = { ...data, series, targets: { 1: [{ period: "2026-09-01", value: 110 }] }, yearStart: 1, attainmentMethod: "ratio" } as unknown as CanvasData;
    const cards = [0, 3].map((x) => ({ form: "number" as const, metrics: [1], x, y: 0, w: 3, h: 4 }));
    const objects = flatten(drawDeck(input({ slides: [slide("section", { metrics: [1], options: { name: "This month", line: { show: "none" }, cards } })], data: known })).slides[0]!.objects);
    expect(objects.filter((o) => o.type === "shape" && o.stroke?.color === "rule")).toHaveLength(2);
    expect(objects.filter((o) => o.type === "line")).toHaveLength(0);
    const all = words(objects).join("\n");
    for (const said of ["Revenue", "120", "September 2026", "On target", "on the month before"]) expect(all).toContain(said);
  });

  it("judges a number card as its Dashboard chip does, and writes a short unit with the values, not in the title", () => {
    const series = { revenue: [{ period: "2026-08-01", value: 100 }, { period: "2026-09-01", value: 120 }] };
    const metrics = [{ ...data.metrics[0]!, target_min: 130, target_max: null }];
    const known = { ...data, metrics, series, targets: { 1: [{ period: "2026-09-01", value: 110 }] }, yearStart: 1, attainmentMethod: "ratio" } as unknown as CanvasData;
    const cards = [{ form: "number" as const, metrics: [1], x: 0, y: 0, w: 3, h: 4 }, { form: "chart" as const, metrics: [1], x: 3, y: 0, w: 9, h: 4 }];
    const all = words(flatten(drawDeck(input({ slides: [slide("section", { metrics: [1], options: { name: "This month", cards } })], data: known })).slides[0]!.objects));
    expect(all).toContain("On target");
    expect(all.join("\n")).not.toContain("below target");
    expect(all.join("\n")).not.toContain("Revenue, €");
    expect(all.filter((t) => /^120\s€$/.test(t))).not.toHaveLength(0);
  });
});
