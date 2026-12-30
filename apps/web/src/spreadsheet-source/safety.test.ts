/**
 * The safety rules of spec 0147: the workbook is untrusted, formulas are never evaluated, labels stay text, and only
 * confirmed values, their periods and anchor labels leave the browser.
 */
import type { Place, PlaceSettings, SpreadsheetReader } from "@ziffr/core/spreadsheet-source";
import { beforeAll, describe, expect, it } from "vitest";

import { open, reader } from "./corpus";
import { openBook } from "../../../../packages/core/src/spreadsheet-reading-file";
import { locate } from "../../../../packages/core/src/spreadsheet-reading-places";
import { HOSTILE_LABELS, inline, monthHeaders, odsOf, xlsxOf, passwordProtected, workbookOf, zipBomb, type MadeCell } from "./hostile";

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

describe("reading untrusted files", () => {
  let api: SpreadsheetReader;
  beforeAll(async () => {
    api = await reader();
  });

  const refusal = async (bytes: Uint8Array, limits?: Parameters<SpreadsheetReader["read"]>[1]) => {
    const result = await api.read({ name: "x.xlsx", bytes }, limits);
    return result.ok ? null : result.refusal;
  };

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

  it("ends in a hold once a file has used up its work", () => {
    const opened = openBook({ name: "a.csv", bytes: new TextEncoder().encode(",1/2025,2/2025\nRevenue,1,2\n") });
    if (!opened.ok) throw new Error(opened.refusal);
    const place = { metricId: 1, shape: "across" as const, settings: SETTINGS, anchors: ["Revenue"] };
    expect(locate(opened.book, place, "2026-11-10", { left: 3 })).toEqual({ found: true, line: "too_complex" });
    expect(locate(opened.book, place, "2026-11-10")).not.toEqual({ found: true, line: "too_complex" });
  });
});
