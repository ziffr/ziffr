import { describe, expect, it } from "vitest";
import { barChart, chart, chartFrame, deck, frame, paragraph, run, series, table, textBox } from "../test/pptx-deck";
import { fillPptx, type Place } from "./fill";
import { listPptx, type ListedPlace } from "./list";
import { writeValue } from "./places";
import { scanText } from "./scan";
import { PptxRefused } from "./xml";

describe("scanText", () => {
  it("reads each number's shape, so that writing it again gives the old text", () => {
    const cases: [string, number, object][] = [
      ["€ 4.2m", 4_200_000, { decimals: 1, style: "1,234.5", before: "€ ", after: "m", scale: 1e6 }],
      ["+12 %", 12, { decimals: 0, after: " %", change: true }],
      ["-3,5%", -3.5, { decimals: 1, style: "1.234,5", after: "%", minus: "-" }],
      ["1 234,50 €", 1234.5, { decimals: 2, style: "1 234,5", after: " €" }],
      ["CHF 1'250", 1250, { style: "1'234.5", before: "CHF " }],
      ["$1,200", 1200, { decimals: 0, style: "1,234.5", before: "$" }],
      ["1.234.567", 1234567, { style: "1.234,5" }],
      ["T€ 40", 40_000, { before: "T€ ", scale: 1e3 }],
      ["7 Mio. €", 7_000_000, { after: " Mio. €", scale: 1e6 }],
      ["−2.0 pp", -2, { decimals: 1, after: " pp" }],
      ["12 m", 12, { after: " m" }],
      ["3357", 3357, { group: false }],
      ["3.5x", 3.5, { after: "x" }],
    ];
    for (const [old, value, format] of cases) {
      const [found, ...rest] = scanText(`Total ${old} now`);
      expect([found, rest]).toEqual([expect.objectContaining({ holds: "number", old, start: 6, value, format: expect.objectContaining(format) }), []]);
      // Ziffr groups with its own space, which may not be the one typed.
      if (found.holds === "number") expect(writeValue({ number: found.value, format: found.format }).replace(/\s/g, " ")).toBe(old);
    }
  });

  it("tells date words, other dates and names from numbers", () => {
    const read = (text: string) => scanText(text).map((f) => [f.old, f.holds === "period" ? `${f.period.span}${f.period.short ? " short" : ""}` : f.holds]);
    expect(read("November 2026 vs Oct 25, Q3 2026, H1 26, FY 2026/27, in 2025")).toEqual([
      ["November 2026", "month"],
      ["Oct 25", "month short"],
      ["Q3 2026", "quarter"],
      ["H1 26", "half short"],
      ["FY 2026/27", "year"],
      ["2025", "year"],
    ]);
    expect(read("14.12.2026 at 9:30, Q4")).toEqual([["14.12.2026", "other"], ["9:30", "other"], ["Q4", "other"]]);
    expect(read("5 x 5")).toEqual([["5", "number"], ["5", "number"]]);
    expect(read("CO2, 3D, 2nd, B2B, v1.2")).toEqual([]);
    expect(read("10-20 and €-5")).toEqual([["10", "number"], ["20", "number"], ["-5", "number"]]);
  });

  it("lets the file's other numbers settle an unclear separator", () => {
    expect(scanText("1.234")[0]).toMatchObject({ value: 1.234 });
    expect(scanText("1.234", ",")[0]).toMatchObject({ value: 1234 });
    expect(scanText("1,234")[0]).toMatchObject({ value: 1234 });
  });
});

describe("a hostile file", () => {
  it("reads a very long paragraph of numbers and dates in time that grows with its length", () => {
    const before = Date.now();
    expect(scanText("Q1 2024 5 ".repeat(20000))).toHaveLength(40000);
    expect(Date.now() - before).toBeLessThan(3000);
  });

  it("is refused for a paragraph no slide holds, and for more finds than are listed", () => {
    const slide = (...texts: string[]) => deck(textBox(2, ...texts.map((text) => paragraph(run(text)))));

    expect(() => listPptx(slide("5 ".repeat(20000)))).toThrow(PptxRefused);
    expect(() => listPptx(slide(...Array.from({ length: 3 }, () => "5 ".repeat(9000))))).toThrow(PptxRefused);
  });
});

describe("listPptx", () => {
  const byHolds = (places: ListedPlace[]) => places.map((p) => [p.holds, p.ref.shape, p.ref.kind === "chart" ? "" : p.ref.old]);

  it("lists places with references the filling code accepts, and says why the rest is left", () => {
    const shapes =
      textBox(2, paragraph(run("Revenue € "), run("4"), run(".2m"), run(" "), '<a:fld id="x" type="slidenum"><a:t>3</a:t></a:fld>')) +
      table(3, [["Month", "October 2026"], ["Sales", "41"]]) +
      chartFrame(4, "c1") +
      '<p:pic><p:nvPicPr><p:cNvPr id="5" name="Logo"/></p:nvPicPr></p:pic>' +
      frame(6, "drawingml/2006/diagram", "") +
      textBox(7, paragraph(run("1"))) +
      textBox(7, paragraph(run("2")));
    const bars = chart(barChart(series(0, "B", [1, 2, 3])));
    const file = deck(shapes + chartFrame(8, "c2"), { charts: [{ xml: bars }, { xml: bars, linked: true }], slideRels: [["n1", "notesSlide", "../notesSlides/notesSlide1.xml"]] });
    const [slide] = listPptx(file);

    expect(byHolds(slide.places)).toEqual([
      ["number", "2", "€ 4.2m"],
      ["period", "3", "October 2026"],
      ["number", "3", "41"],
      ["chart", "4", ""],
    ]);
    const drawn = slide.places[3];
    expect(drawn).toMatchObject({ series: [{ index: 0, values: [1, 2, 3] }], categories: { kind: "text", names: ["Jan", "Feb", "Mar"] } });
    expect(slide.left.map((l) => [l.reason, l.old])).toEqual([
      ["automatic-field", "3"],
      ["picture", undefined],
      ["smartart", undefined],
      ["shared-id", undefined],
      ["shared-id", undefined],
      ["linked-workbook", undefined],
      ["speaker-notes", undefined],
    ]);
    expect(slide.left.every((l) => l.words.length > 10)).toBe(true);

    const filled: Place[] = slide.places.map((p) =>
      p.holds === "chart"
        ? { ...p.ref, series: p.series.map((s) => ({ index: s.index, values: s.values })) }
        : { ...p.ref, value: p.holds === "number" ? { number: p.value, format: p.format } : { text: p.ref.old } },
    );
    expect(fillPptx(file, filled).outcomes.every((o) => o.filled)).toBe(true);
  });

  it("leaves charts that cannot be filled", () => {
    const scatter = `<c:scatterChart>${series(0, "B", [1, 2, 3])}</c:scatterChart>`;
    const [slide] = listPptx(deck(chartFrame(4, "c1"), { charts: [{ xml: chart(scatter) }] }));
    expect(slide.places).toEqual([]);
    expect(slide.left.map((l) => l.reason)).toContain("chart-kind");
  });
});
