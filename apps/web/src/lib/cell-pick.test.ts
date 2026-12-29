import { describe, expect, it } from "vitest";
import { columnName, inPlace, pickAt, type Grid, type GridCell } from "./cell-pick";

const cell = (v: string | number): GridCell => (typeof v === "number" ? { text: String(v), kind: "number" } : { text: v, kind: v ? "text" : "empty" });
const date = (text: string): GridCell => ({ text, kind: "date" });
const grid: Grid = {
  name: "P&L 2026",
  rows: [
    [cell("Figure"), date("2026-01-01"), date("2026-02-01"), date("2026-03-01")],
    [cell("Revenue"), cell(10), cell(20), cell("")],
  ],
};

describe("clicking a cell", () => {
  it("takes the name from the row label and the history from the dated row above", () => {
    expect(pickAt(grid, 1, 2)).toEqual({ name: "Revenue", cell: "'P&L 2026'!C2", history: { dates: "'P&L 2026'!B1:D1", values: "'P&L 2026'!B2:D2", period: "month" } });
  });
  it("picks only numbers, and no history without dates above two columns", () => {
    expect(pickAt(grid, 1, 0)).toBeNull();
    expect(pickAt({ name: "Summary", rows: [[cell("Cash"), cell(5)]] }, 0, 1)).toEqual({ name: "Cash", cell: "Summary!B1", history: null });
  });
  it("marks the cells of a place", () => {
    expect(inPlace(grid, { values: "'P&L 2026'!B2:D2" }, 1, 3)).toBe(true);
    expect(inPlace(grid, { cell: "'P&L 2026'!B2" }, 1, 2)).toBe(false);
    expect(columnName(27)).toBe("AB");
  });
});
