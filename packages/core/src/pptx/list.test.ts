import { describe, expect, it } from "vitest";
import { barChart, chart, chartFrame, deck, frame, paragraph, rels, run, series, table, textBox } from "../test/pptx-deck";
import { fillPptx, type Place } from "./fill";
import { listPptx, type ListedPlace } from "./list";
import { wholeNumber } from "./missing";
import { defaultFormat, writeValue } from "./places";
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

describe("a hostile chart or deck", () => {
  const listed = (xml: string) => () => listPptx(deck(chartFrame(4, "c1"), { charts: [{ xml }] }));

  it("is refused before points are set aside for what a chart claims", () => {
    const claims = series(0, "B", [1, 2, 3]).replace(/ptCount val="3"/g, 'ptCount val="9999"');
    expect(listed(chart(barChart(claims.repeat(6))))).toThrow(PptxRefused);
    expect(listed(chart(barChart(series(0, "B", []).repeat(256))))).toThrow(PptxRefused);
  });

  /** A deck whose presentation names these relationship ids, pointing at these slide parts. */
  const shown = (ids: string[], targets: string[]) =>
    deck(textBox(2, paragraph(run("5"))), {
      extra: {
        "ppt/presentation.xml": `<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst>${ids.map((id, i) => `<p:sldId id="${256 + i}" r:id="${id}"/>`).join("")}</p:sldIdLst></p:presentation>`,
        "ppt/_rels/presentation.xml.rels": rels(...targets.map((target, i): [string, string, string] => [`rId${i + 1}`, "slide", target])),
      },
    });

  it("is refused for one slide shown twice, or more slides than are looked at", () => {
    expect(() => listPptx(shown(["rId1", "rId1"], ["slides/slide1.xml"]))).toThrow(PptxRefused);
    expect(() => listPptx(shown(["rId1", "rId2"], ["slides/slide1.xml", "slides/slide1.xml"]))).toThrow(PptxRefused);
    expect(() => listPptx(shown(Array.from({ length: 1001 }, () => "none"), []))).toThrow(PptxRefused);
  });

  it("returns no string longer than 200 characters", () => {
    const long = "9".repeat(5000);
    const named = textBox(2, paragraph(run(long))).replace('name="s2"', `name="${"n".repeat(5000)}"`);
    const oddId = textBox(3, paragraph(run("5"))).replace('id="3"', `id="${long}"`);
    const [slide] = listPptx(deck(named + oddId));
    expect(slide.places).toEqual([]);
    expect(slide.left.map((l) => l.reason)).toContain("no-such-place");
    const strings: string[] = [];
    JSON.stringify(slide, (_, v) => (typeof v === "string" && strings.push(v), v));
    expect(Math.max(...strings.map((s) => s.length))).toBe(200);
  });

  it("looks only a little way back for the marks of a number", () => {
    const text = `${"-".repeat(100000)}5`;
    const before = Date.now();
    wholeNumber(text, text.length - 1, text.length, 0, text.length, { decimals: 0, style: "1,234.5" });
    expect(Date.now() - before).toBeLessThan(2000);
  });
});

describe("a chart with labels on several levels", () => {
  const multi = (levels: number) => {
    const level = `<c:lvl>${["Jan", "Feb", "Mar"].map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join("")}</c:lvl>`;
    const cat = `<c:cat><c:multiLvlStrRef><c:f>Sheet1!$A$2:$A$4</c:f><c:multiLvlStrCache><c:ptCount val="3"/>${level.repeat(levels)}</c:multiLvlStrCache></c:multiLvlStrRef></c:cat>`;
    const one = series(0, "B", [1, 2, 3]);
    const from = one.indexOf("<c:cat>");
    const to = one.indexOf("</c:cat>") + "</c:cat>".length;
    return listPptx(deck(chartFrame(4, "c1"), { charts: [{ xml: chart(barChart(one.slice(0, from) + cat + one.slice(to))) }] }))[0];
  };

  it("offers the names of labels held as one level", () => {
    expect(multi(1).places[0]).toMatchObject({ holds: "chart", categories: { kind: "text", names: ["Jan", "Feb", "Mar"] } });
  });

  it("offers its numbers and says the grouped labels stay", () => {
    const slide = multi(2);
    expect(slide.places[0]).toMatchObject({ holds: "chart", categories: null });
    expect(slide.left.map((l) => l.reason)).toContain("grouped-categories");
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
      ["chart", "8", ""],
    ]);
    const drawn = slide.places[3];
    expect(drawn).toMatchObject({ series: [{ index: 0, values: [1, 2, 3] }], categories: { kind: "text", names: ["Jan", "Feb", "Mar"] } });
    expect(slide.left.map((l) => [l.reason, l.old])).toEqual([
      ["automatic-field", "3"],
      ["picture", undefined],
      ["smartart", undefined],
      ["shared-id", undefined],
      ["shared-id", undefined],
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

  it("names a table's places by their headings, where they hold words", () => {
    const [slide] = listPptx(deck(table(5, [["Month", "October  total", "2025"], ["Sales and everything else that this row is about", "41", "7"], ["2024", "8", "9"]])));
    expect(slide.places.filter((p) => p.holds === "number").map((p) => p.name).filter((n) => !n.startsWith("Table, row 1,"))).toEqual([
      "Table, row 2 (Sales and everything else that this row …), column 2 (October total)",
      "Table, row 2 (Sales and everything else that this row …), column 3",
      "Table, row 3, column 2 (October total)",
      "Table, row 3, column 3",
    ]);
  });

  it("names places in plain words, gives the slide's title and marks each number in its sentence", () => {
    const title = textBox(2, paragraph(run("Sales"))).replace("</p:cNvPr>", "").replace('name="s2"/>', 'name="s2"/><p:nvPr><p:ph type="title"/></p:nvPr>');
    const long = "x".repeat(100);
    const titled = chart(barChart(series(0, "B", [1, 2, 3]))).replace("<c:plotArea>", "<c:title><c:tx><c:rich><a:p><a:r><a:t>Revenue by month</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea>");
    const [slide] = listPptx(deck(title + textBox(3, paragraph(run(""))) + textBox(4, paragraph(run(`${long} 41 or 41`))) + table(5, [["a", "b"], ["c", "7"]]) + chartFrame(6, "c1"), { charts: [{ xml: titled }] }));

    expect(slide.title).toBe("Sales");
    expect(slide.places.map((p) => p.name)).toEqual(["Text box 1", "Text box 1", "Table, row 2 (c), column 2 (b)", "Chart"]);
    const [first, second] = slide.places;
    for (const p of [first, second]) if (p.holds === "number") expect(p.context.slice(p.at, p.at + 2)).toBe("41");
    expect(first.holds === "number" && second.holds === "number" && [first.context.startsWith("…"), second.at - first.at]).toEqual([true, 0]);
    expect(slide.places[3]).toMatchObject({ kind: "Column chart", title: "Revenue by month" });
    expect(JSON.stringify(slide)).not.toContain('"s4"');
  });

  it("writes a change in percent as percent, whatever stood there", () => {
    const old = { decimals: 1, style: "1,234.5", before: "€ ", after: "m", scale: 1e6 };
    expect(writeValue({ number: 4.2, format: defaultFormat(old, "percent") })).toBe("+4.2%");
    expect(writeValue({ number: 12, format: defaultFormat({ decimals: 0, style: "1,234.5", after: " %" }, "percent") })).toBe("+12 %");
    expect(writeValue({ number: 1e6, format: defaultFormat(old, "difference") })).toBe("+€ 1.0m");
    expect(defaultFormat(old)).toBe(old);
  });

  it("leaves charts that cannot be filled", () => {
    const scatter = `<c:scatterChart>${series(0, "B", [1, 2, 3])}</c:scatterChart>`;
    const [slide] = listPptx(deck(chartFrame(4, "c1"), { charts: [{ xml: chart(scatter) }] }));
    expect(slide.places).toEqual([]);
    expect(slide.left.map((l) => l.reason)).toContain("chart-kind");
  });
});
