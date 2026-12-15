import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { barChart, chart, chartFrame, deck, frame, group, names, paragraph, read, rels, run, series, table, textBox, workbook } from "../test/pptx-deck";
import { readChart } from "./chart";
import { fillPptx, type NumberFormat, type Place, type TextValue } from "./fill";
import { openPptx } from "./open";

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
      charts: [{ xml: scatter }, { xml: plain3.replace(/c:externalData/g, "c:other"), linked: true }, { xml: plain3, book: formula }, { xml: header, book: tableBook }, { xml: plain3 }, { xml: plain3 }],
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

describe("charts in full", () => {
  type Chart = Extract<Place, { kind: "chart" }>;
  const one = (values: (number | null)[], categories?: Chart["categories"]): Chart => ({ kind: "chart", slide: 1, shape: "2", categories, series: [{ index: 0, values }] });
  const fill = (xml: string, place: Place, book?: Uint8Array) => fillPptx(deck(chartFrame(2, "c1"), { charts: [{ xml, book }] }), [place]);
  const chartXml = (file: Uint8Array) => read(file, "ppt/charts/chart1.xml");
  const warnings = (result: ReturnType<typeof fillPptx>) => (result.outcomes[0].filled ? result.outcomes[0].warnings : result.outcomes[0].reason);
  const withCategories = (xml: string, categories: string) => xml.slice(0, xml.indexOf("<c:cat>")) + `<c:cat>${categories}</c:cat>` + xml.slice(xml.indexOf("</c:cat>") + 8);

  it("rolls a window of categories kept as one level of a multi-level cache", () => {
    const multi = withCategories(series(0, "B", [1, 2, 3]), '<c:multiLvlStrRef><c:f>Sheet1!$A$2:$A$4</c:f><c:multiLvlStrCache><c:ptCount val="3"/><c:lvl><c:pt idx="0"><c:v>Jan</c:v></c:pt></c:lvl></c:multiLvlStrCache></c:multiLvlStrRef>');
    const result = fill(chart(barChart(multi)), one([7, 8, 9], ["Feb", "Mar", "Apr"]));
    expect(warnings(result)).toEqual([]);
    expect(chartXml(result.file)).toContain('<c:lvl><c:pt idx="0"><c:v>Feb</c:v></c:pt>');
    expect(sheet(result.file)).toContain('<t xml:space="preserve">Apr</t>');
  });

  it("writes and reads the dates of a chart that counts from 1904", () => {
    const dates = withCategories(series(0, "B", [1, 2]), '<c:numRef><c:f>Sheet1!$A$2:$A$3</c:f><c:numCache><c:formatCode>mmm yy</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>44561</c:v></c:pt><c:pt idx="1"><c:v>44592</c:v></c:pt></c:numCache></c:numRef>').replace("Sheet1!$B$2:$B$4", "Sheet1!$B$2:$B$3");
    const xml = chart(barChart(dates)).replace('<c:date1904 val="0"/>', '<c:date1904 val="1"/>');
    const period = (start: string) => ({ period: { start, span: "month" as const, yearStart: 1 } });
    const result = fill(xml, one([7, 8], [period("2026-01-01"), period("2026-02-01")]));
    expect(warnings(result)).toEqual([]);
    // 1 January 2026 is day 46023 of the 1900 calendar, 1462 days more than of the 1904 one.
    expect(chartXml(result.file)).toContain('<c:pt idx="0"><c:v>44561</c:v></c:pt><c:pt idx="1"><c:v>44592</c:v></c:pt>');
    expect(sheet(result.file)).toContain('<c r="A2"><v>44561</v></c>');
    const opened = new Map();
    const parts = openPptx(result.file, opened);
    const read1904 = readChart(parts, { opened, written: new Set() }, "ppt/charts/chart1.xml");
    expect(read1904).toMatchObject({ categories: { kind: "date", names: ["46023", "46054"] } });
  });

  it("draws a missing value as a gap, not as zero", () => {
    const zero = chart(barChart(series(0, "B", [1, 2, 3]))).replace("</c:plotArea>", '</c:plotArea><c:dispBlanksAs val="zero"/>');
    expect(chartXml(fill(zero, one([1, null, 3])).file)).toContain('<c:dispBlanksAs val="gap"/>');
    expect(chartXml(fill(chart(barChart(series(0, "B", [1, 2, 3]))), one([1, null, 3])).file)).toContain('<c:dispBlanksAs val="gap"/></c:chart>');
  });

  it("warns when a value or a stack leaves a fixed axis", () => {
    const axis = '<c:valAx><c:axId val="7"/><c:scaling><c:max val="10"/><c:min val="0"/></c:scaling></c:valAx>';
    const plot = (grouping: string) => `<c:barChart><c:grouping val="${grouping}"/>${series(0, "B", [1, 2, 3])}${series(1, "C", [4, 5, 6])}<c:axId val="7"/></c:barChart>${axis}`;
    expect(warnings(fill(chart(plot("clustered")), one([1, 2, 3])))).toEqual([]);
    expect(warnings(fill(chart(plot("clustered")), one([1, 2, 11])))).toEqual(["outside-axis"]);
    expect(warnings(fill(chart(plot("stacked")), one([1, 2, 5])))).toEqual(["outside-axis"]);
  });

  it("renames the table column of a header cell it writes", () => {
    const table = '<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ref="A1:B4"><tableColumns count="2"><tableColumn id="1" name="Month"/><tableColumn id="2" name="Jan"/></tableColumns></table>';
    const book = workbook(undefined, {
      "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="t" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/></Relationships>`,
      "xl/tables/table1.xml": table,
    });
    const across = withCategories(series(0, "B", [1]), '<c:strRef><c:f>Sheet1!$B$1</c:f><c:strCache><c:ptCount val="1"/></c:strCache></c:strRef>').replace("Sheet1!$B$2:$B$4", "Sheet1!$B$2");
    const result = fill(chart(barChart(across)), one([5], ["Feb & on"]), book);
    expect(warnings(result)).toEqual([]);
    expect(read(unzipSync(result.file)["ppt/embeddings/book1.xlsx"], "xl/tables/table1.xml")).toBe(table.replace('name="Jan"', 'name="Feb &amp; on"'));
  });

  it("gives a linked chart a workbook of its own and takes the outside link out", () => {
    const name = '<c:tx><c:strRef><c:f>[1]Frequency!$F$4</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Sales</c:v></c:pt></c:strCache></c:strRef></c:tx>';
    const range = '<c:extLst><c:ext uri="y"><c15:datalabelsRange><c15:f>[1]Frequency!$D$2:$D$4</c15:f></c15:datalabelsRange></c:ext></c:extLst>';
    const xml = chart(barChart(series(0, "B", [1, 2, 3], name, range), series(1, "C", [4, 5, 6])), "<c:pivotSource/>")
      .replaceAll("Sheet1!", "[1]Frequency!")
      .replace('<c:externalData r:id="rId1"/>', '<c:externalData r:id="rId1"><c:autoUpdate val="1"/></c:externalData>');
    const file = deck(chartFrame(2, "c1") + chartFrame(3, "c2"), { charts: [{ xml, linked: true }, { xml, linked: true }] });
    const first = one([7, null, 9], ["Feb", "Mar", "Apr"]);
    first.series.push({ index: 1, values: [4, 5, 6] });
    const { file: out, outcomes } = fillPptx(file, [first, { ...one([1, 2, 3]), shape: "3" }]);
    expect(outcomes[0]).toEqual({ filled: true, warnings: ["label-made-automatic", "pivot-link-removed", "workbook-link-removed"] });
    expect(outcomes[1].filled).toBe(true);
    const filled = chartXml(out);
    expect(filled).not.toMatch(/Frequency|datalabelsRange|autoUpdate val="1"/);
    expect([...filled.matchAll(/<c:f>([^<]*)</g)].map((m) => m[1])).toEqual(["Sheet1!$B$1", "Sheet1!$A$2:$A$4", "Sheet1!$B$2:$B$4", "Sheet1!$A$2:$A$4", "Sheet1!$C$2:$C$4"]);
    expect(read(out, "ppt/charts/_rels/chart1.xml.rels")).not.toMatch(/External|somewhere/);
    expect(read(out, "ppt/charts/_rels/chart2.xml.rels")).toContain('Target="../embeddings/ziffrChart2.xlsx"');
    expect(read(out, "[Content_Types].xml")).toContain('Extension="xlsx"');
    const own = sheet(out, "ppt/embeddings/ziffrChart1.xlsx");
    expect(own).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Feb</t>');
    expect(own).toContain('<c r="B2"><v>7</v></c><c r="C2"><v>4</v></c>');
    expect(own).toContain('<c r="B3"/>');
    // The copy passes the same safe opening as an upload, its new workbooks included.
    expect(() => openPptx(out)).not.toThrow();
  });

  it("takes the outside link out of a linked chart nothing was chosen for, and says on which slide", () => {
    const file = deck(chartFrame(2, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3]))), linked: true }] });
    const { file: out, unlinked } = fillPptx(file, []);
    expect(unlinked).toEqual([1]);
    expect(read(out, "ppt/charts/_rels/chart1.xml.rels")).not.toMatch(/External|somewhere/);
    expect(chartXml(out)).not.toContain("externalData");
    expect(() => openPptx(out)).not.toThrow();
  });

  it("breaks the links to other workbooks inside the workbook of a chart left as it is", () => {
    // Table columns named like years, which look like the number of another workbook.
    const tables = ["SUM(Table1[[#This Row],[2026]])", "SUM(Table1[[2025]:[2026]])", "SUM(Table1[[2025], [2026]])", "SUM(Umsatzß[2026])"];
    const outside = ["SUM(A1,[1]Data!A1)", "SUM(A1:[1]Data!A1)", "'[1],2'!A1", "[1]!Far", "Table1[[#This Row],[2026]]+[1]Data!A1"];
    const rows = '<row r="1"><c r="B1"><f>[1]Data!A1</f><v>5</v></c></row><row r="2"><c r="B2"><f t="shared" ref="B2:B3" si="0">[1]Data!A2</f><v>6</v></c></row><row r="3"><c r="B3"><f t="shared" si="0"/><v>7</v></c><c r="C3"><f>SUM(Table1[2026])</f><v>7</v></c></row>' +
      `<row r="4">${[...tables, ...outside].map((formula, i) => `<c r="${"ABCDEFGHIJ"[i]}4"><f>${formula}</f><v>1</v></c>`).join("")}</row>`;
    const main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const book = workbook(rows, {
      "xl/workbook.xml": `<workbook ${main}><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets><externalReferences><externalReference r:id="rId2"/></externalReferences><definedNames><definedName name="Far">[1]Data!$A$1</definedName></definedNames></workbook>`,
      "xl/_rels/workbook.xml.rels": rels(["rId1", "worksheet", "worksheets/sheet1.xml"], ["rId2", "externalLink", "externalLinks/externalLink1.xml"], ["rId3", "calcChain", "calcChain.xml"]),
      "xl/externalLinks/externalLink1.xml": "<externalLink/>",
      "xl/externalLinks/_rels/externalLink1.xml.rels": rels(["rId1", "externalLinkPath", "file:///C:/Users/anna/budget.xlsx", true]),
      "xl/calcChain.xml": "<calcChain/>",
    });
    const file = deck(chartFrame(2, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3]))), book }] });
    const { file: out, unlinked, unlinkedElsewhere } = fillPptx(file, []);
    expect({ unlinked, unlinkedElsewhere }).toEqual({ unlinked: [1], unlinkedElsewhere: false });
    const inside = unzipSync(out)["ppt/embeddings/book1.xlsx"];
    expect(Object.keys(unzipSync(inside)).filter((n) => /externalLink|calcChain/.test(n))).toEqual([]);
    expect(read(inside, "xl/workbook.xml")).not.toContain("externalReference");
    expect(read(inside, "xl/workbook.xml")).toContain('<definedName name="Far">#REF!</definedName>');
    expect(read(inside, "xl/_rels/workbook.xml.rels")).not.toMatch(/externalLink|calcChain/);
    const written = read(inside, "xl/worksheets/sheet1.xml");
    expect([...written.matchAll(/<f>([^<]*)/g)].map((m) => m[1])).toEqual(["SUM(Table1[2026])", ...tables]);
    expect(written).toContain('<c r="B3"><v>7</v></c>');
    expect(() => openPptx(out)).not.toThrow();
  });

  it("says when a chart on a layout or master lost its link", () => {
    const file = deck("", {
      extra: {
        "ppt/slideLayouts/_rels/slideLayout1.xml.rels": rels(["rId1", "chart", "../charts/chart9.xml"]),
        "ppt/charts/chart9.xml": chart(barChart(series(0, "B", [1, 2, 3]))),
        "ppt/charts/_rels/chart9.xml.rels": rels(["rId1", "oleObject", "file:///C:/somewhere/book.xlsx", true]),
      },
    });
    const { file: out, unlinked, unlinkedElsewhere } = fillPptx(file, []);
    expect({ unlinked, unlinkedElsewhere }).toEqual({ unlinked: [], unlinkedElsewhere: true });
    expect(read(out, "ppt/charts/_rels/chart9.xml.rels")).not.toContain("somewhere");
  });

  it("takes a preview picture under any name out of the content types too", () => {
    const type = (part: string, kind: string) => `<Override PartName="${part}" ContentType="${kind}"/>`;
    const file = deck("", {
      extra: {
        "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${type("/ppt/presentation.xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml")}${type("/preview.jpg", "image/jpeg")}</Types>`,
        "_rels/.rels": rels(["rId1", "officeDocument", "ppt/presentation.xml"], ["rId2", "metadata/thumbnail", "preview.jpg"]),
        "preview.jpg": "old picture",
      },
    });
    const { file: out } = fillPptx(file, []);
    expect(names(out)).not.toContain("preview.jpg");
    expect(read(out, "[Content_Types].xml")).not.toContain("preview.jpg");
  });

  it("refuses a chart, or charts together, claiming more series or points than any chart holds", () => {
    const claimed = (count: number, points: number) =>
      chart(barChart(...Array.from({ length: count }, (_, i) => series(i, "B", [1, 2, 3]).replaceAll('<c:ptCount val="3"/>', `<c:ptCount val="${points}"/>`))));
    const tooLarge = (charts: string[]) => {
      const file = deck(charts.map((_, i) => chartFrame(i + 2, `c${i + 1}`)).join(""), { charts: charts.map((xml) => ({ xml, book: workbook() })) });
      const places = charts.map((_, i): Place => ({ ...one([1, 2, 3]), shape: String(i + 2) }));
      expect(() => fillPptx(file, places)).toThrow(expect.objectContaining({ code: "too-large" }));
    };
    tooLarge([claimed(256, 3)]);
    tooLarge([claimed(200, 10000)]);
    tooLarge([claimed(1, 1e12)]);
    tooLarge(Array.from({ length: 6 }, () => claimed(2, 9000)));
  });
});
