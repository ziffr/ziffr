// The starter workbook (spec 0043): a readable .xlsx whose Values sheet starts with the header and one row per slug,
// with the table the Excel template reads, and a Notes sheet.
import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import * as XLSX from "xlsx";
import { starterWorkbook, STARTER_TABLE_NAME } from "./starter-workbook";

describe("starterWorkbook", () => {
  const bytes = starterWorkbook(["headcount", "monthly-absence"]);

  it("holds the header row, one row per slug and a Notes sheet", () => {
    const book = XLSX.read(bytes, { type: "array" });
    expect(book.SheetNames).toEqual(["Values", "Notes"]);
    const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets.Values, { header: 1, blankrows: false });
    expect(rows[0]).toEqual(["metric", "value", "period"]);
    expect(rows.slice(1).map((r) => r[0])).toEqual(["headcount", "monthly-absence"]);
    expect(rows.slice(1).every((r) => r.length === 1)).toBe(true);
    expect(XLSX.utils.sheet_to_csv(book.Sheets.Notes)).toContain("period");
  });

  it("makes a named table over the data", () => {
    const parts = unzipSync(bytes);
    const table = strFromU8(parts["xl/tables/table1.xml"]);
    expect(table).toContain(`name="${STARTER_TABLE_NAME}"`);
    expect(table).toContain('ref="A1:C3"');
    expect(strFromU8(parts["xl/worksheets/sheet1.xml"])).toContain("<tablePart");
  });
});
