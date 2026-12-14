import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { barChart, chart, chartFrame, deck, frame, group, names, paragraph, read, run, series, table, textBox, workbook, zip } from "../test/pptx-deck";
import { fillPptx, PptxRefused, type NumberFormat, type Place, type TextValue } from "./fill";

const EUR: NumberFormat = { decimals: 1, style: "1,234.5", before: "€ ", after: "m", scale: 1e6 };
const money = (number: number | null): TextValue => ({ number, format: EUR });
const plain = (number: number | null): TextValue => ({ number, format: { decimals: 0, style: "1,234.5" } });
const text = (shape: string, start: number, old: string, value: TextValue): Place => ({ kind: "text", slide: 1, shape, paragraph: 0, start, old, value });
const slide = (file: Uint8Array) => read(file, "ppt/slides/slide1.xml");
const texts = (xml: string) => [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]);
const sheet = (file: Uint8Array, book = "ppt/embeddings/book1.xlsx") => read(unzipSync(file)[book], "xl/worksheets/sheet1.xml");

describe("text and table places", () => {
  it("puts a number split across runs into its first run and leaves the unit's run alone", () => {
    const file = deck(textBox(2, paragraph(run("Revenue € "), run("4", ' b="1"'), run(".2", ' b="1"'), run("m", ' sz="800"'), run(" now"))));
    const { file: out, outcomes } = fillPptx(file, [text("2", 8, "€ 4.2m", money(5_100_000))]);
    expect(outcomes).toEqual([{ filled: true, warnings: [] }]);
    expect(texts(slide(out))).toEqual(["Revenue € ", "5.1", "", "m", " now"]);
    expect(slide(out)).toContain('<a:rPr lang="en-US" sz="800"/><a:t>m</a:t>');
  });

  it("fills two numbers of one run, and one after a self-closing run's neighbour", () => {
    const file = deck(textBox(2, paragraph(run("12 sold, 7 lost 🎉 9"))));
    const { file: out, outcomes } = fillPptx(file, [
      text("2", 0, "12", plain(1500)),
      text("2", 9, "7", plain(null)),
      text("2", 19, "9", plain(3)),
      text("2", 0, "12 sold", plain(1)),
    ]);
    expect(texts(slide(out))).toEqual(["1,500 sold, n/a lost 🎉 3"]);
    expect(outcomes[0]).toEqual({ filled: true, warnings: ["longer"] });
    expect(outcomes[3]).toEqual({ filled: false, reason: "already-filled" });
  });

  it("warns when the digits were formatted differently", () => {
    const file = deck(textBox(2, paragraph(run("41", ' sz="2000"'), run(".5", ' sz="900"'))));
    const { outcomes } = fillPptx(file, [text("2", 0, "41.5", { number: 42.5, format: { decimals: 1, style: "1,234.5" } })]);
    expect(outcomes[0]).toEqual({ filled: true, warnings: ["mixed-format"] });
  });

  it("writes a missing number as n/a alone, taking its sign, arrow, currency and unit across runs", () => {
    const cases: [string[], string, string][] = [
      [["+", "12", "%"], "12", "n/a"],
      [["\u2191 ", "12", " %*"], "12", "n/a*"],
      [["Cost (\u20ac ", "4.2", "m) now"], "4.2", "Cost (n/a) now"],
      [["EUR ", "7", " million \u25b2 in 3 months"], "7", "n/a in 3 months"],
      [["-", "5", " pp, was 8"], "5", "n/a, was 8"],
      [["Plan 10 \u2192 ", "12", " months"], "12", "Plan 10 \u2192 n/a months"],
      [["2024-", "25", " days"], "25", "2024-n/a days"],
      [["Q3 \u2191", "9", "k\u20ac"], "9", "Q3 n/a"],
    ];
    for (const [runs, old, expected] of cases) {
      const file = deck(textBox(2, paragraph(...runs.map((r) => run(r)))));
      const { file: out } = fillPptx(file, [text("2", runs.join("").indexOf(old), old, money(null))]);
      expect(texts(slide(out)).join("")).toBe(expected);
    }
  });

  it("removes a unit the number's shape names, and leaves a neighbour filled before", () => {
    const file = deck(textBox(2, paragraph(run("41 days, 3% \u2192 4%"))));
    const days: TextValue = { number: null, format: { decimals: 0, style: "1,234.5", after: " days" } };
    const { file: out } = fillPptx(file, [text("2", 0, "41", days), text("2", 9, "3", plain(5)), text("2", 14, "4", plain(null))]);
    expect(texts(slide(out))).toEqual(["n/a, 5% \u2192 n/a"]);
  });

  it("fills a table cell and a shape inside two groups, writes a period, and changes nothing else", () => {
    const file = deck(table(3, [["Month", "October 2026"], ["Sales", "41"]]) + group(4, group(5, textBox(6, paragraph(run("17 & <up>".replace("&", "&amp;").replace("<up>", "&lt;up&gt;")))))));
    const { file: out } = fillPptx(file, [
      { kind: "cell", slide: 1, shape: "3", row: 0, column: 1, paragraph: 0, start: 0, old: "October 2026", value: { period: { start: "2026-11-01", span: "month", yearStart: 1 } } },
      { kind: "cell", slide: 1, shape: "3", row: 1, column: 1, paragraph: 0, start: 0, old: "41", value: plain(52) },
      text("6", 0, "17", plain(19)),
    ]);
    expect(slide(out)).toBe(slide(file).replace("October 2026", "November 2026").replace(">41<", ">52<").replace("17 ", "19 "));
    expect(read(out, "ppt/notesSlides/notesSlide1.xml")).toBe(read(file, "ppt/notesSlides/notesSlide1.xml"));
    expect(names(out)).not.toContain("docProps/thumbnail.jpeg");
    expect(names(out)).not.toContain("[trash]/0000.dat");
    expect(read(out, "_rels/.rels")).not.toContain("thumbnail");
  });

  it("leaves what it cannot fill and says why", () => {
    const field = '<a:fld id="x" type="slidenum"><a:t>3</a:t></a:fld>';
    const shapes =
      textBox(2, paragraph(field)) +
      textBox(3, paragraph(run("1"), "<a:br/>", run("2"))) +
      '<p:pic><p:nvPicPr><p:cNvPr id="4" name="p"/></p:nvPicPr></p:pic>' +
      frame(5, "drawingml/2006/diagram", "") +
      frame(6, "presentationml/2006/ole", "") +
      `<mc:AlternateContent><mc:Choice Requires="cx">${frame(7, "office/drawing/2014/chartex", "")}</mc:Choice><mc:Fallback/></mc:AlternateContent>` +
      textBox(8, paragraph(run("5")));
    const { file: out, outcomes } = fillPptx(deck(shapes), [
      text("2", 0, "3", plain(1)),
      text("3", 0, "1\n2", plain(1)),
      text("4", 0, "1", plain(1)),
      text("5", 0, "1", plain(1)),
      text("6", 0, "1", plain(1)),
      { kind: "chart", slide: 1, shape: "7", series: [{ index: 0, values: [1] }] },
      text("8", 0, "6", plain(1)),
      text("99", 0, "1", plain(1)),
      { ...text("8", 0, "5", plain(1)), slide: 2 },
    ]);
    expect(outcomes.map((o) => (o.filled ? "filled" : o.reason))).toEqual([
      "automatic-field",
      "line-break",
      "picture",
      "smartart",
      "embedded-object",
      "fallback-copy",
      "text-changed",
      "no-such-place",
      "no-such-place",
    ]);
    expect(slide(out)).toBe(slide(deck(shapes)));
  });
});

describe("chart places", () => {
  const values = (index: number, v: (number | null)[]) => ({ index, values: v });
  const place = (shape: string, list: ReturnType<typeof values>[], categories?: string[]): Place => ({ kind: "chart", slide: 1, shape, series: list, categories });

  it("writes the cache and the workbook alike, with a gap for a missing value", () => {
    const file = deck(chartFrame(2, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3]), series(1, "C", [4, 5, 6]))) }] });
    const { file: out, outcomes } = fillPptx(file, [place("2", [values(0, [10, null, 30]), values(1, [40, 50, 60])], ["Feb", "Mar", "A&B"])]);
    expect(outcomes).toEqual([{ filled: true, warnings: [] }]);
    const xml = read(out, "ppt/charts/chart1.xml");
    expect(xml).toContain('<c:ptCount val="3"/><c:pt idx="0"><c:v>10</c:v></c:pt><c:pt idx="2"><c:v>30</c:v></c:pt></c:numCache>');
    expect(xml).toContain("<c:v>A&amp;B</c:v>");
    expect(sheet(out)).toContain('<c r="B3" s="1"/>');
    expect(sheet(out)).toContain('<c r="C4" s="1"><v>60</v></c>');
    expect(sheet(out)).toContain('<t xml:space="preserve">A&amp;B</t>');
    expect(sheet(out).match(/keep/g)).toHaveLength(3);
  });

  it("fills combination charts, a gap that gets a value, and cells the sheet did not have", () => {
    const line = `<c:lineChart>${series(1, "C", [4, 5, 6]).replace('<c:pt idx="1"><c:v>5</c:v></c:pt>', "")}</c:lineChart>`;
    const rows = '<row r="1"/><row r="2"><c r="D2"><v>9</v></c></row><row r="3"/>';
    const file = deck(chartFrame(2, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3])) + line), book: workbook(rows) }] });
    const { file: out, outcomes } = fillPptx(file, [place("2", [values(0, [7, 8, 9]), values(1, [1, 2, 3])])]);
    expect(outcomes[0].filled).toBe(true);
    expect(read(out, "ppt/charts/chart1.xml")).toContain('<c:pt idx="1"><c:v>2</c:v></c:pt>');
    expect(sheet(out)).toContain('<row r="2"><c r="B2"><v>7</v></c><c r="C2"><v>1</v></c><c r="D2"><v>9</v></c></row>');
    expect(sheet(out)).toContain('<row r="4"><c r="B4"><v>9</v></c><c r="C4"><v>3</v></c></row>');
  });

  it("clears a pie or stacked chart with a part missing, and says n/a on it", () => {
    const two = series(0, "B", [1, 2, 3]) + series(1, "C", [4, 5, 6]);
    const stacked = (grouping: string) => `<c:barChart><c:barDir val="col"/><c:grouping val="${grouping}"/>${two}</c:barChart>`;
    const title = `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr algn="l"/>${run("Share")}</a:p></c:rich></c:tx></c:title><c:autoTitleDeleted val="0"/>`;
    const pies = ["pieChart", "doughnutChart", "ofPieChart"].map((kind) => `<c:${kind}>${two}</c:${kind}>`);
    for (const [i, plot] of [...pies, stacked("stacked"), stacked("percentStacked")].entries()) {
      const xml = i ? chart(plot) : chart(plot).replace("<c:chart>", `<c:chart>${title}`);
      const file = deck(chartFrame(2, "c1"), { charts: [{ xml }] });
      // The second series is not asked for; its old figures go too.
      const { file: out, outcomes } = fillPptx(file, [place("2", [values(0, [7, null, 9])])]);
      expect(outcomes).toEqual([{ filled: true, warnings: ["chart-cleared"] }]);
      const filled = read(out, "ppt/charts/chart1.xml");
      expect(filled.split("<c:val>").slice(1).map((part) => part.split("</c:val>")[0]).join("")).not.toContain("<c:pt ");
      expect(filled).toContain("<c:title><c:tx><c:rich");
      expect(filled).toContain("<a:t>n/a</a:t>");
      if (!i) expect(filled).toContain('<a:t>Share</a:t></a:r></a:p><a:p xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:pPr algn="l"/>');
      for (const ref of ["B2", "B3", "B4", "C2", "C3", "C4"]) expect(sheet(out)).toContain(`<c r="${ref}" s="1"/>`);
    }
  });

  it("keeps the gap in a clustered chart, and a whole pie as it is filled", () => {
    const plots: [string, (number | null)[]][] = [
      [barChart(series(0, "B", [1, 2, 3])), [7, null, 9]],
      [`<c:pieChart>${series(0, "B", [1, 2, 3])}</c:pieChart>`, [7, 8, 9]],
    ];
    for (const [plot, list] of plots) {
      const file = deck(chartFrame(2, "c1"), { charts: [{ xml: chart(plot) }] });
      const { file: out, outcomes } = fillPptx(file, [place("2", [values(0, list)])]);
      expect(outcomes).toEqual([{ filled: true, warnings: [] }]);
      expect(read(out, "ppt/charts/chart1.xml")).toContain("<c:v>9</c:v>");
      expect(read(out, "ppt/charts/chart1.xml")).not.toContain("n/a");
    }
  });

  it("replaces typed and cell-read labels with automatic ones and drops the pivot link", () => {
    const flags = (n: number) => `<c:showLegendKey val="0"/><c:showVal val="${n}"/>`;
    const label = (inner: string) => `<c:dLbl><c:idx val="0"/><c:tx><c:rich><a:p>${inner}</a:p></c:rich></c:tx>${flags(0)}</c:dLbl>`;
    const labels = `<c:dLbls>${label(run("130 (record)"))}${flags(0)}<c:extLst><c:ext uri="x"><c15:showDataLabelsRange val="1"/></c:ext></c:extLst></c:dLbls>`;
    const range = '<c:extLst><c:ext uri="y"><c15:datalabelsRange><c15:f>Sheet1!$D$2:$D$4</c15:f></c15:datalabelsRange></c:ext></c:extLst>';
    const file = deck(chartFrame(2, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3], labels, range)), "<c:pivotSource/>") }] });
    const { file: out, outcomes } = fillPptx(file, [place("2", [values(0, [7, 8, 9])])]);
    expect(outcomes[0]).toEqual({ filled: true, warnings: ["label-made-automatic", "pivot-link-removed"] });
    const xml = read(out, "ppt/charts/chart1.xml");
    expect(xml).not.toMatch(/record|datalabelsRange>|pivotSource|showDataLabelsRange val="1"/);
    expect(xml.match(/showVal val="1"/g)).toHaveLength(2);
  });

  it("leaves a chart it cannot write whole, and says why", () => {
    const scatter = chart(`<c:scatterChart>${series(0, "B", [1, 2, 3])}</c:scatterChart>`);
    const plain3 = chart(barChart(series(0, "B", [1, 2, 3]), series(1, "C", [4, 5, 6])));
    const formula = workbook('<row r="2"><c r="B2"><f>1+1</f><v>2</v></c></row>');
    const header = chart(barChart(series(0, "B", [1, 2, 3]).replace("$B$2:$B$4", "$B$1:$B$3")));
    const tableBook = workbook(undefined, {
      "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="t" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/></Relationships>`,
      "xl/tables/table1.xml": '<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ref="A1:D4"/>',
    });
    const think = '<p:nvPr><p:custDataLst><p:tags r:id="t1"/></p:custDataLst></p:nvPr>';
    const file = deck([1, 2, 3, 4, 5].map((n) => chartFrame(n + 1, `c${n}`)).join("") + chartFrame(7, "c1", think) + chartFrame(8, "c6"), {
      charts: [{ xml: scatter }, { xml: plain3, linked: true }, { xml: plain3, book: formula }, { xml: header, book: tableBook }, { xml: plain3 }, { xml: plain3 }],
      slideRels: [["t1", "tags", "../tags/tag1.xml"]],
      extra: { "ppt/tags/tag1.xml": '<tagLst><tag name="THINKCELLSHAPEDONOTDELETE" val="x"/></tagLst>' },
    });
    const one = [values(0, [7, 8, 9])];
    const { file: out, outcomes } = fillPptx(file, [
      place("2", one),
      place("3", one),
      place("4", one),
      place("5", one),
      place("6", one, ["x", "y", "z"]),
      place("7", one),
      place("8", [values(0, [1, 2])]),
    ]);
    expect(outcomes.map((o) => (o.filled ? "filled" : o.reason))).toEqual([
      "chart-kind",
      "linked-workbook",
      "formula-workbook",
      "unreadable-chart",
      "chart-shape",
      "think-cell",
      "chart-shape",
    ]);
    for (const n of [1, 2, 3, 4, 5, 6]) expect(read(out, `ppt/charts/chart${n}.xml`)).toBe(read(file, `ppt/charts/chart${n}.xml`));
  });
});

describe("files it refuses", () => {
  const code = (bytes: Uint8Array) => {
    try {
      fillPptx(bytes, [text("2", 0, "1", plain(1))]);
    } catch (error) {
      return error instanceof PptxRefused ? error.code : "other";
    }
  };

  it("refuses active content by what it is declared or linked as, whatever the part is called", () => {
    const box = textBox(2, paragraph(run("1")));
    const main = (type: string, more = "") =>
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/ppt/presentation.xml" ContentType="${type}"/>${more}</Types>`;
    const plain = "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
    const types = (xml: string) => deck(box, { extra: { "[Content_Types].xml": xml, "ppt/media/data1.bin": "x" } });
    const linked = (type: string) => deck(box, { extra: { "ppt/media/data1.bin": "x" }, slideRels: [["m1", type, "../media/data1.bin"]] });
    for (const type of ["application/vnd.ms-office.vbaProject", "application/vnd.ms-office.activeX"]) {
      expect(code(types(main(plain, `<Override PartName="/ppt/media/data1.bin" ContentType="${type}"/>`)))).toBe("unsafe");
    }
    for (const type of ["vbaProject", "control", "activeXControlBinary"]) expect(code(linked(type))).toBe("unsafe");
    expect(code(types(main("application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml")))).toBe("unsafe");
    expect(code(types(main("application/xml", `<Override PartName="/x.xml" ContentType="${plain}"/>`)))).toBe("not-a-pptx");
    expect(code(linked("oleObject"))).toBeUndefined();
  });

  it("refuses what is not a PowerPoint file, macros, a DOCTYPE, path names and too much", () => {
    const box = textBox(2, paragraph(run("1")));
    expect(code(new TextEncoder().encode("not a zip at all, only some words"))).toBe("not-a-pptx");
    expect(code(zip({ "a.txt": "x" }))).toBe("not-a-pptx");
    expect(code(deck(box, { extra: { "ppt/vbaProject.bin": "x" } }))).toBe("unsafe");
    expect(code(deck(box, { extra: { "../up.xml": "<a/>" } }))).toBe("unsafe");
    expect(code(deck(box, { extra: { "ppt/slides/slide1.xml": '<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>' } }))).toBe("unsafe");
    expect(code(deck(box, { extra: { "ppt/slides/slide1.xml": "<a>".repeat(200) + "</a>".repeat(200) } }))).toBe("unsafe");
    expect(code(deck(box, { extra: { "ppt/slides/slide1.xml": "<a><b></a>" } }))).toBe("broken");
    expect(code(deck(box, { extra: { "ppt/big.xml": new Uint8Array(11 * 1024 * 1024) } }))).toBe("too-large");
  });
});
