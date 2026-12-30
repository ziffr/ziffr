/**
 * The safety rules of spec 0147: the workbook is untrusted, formulas are never evaluated, labels stay text, and only
 * confirmed values, their periods and anchor labels leave the browser.
 */
import type { Place, PlaceSettings, SpreadsheetReader } from "@ziffr/core/spreadsheet-source";
import { beforeAll, describe, expect, it } from "vitest";
<<<<<<< HEAD
import * as XLSX from "xlsx";

import { open, reader } from "./corpus";
import { openBook } from "../../../../packages/core/src/spreadsheet-reading-file";
import { locate } from "../../../../packages/core/src/spreadsheet-reading-places";
import {
  biffNumber,
  biffStream,
  HOSTILE_LABELS,
  inline,
  monthHeaders,
  odsOf,
  passwordProtected,
  workbookOf,
  xlsOf,
  xlsxOf,
  zipBomb,
  type BiffRecord,
  type MadeCell,
} from "./hostile";
=======

import { BUILT, WAITING, open, reader } from "./corpus";
import { HOSTILE_LABELS, monthHeaders, passwordProtected, workbookOf, zipBomb, type MadeCell } from "./hostile";
>>>>>>> origin/main

const SETTINGS: PlaceSettings = { scale: 1, sign: 1, percent: false, periodLength: "month", actuals: { kind: "up_to_last_completed" } };
const TODAY = "2026-04-15";
const made = (tabs: Record<string, MadeCell[][]>, name = "made.xlsx") => ({ name, bytes: workbookOf(tabs) });
const small = () => made({ P: [monthHeaders(3), ["Revenue", 1, 2, 3]] });

describe("the hostile files of these tests", () => {
  it("are what they claim to be", () => {
    expect(zipBomb(40).length).toBeLessThan(200_000);
    expect([...passwordProtected().slice(0, 4)]).toEqual([0xd0, 0xcf, 0x11, 0xe0]);
  });
});

<<<<<<< HEAD
describe("reading untrusted files", () => {
=======
describe.skipIf(!BUILT)(`reading untrusted files${WAITING}`, () => {
>>>>>>> origin/main
  let api: SpreadsheetReader;
  beforeAll(async () => {
    api = await reader();
  });

  const refusal = async (bytes: Uint8Array, limits?: Parameters<SpreadsheetReader["read"]>[1]) => {
    const result = await api.read({ name: "x.xlsx", bytes }, limits);
    return result.ok ? null : result.refusal;
  };

<<<<<<< HEAD
  it("reads the link to another file that Google Sheets writes without an Id, and no tab through one", async () => {
    const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
    const link = `<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" TargetMode="External"/>`;
    const rels = { "xl/charts/_rels/chart1.xml.rels": `<Relationships xmlns="${pkg}">${link}</Relationships>` };
    const row = `<row r="1">${inline("A1", "x")}</row>`;
    expect(await refusal(xlsxOf(row, "", "", rels))).toBe(null);
    const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const workbook = `<workbook xmlns="${main}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="undefined"/></sheets></workbook>`;
    expect(await refusal(xlsxOf(row, "", "", { "xl/workbook.xml": workbook }))).toBe("unreadable");
  });

=======
>>>>>>> origin/main
  it.each([
    ["a file too large", "too_large", { fileBytes: 100 }],
    ["too many tabs", "too_many_tabs", { tabs: 1 }],
    ["too many rows", "too_many_rows", { rows: 2 }],
    ["too many columns", "too_many_columns", { columns: 2 }],
  ] as const)("refuses %s", async (_, code, limits) => {
    const bytes = workbookOf({ A: [monthHeaders(3), ["Revenue", 1, 2, 3], ["Orders", 1, 2, 3]], B: [["x"]] });
    expect(await refusal(bytes, limits)).toBe(code);
  });

  it("refuses a zip bomb, with its own limits and with a lower one", async () => {
    expect(await refusal(zipBomb(40), { unpackedBytes: 10 * 1024 * 1024 })).toBe("unpacked_too_large");
    expect(await refusal(zipBomb(600))).toBe("unpacked_too_large");
  }, 60_000);

  it("refuses a password-protected file and rubbish, without throwing", async () => {
    expect(await refusal(passwordProtected())).toBe("password_protected");
    expect(await refusal(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9]))).toBe("unreadable");
    expect(await refusal(small().bytes.slice(0, 700))).toBe("unreadable");
  });

  it("reads the saved result of a formula and never works it out", async () => {
    const book = await open(api, made({ P: [monthHeaders(3), ["Revenue", { f: "1+1", v: 50 }, { f: 'INDIRECT("A1")', v: 60 }, 70]] }));
    const result = api.placeAt(book, { id: 1, name: "Revenue", otherNames: [] }, { tab: "P", cell: "D2" }, SETTINGS, TODAY);
    expect(result.ok && result.preview.map((v) => v.value)).toEqual([50, 60, 70]);
  });

  it.each(HOSTILE_LABELS)("keeps the label %s as text", async (label) => {
    const book = await open(api, made({ P: [monthHeaders(3), [label, 1, 2, 3]] }));
    const metric = { id: 1, name: "Revenue", otherNames: [] };
    const result = api.placeAt(book, metric, { tab: "P", cell: "D2" }, SETTINGS, TODAY);
    if (!result.ok) throw new Error(result.reason);
    expect(result.place.anchors).toContain(label);
    const reading = api.find([book], { id: 1, places: [result.place] }, { today: TODAY, previous: [], confirmed: [] });
    expect(reading.values.map((v) => v.value)).toEqual([1, 2, 3]);
    expect(({} as Record<string, unknown>).metricId).toBeUndefined();
  });

  it("lets only confirmed values, their periods and anchor labels leave the browser", async () => {
    const book = await open(
      api,
      made(
        {
          "Secret tab": [["Salary of a person", 98765]],
          P: [monthHeaders(5), ["Revenue", 11, 12, 13, 7001, 7002], ["Board bonus", 55555, 55556, 55557, 55558, 55559]],
        },
        "Confidential plan.xlsx",
      ),
    );
    const result = api.placeAt(book, { id: 1, name: "Revenue", otherNames: [] }, { tab: "P", cell: "D2" }, SETTINGS, TODAY);
    if (!result.ok) throw new Error(result.reason);
    const places: Place[] = [result.place];
    const reading = api.find([book], { id: 1, places }, { today: TODAY, previous: [], confirmed: [] });
    const out = api.outgoing(reading, { id: 1, places });
    expect(Object.keys(out).sort()).toEqual(["anchors", "values"]);
    expect(out.values).toEqual([1, 2, 3].map((m) => ({ metricId: 1, period: `2026-0${m}-01`, value: 10 + m })));
    expect(out.anchors.map((a) => a.metricId)).toEqual([1]);
    expect(JSON.stringify(out)).not.toMatch(/Salary|98765|Board|5555|7001|7002|Confidential|Secret/);
  });
});
<<<<<<< HEAD

describe("files that are small and expand or grind", () => {
  let api: Awaited<ReturnType<typeof reader>>;
  beforeAll(async () => {
    api = await reader();
  });
  const refusal = async (bytes: Uint8Array, limits?: Record<string, number>) => {
    const r = await api.read({ name: "x.xlsx", bytes }, limits);
    return r.ok ? null : r.refusal;
  };
  const row = (attributes: string, cells: string) => `<table:table-row ${attributes}>${cells}</table:table-row>`;
  const value = `<table:table-cell office:value-type="float" office:value="1"><text:p>1</text:p></table:table-cell>`;
  const repeated = (n: number) => `<table:table-cell table:number-columns-repeated="${n}" office:value-type="float" office:value="1"><text:p>1</text:p></table:table-cell>`;

  it.each([
    ["rows and columns repeated", row(`table:number-rows-repeated="1000000"`, repeated(1000))],
    ["empty cells repeated", row(`table:number-rows-repeated="1000000000"`, `<table:table-cell></table:table-cell>`)],
    ["covered cells repeated", row("", `<table:covered-table-cell table:number-columns-repeated="1000000000"/>`)],
    ["a > in an attribute before the repeat", row("", `<table:table-cell a=">" table:number-columns-repeated="1000000000"></table:table-cell>`)],
  ])("refuses an .ods with %s", async (_, rows) => {
    expect(await refusal(odsOf(rows))).toBe("unpacked_too_large");
    expect(await refusal(odsOf(rows, "", true))).toBe("unpacked_too_large");
  }, 5_000);

  it("reads an .ods that ends in repeated empty cells, as LibreOffice writes it", async () => {
    const rows = row("", value) + row(`table:number-rows-repeated="1048000"`, `<table:table-cell table:number-columns-repeated="1024"/>`);
    expect(await refusal(odsOf(rows))).toBe(null);
  }, 5_000);

  it("refuses an .xlsx whose link covers the whole sheet", async () => {
    const link = `<hyperlinks><hyperlink ref="A1:XFD1048576" location="Data!A1"/></hyperlinks>`;
    expect(await refusal(xlsxOf(`<row r="1">${inline("A1", "x")}</row>`, link))).toBe("unpacked_too_large");
  }, 5_000);

  const many = (rows: number, columns: number) =>
    Array.from({ length: rows }, (_, r) => `<row r="${r + 1}">${'<c><v>1</v></c>'.repeat(columns)}</row>`).join("");

  it("keeps to the cell limit and reads a large real workbook", async () => {
    const bytes = xlsxOf(many(20_000, 20));
    expect(await refusal(bytes, { cells: 100_000 })).toBe("unpacked_too_large");
    expect(await refusal(bytes)).toBe(null);
    const csv = { name: "x.csv", bytes: new TextEncoder().encode("1,2,3,4,5\n".repeat(100)) };
    expect(await api.read(csv, { cells: 100 })).toEqual({ ok: false, refusal: "unpacked_too_large" });
  }, 60_000);

  it("is not slowed by tags that are never closed", async () => {
    const styles = `<styleSheet><fonts><font><strike/></font></fonts>${"<cellXfs>".repeat(200_000)}</styleSheet>`;
    await api.read({ name: "x.xlsx", bytes: xlsxOf(`<row r="1">${inline("A1", "x")}</row>`, "", styles) });
    await api.read({ name: "x.ods", bytes: odsOf(row("", value), "<style:style a='1'>".repeat(100_000)) });
    expect(await refusal(xlsxOf("", "", " ".repeat(30 * 1024 * 1024)))).toBe("unpacked_too_large");
  }, 8_000);

  const found = async (bytes: Uint8Array) => {
    const r = await api.read({ name: "x.xlsx", bytes });
    if (!r.ok) throw new Error(r.refusal);
    const place = { metricId: 1, shape: "across" as const, settings: SETTINGS, anchors: ["Revenue"] };
    return api.find([r.workbook], { id: 1, places: [place] }, { today: TODAY, previous: [], confirmed: [] });
  };

  it("finishes on a column of labels with no dates anywhere", async () => {
    const rows = Array.from({ length: 90_000 }, (_, r) => `<row r="${r + 1}">${inline(`A${r + 1}`, "Revenue")}</row>`).join("");
    expect((await found(xlsxOf(rows))).values).toEqual([]);
  }, 20_000);

  it("holds a figure rather than grind through a table made to be expensive", async () => {
    // Thousands of rows with the label under one very wide header, each with its own run of merged areas.
    const letters = (c: number): string => (c < 26 ? "" : letters(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));
    const header = Array.from({ length: 1500 }, (_, i) => inline(`${letters(i + 1)}1`, `${(i % 12) + 1}/2025`)).join("");
    const rows = Array.from({ length: 4000 }, (_, r) => `<row r="${r + 2}">${inline(`A${r + 2}`, "Revenue")}<c r="BFF${r + 2}"><v>1</v></c></row>`).join("");
    const merges = `<mergeCells>${Array.from({ length: 10_000 }, (_, i) => `<mergeCell ref="BZ${i + 6000}:CA${i + 6000}"/>`).join("")}</mergeCells>`;
    const reading = await found(xlsxOf(`<row r="1">${header}</row>${rows}`, merges));
    expect(reading.values).toEqual([]);
  }, 20_000);

  it("pays for the words it looks for in search of a status line that is not there", () => {
    // A wide, tall sheet of long texts, a different one in each cell, and none of them says "Actual".
    const letter = (c: number) => String.fromCharCode(65 + c);
    const header = Array.from({ length: 24 }, (_, i) => inline(`${letter(i + 1)}1`, `${(i % 12) + 1}/${2024 + Math.floor(i / 12)}`)).join("");
    const figures = Array.from({ length: 24 }, (_, i) => `<c r="${letter(i + 1)}2"><v>1</v></c>`).join("");
    const long = (ref: string) => inline(ref, `${ref} ${"note ".repeat(200)}`.slice(0, 1000));
    const rows = Array.from({ length: 200 }, (_, r) => `<row r="${r + 3}">${Array.from({ length: 24 }, (_, i) => long(`${letter(i + 1)}${r + 3}`)).join("")}</row>`).join("");
    const opened = openBook({ name: "a.xlsx", bytes: xlsxOf(`<row r="1">${header}</row><row r="2">${inline("A2", "Revenue")}${figures}</row>${rows}`) });
    if (!opened.ok) throw new Error(opened.refusal);
    const actuals = { kind: "flag_line" as const, cell: { tab: "Data", cell: "B2" }, words: ["Actual"] };
    const place = { metricId: 1, shape: "across" as const, settings: { ...SETTINGS, actuals }, anchors: ["Revenue"] };
    // Far more than the cells alone cost, far less than their texts do.
    expect(locate(opened.book, place, "2026-11-10", { left: 1_000_000 })).toEqual({ found: true, line: "too_complex" });
    expect(locate(opened.book, place, "2026-11-10")).toEqual({ found: true, line: "period_ambiguous" });
  }, 20_000);

  // Many lines named alike under one header, each with a long text beside its name and nothing that ends the search
  // for a title above it.
  const alike = (count: number) => {
    const long = `${"spare    words ".repeat(60)}end`.slice(0, 1000);
    const header = inline("C1", "1/2025") + inline("D1", "2/2025");
    const rows = Array.from({ length: count }, (_, r) => `<row r="${r + 2}">${inline(`A${r + 2}`, long)}${inline(`B${r + 2}`, "Revenue")}<c r="C${r + 2}"><v>1</v></c></row>`).join("");
    const opened = openBook({ name: "a.xlsx", bytes: xlsxOf(`<row r="1">${header}</row>${rows}`) });
    if (!opened.ok) throw new Error(opened.refusal);
    return opened.book;
  };
  const titled = { metricId: 1, shape: "across" as const, settings: SETTINGS, anchors: ["Revenue", "title\u001fNowhere"] };

  it("pays for the length of the texts it tries as labels", () => {
    expect(locate(alike(3), titled, "2026-11-10", { left: 1_000 })).toEqual({ found: true, line: "too_complex" });
  });

  it("reads each row once however many lines are named alike", () => {
    expect(locate(alike(3000), titled, "2026-11-10")).toEqual({ found: false });
  }, 10_000);

  it("ends in a hold once a file has used up its work", () => {
    const opened = openBook({ name: "a.csv", bytes: new TextEncoder().encode(",1/2025,2/2025\nRevenue,1,2\n") });
    if (!opened.ok) throw new Error(opened.refusal);
    const place = { metricId: 1, shape: "across" as const, settings: SETTINGS, anchors: ["Revenue"] };
    expect(locate(opened.book, place, "2026-11-10", { left: 3 })).toEqual({ found: true, line: "too_complex" });
    expect(locate(opened.book, place, "2026-11-10")).not.toEqual({ found: true, line: "too_complex" });
  });
});

// The parser is lenient: each of these is read by it in a way a stricter reading would not see.
describe("files that say it in a way only the parser understands", () => {
  let api: SpreadsheetReader;
  beforeAll(async () => {
    api = await reader();
  });
  const refusal = async (bytes: Uint8Array, limits?: Parameters<SpreadsheetReader["read"]>[1]) => {
    const r = await api.read({ name: "x.xlsx", bytes }, limits);
    return r.ok ? null : r.refusal;
  };
  const row = (attributes: string, cells: string) => `<table:table-row ${attributes}>${cells}</table:table-row>`;
  const cell = (attributes: string) => `<table:table-cell ${attributes} office:value-type="float" office:value="1"><text:p>1</text:p></table:table-cell>`;
  const x1 = `<row r="1">${inline("A1", "x")}</row>`;
  const xls = (records: BiffRecord[]) => xlsOf({ "/Workbook": biffStream(records) });

  it.each([
    ["a column repeat with a suffix", row("", cell(`number-columns-repeated_x="1000000000"`))],
    ["a column repeat in another case", row("", cell(`table:Number-Columns-Repeated="1000000000"`))],
    ["a row repeat with a suffix", row(`number-rows-repeated_x="100000000"`, cell(`table:number-columns-repeated="100"`))],
    ["a cell closed many times", row("", `<table:table-cell table:number-columns-repeated="1000">${"</table:table-cell>".repeat(10_000)}`)],
    ["cells behind a quote", row("", `<a b='>${cell(`table:number-columns-repeated="1000000000"`)}'>`)],
  ])("refuses an .ods with %s", async (_, rows) => {
    expect(await refusal(odsOf(rows))).toBe("unpacked_too_large");
  }, 10_000);

  it.each(["REF", "ref_x", "x:Ref"])("refuses an .xlsx link whose area is named %s", async (name) => {
    const link = `<hyperlinks><hyperlink ${name}="A1:XFD1048576" location="Data!A1"/></hyperlinks>`;
    expect(await refusal(xlsxOf(x1, link))).toBe("unpacked_too_large");
  }, 5_000);

  const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const sheets = (ids: string[], targets: Record<string, string>) => ({
    "xl/workbook.xml": `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${ids
      .map((id, i) => `<sheet name="S${i}" sheetId="${i + 1}" r:id="${id}"/>`)
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pkg}">${Object.entries(targets)
      .map(([id, target]) => `<Relationship Id="${id}" Type="${rel}/worksheet" Target="${target}"/>`)
      .join("")}</Relationships>`,
  });

  it.each([
    ["two sheets with one relationship", sheets(["rId1", "rId1"], { rId1: "worksheets/sheet1.xml" })],
    ["two relationships to one part", sheets(["rId1", "rId2"], { rId1: "worksheets/sheet1.xml", rId2: "/xl/worksheets/SHEET1.xml" })],
  ])("refuses an .xlsx with %s", async (_, parts) => {
    expect(await refusal(xlsxOf(x1, "", "", parts))).toBe("unreadable");
  });

  it("refuses more sheets than tabs before parsing them", async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `rId${i + 1}`);
    const parts = sheets(ids, Object.fromEntries(ids.map((id) => [id, `worksheets/${id}.xml`])));
    expect(await refusal(xlsxOf(x1, "", "", parts))).toBe("too_many_tabs");
  });

  const rels = (inner: string) => ({ "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pkg}">${inner}</Relationships>` });

  it.each([
    ["a sheet with an empty id", sheets([""], { rId1: "worksheets/sheet1.xml" })],
    ["a sheet with no relationship", sheets(["rId1", "rId9"], { rId1: "worksheets/sheet1.xml" })],
    ["a relationship without an id", rels(`<Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/>`)],
  ])("refuses an .xlsx with %s", async (_, parts) => {
    expect(await refusal(xlsxOf(x1, "", "", parts))).toBe("unreadable");
  });

  it("reads a file with a relationship that has neither an id nor a target, as Google Sheets writes for pivot tables", async () => {
    const bytes = xlsxOf(`<row r="1"><c r="A1"><v>1</v></c></row>`, "", "", {
      "xl/pivotCache/_rels/pivotCacheDefinition1.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" TargetMode="External"/></Relationships>`,
    });
    expect(await refusal(bytes)).toBeNull();
  });

  const long = "A1+".repeat(4000);
  it.each([
    ["behind the formula's tag", `<f si="0"><x t="shared"/>${long}</f>`],
    ["behind a self-closing formula", `<f/><x t="shared"/>${long}</f>`],
  ])("refuses an .xlsx whose formula says it is shared %s", async (_, formula) => {
    expect(await refusal(xlsxOf(`<row r="1"><c r="A1">${formula}<v>1</v></c></row>`))).toBe("unpacked_too_large");
  });

  const rowsOf = (cell: string, n: number) => Array.from({ length: n }, (_, r) => `<row r="${r + 1}">${cell}</row>`).join("");

  it("counts the array formulas that only the text of a formula names", async () => {
    expect(await refusal(xlsxOf(rowsOf(`<c><f><x t="array"/>1</f></c>`, 20_000)))).toBe("unpacked_too_large");
  });

  const shared = (formula: string, users: number) =>
    `<row r="1"><c r="A1"><f t="shared" ref="A1:A${users + 1}" si="0">${formula}</f><v>1</v></c></row>` +
    Array.from({ length: users }, (_, r) => `<row r="${r + 2}"><c r="A${r + 2}"><f t="shared" si="0"/><v>1</v></c></row>`).join("");

  it("refuses an .xlsx whose shared formulas are too much work together", async () => {
    expect(await refusal(xlsxOf(shared("A1+".repeat(2700), 30_000)))).toBe("unpacked_too_large");
  }, 30_000);

  it("reads an .xlsx with many short formulas, shared and written out", async () => {
    const plain = Array.from({ length: 100_000 }, (_, r) => `<row r="${r + 1}"><c r="B${r + 1}"><f>A1*2</f><v>2</v></c></row>`).join("");
    expect(await refusal(xlsxOf(shared("SUM(B1:C1)*1.19", 90_000)))).toBe(null);
    expect(await refusal(xlsxOf(plain))).toBe(null);
  }, 60_000);

  it("counts rows that have no cell tag as cells", async () => {
    expect(await refusal(xlsxOf(`<row r="1">x<v>1</v></row>`.repeat(200)), { cells: 100 })).toBe("unpacked_too_large");
  });

  it.each([
    ["a DOCTYPE split by a comment", `<!DOC<!---->TYPE x>${row("", cell(""))}`],
    ["a cell tag split by a comment", row("", `<table:table-<!---->cell table:number-columns-repeated="1000000000"></table:table-<!---->cell>`)],
  ])("refuses an .ods with %s", async (_, rows) => {
    expect(await refusal(odsOf(rows))).toBe("unpacked_too_large");
  }, 10_000);

  it("counts the cells that comments make", async () => {
    const parts = {
      "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships xmlns="${pkg}"><Relationship Id="c" Type="${rel}/comments" Target="../comments1.xml"/></Relationships>`,
      "xl/comments1.xml": `<comments><commentList>${Array.from({ length: 200 }, (_, i) => `<comment ref="B${i + 1}"><text><t>x</t></text></comment>`).join("")}</commentList></comments>`,
    };
    expect(await refusal(xlsxOf(x1, "", "", parts), { cells: 100 })).toBe("unpacked_too_large");
  });

  it("reads an .xls written by hand", async () => {
    expect(await refusal(xls([biffNumber(0, 0)]))).toBe(null);
  });

  it.each([
    ["a link's area in a following record", 0x01b8],
    ["a tooltip's area in a following record", 0x0800],
  ])("refuses an .xls with %s", async (_, type) => {
    const area = [0, 0, 0xff, 0xff, 0, 0, 0xff, 0];
    const split: BiffRecord[] = [[type, []], [0x003c, type === 0x0800 ? [0, 8, ...area] : area]];
    expect(await refusal(xls([biffNumber(0, 0), ...split]))).toBe("unpacked_too_large");
  });

  it.each([0x0002, 0x0003, 0x0004, 0x0005, 0x0206, 0x0406, 0x00d6, 0x001c])("counts the .xls cells of record %i", async (type) => {
    const records = Array.from({ length: 200 }, (_, r) => biffNumber(r, 0, type));
    expect(await refusal(xls(records), { cells: 100 })).toBe("unpacked_too_large");
  });

  it("checks the .xls stream that the parser reads", async () => {
    const many = Array.from({ length: 200 }, (_, r) => biffNumber(r, 0));
    const bytes = xlsOf({ "/Other/Workbook": biffStream([biffNumber(0, 0)]), "/Workbook": biffStream(many) });
    expect(await refusal(bytes, { cells: 100 })).toBe("unpacked_too_large");
  });
});

describe("records of an .xls that are expensive for the parser", () => {
  it.each([
    ["a shared formula longer than a record", [[0x04bc, Array(8000).fill(0)], [0x003c, Array(8000).fill(0)]] as BiffRecord[]],
    ["shared formulas that are too much work together", [[0x04bc, Array(8000).fill(0)], ...Array.from({ length: 30_000 }, (): BiffRecord => [0x0006, Array(22).fill(0)])] as BiffRecord[]],
    ["more merged areas than any table has", Array.from({ length: 200 }, (): BiffRecord => [0x00e5, Array(8210).fill(0)])],
  ])("refuses %s", (_, records) => {
    const opened = openBook({ name: "x.xls", bytes: xlsOf({ "/Workbook": biffStream(records) }) });
    expect(opened).toEqual({ ok: false, refusal: "unpacked_too_large" });
  });
});

/** Real finance files the first build of the reader got wrong, in small. */
describe("shapes from real workbooks", () => {
  let api: Awaited<ReturnType<typeof reader>>;
  beforeAll(async () => {
    api = await reader();
  });
  const metric = { id: 1, name: "Revenue", otherNames: [] };
  const sheetOf = (rows: MadeCell[][], merges: string[] = []) => {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!merges"] = merges.map((m) => XLSX.utils.decode_range(m));
    return sheet;
  };
  const bytesOf = (tabs: Record<string, XLSX.WorkSheet>) => {
    const book = XLSX.utils.book_new();
    for (const [name, sheet] of Object.entries(tabs)) XLSX.utils.book_append_sheet(book, sheet, name);
    return { name: "x.xlsx", bytes: new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer) };
  };

  it("holds a quarter's figure merged across its months, and reads it for a quarterly Metric", async () => {
    const book = await open(api, bytesOf({ P: sheetOf([monthHeaders(3), ["Revenue", 90, null, null]], ["B2:D2"]) }));
    const monthly = api.placeAt(book, metric, { tab: "P", cell: "B2" }, SETTINGS, TODAY);
    expect(monthly).toEqual({ ok: true, place: expect.anything(), preview: [] });
    const quarterly = api.placeAt(book, metric, { tab: "P", cell: "B2" }, { ...SETTINGS, periodLength: "quarter" }, TODAY);
    expect(quarterly.ok && quarterly.preview.map((v) => [v.period, v.value])).toEqual([["2026-01-01", 90]]);
  });

  it("does not take a line that holds start and end dates for the header of the lines below", async () => {
    const day = (text: string) => ({ t: "n" as const, v: Date.parse(text) / 86_400_000 + 25_569, z: "yyyy-mm-dd" });
    const sheet = sheetOf([["", "", "", ...monthHeaders(3).slice(1)], ["Costs", null, null, 7, 8, 9], ["Revenue", null, null, 1, 2, 3]]);
    sheet.B2 = day("2024-10-01");
    sheet.C2 = day("2025-10-01");
    const book = await open(api, bytesOf({ P: sheet }));
    const result = api.placeAt(book, metric, { tab: "P", cell: "D3" }, SETTINGS, TODAY);
    expect(result.ok && result.preview.map((v) => v.value)).toEqual([1, 2, 3]);
  });

  it("counts the cost of array formulas tab by tab", async () => {
    const formulas = XLSX.utils.aoa_to_sheet(Array.from({ length: 2_000 }, () => [1]));
    for (let r = 1; r <= 2_000; r++) Object.assign(formulas[`A${r}`]!, { f: "1", F: `A${r}` });
    const figures = XLSX.utils.aoa_to_sheet(Array.from({ length: 15_000 }, () => Array<number>(10).fill(1)));
    await open(api, bytesOf({ Formulas: formulas, Figures: figures }));
  }, 30_000);
});
=======
>>>>>>> origin/main
