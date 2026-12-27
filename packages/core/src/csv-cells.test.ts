// The cell rules of a CSV fetched from an address (GLOSSARY: Import Link, Spreadsheet Link): nothing a person typed is
// read as a formula, whichever character the reading program splits at.
import { describe, expect, it } from "vitest";
import { storedValueCell, textCell, valueCell } from "./csv-cells";

describe("text cells", () => {
  it("are always quoted, with quotes doubled", () => {
    expect(textCell("Revenue")).toBe('"Revenue"');
    expect(textCell("")).toBe('""');
    expect(textCell('a "b", c')).toBe('"a ""b"", c"');
  });
  it("get an apostrophe where they start like a formula, also after spaces or a quote", () => {
    for (const s of ["=1+1", "+1", "-1", "@SUM(A1)", "  =1", '"=1', " =1", "＝1", "\tx", "\nx"]) expect(textCell(s), JSON.stringify(s)).toMatch(/^"'/);
  });
  it("get one after any separator or line break inside", () => {
    expect(textCell("a;=1")).toBe('"a;\'=1"');
    expect(textCell("a\t+1")).toBe('"a\t\'+1"');
    expect(textCell("a, @x")).toBe('"a, \'@x"');
    expect(textCell("a|-1")).toBe('"a|\'-1"');
    expect(textCell("a\r\n=1")).toBe('"a\r\n\'=1"');
    expect(textCell('a;"=1')).toBe('"a;""\'=1"');
  });
  it("leave ordinary words alone", () => {
    expect(textCell("Net-new ARR; EMEA")).toBe('"Net-new ARR; EMEA"');
  });
});

describe("value cells", () => {
  it("are plain digits with the Metric's decimals", () => {
    expect(valueCell(1234567.891, 1)).toBe("1234567.9");
    expect(valueCell(null, 2)).toBe("");
  });
});

describe("a Spreadsheet Link's value cells", () => {
  it("are the number as it is, in plain digits", () => {
    for (const [v, text] of [[1234567.891, "1234567.891"], [-12.5, "-12.5"], [7.25, "7.25"], [1000, "1000"], [-0, "0"], [1.5e-7, "0.00000015"], [-2e21, "-2000000000000000000000"]] as const) expect(storedValueCell(v)).toBe(text);
    expect(storedValueCell(null)).toBe("");
    expect(storedValueCell(NaN)).toBe("");
  });
});
