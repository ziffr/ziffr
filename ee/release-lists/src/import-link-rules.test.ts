// The CSV of an Import Link (spec 0081, ticket #1713): the shape a spreadsheet reads without changing it.
import { describe, expect, it } from "vitest";
import { importCsv, readerOf, textCell, valueCell } from "./import-link-rules";

describe("import link csv", () => {
  it("writes a header and a full date for the period", () => {
    const csv = importCsv([{ name: "Surcharge", unit: "%", periodStart: "2026-11-01", value: 12.5, decimals: 2, version: 3, status: "current", releasedOn: "2026-12-01" }]);
    expect(csv).toBe("number,unit,period_start,value,version,status,released_on\r\n\"Surcharge\",\"%\",2026-11-01,12.50,3,current,2026-12-01\r\n");
  });
  it("quotes every text cell, doubling quotes", () => {
    expect(textCell('Fuel, "net"')).toBe('"Fuel, ""net"""');
    expect(textCell("a\nb")).toBe('"a\nb"');
  });
  it("defuses a text that starts like a formula", () => {
    for (const s of ["=1+1", "+1", "-1", "@SUM(A1)", "\tx"]) expect(textCell(s).startsWith(`"'`)).toBe(true);
    expect(textCell("Fuel")).toBe('"Fuel"');
  });
  it("writes a value with a point and no separators, empty when there is none", () => {
    expect(valueCell(1234567.891, 1)).toBe("1234567.9");
    expect(valueCell(-3, 1)).toBe("-3.0");
    expect(valueCell(null, 2)).toBe("");
    expect(valueCell(Number.NaN, 2)).toBe("");
    expect(valueCell(1e21, 0)).toBe("");
  });
  it("tells the readers apart by a coarse label", () => {
    expect(readerOf("Mozilla/5.0 (compatible; GoogleDocs; apps-spreadsheets; +http://docs.google.com)")).toBe("sheets");
    expect(readerOf("Microsoft.Data.Mashup (https://go.microsoft.com/fwlink/?LinkID=304225)")).toBe("excel");
    expect(readerOf(null)).toBe("other");
  });
});
