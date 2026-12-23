// The CSV files of an Export Run (GLOSSARY: Export Run): no text may turn into a formula in a spreadsheet.
import { describe, expect, it } from "vitest";
import { exportFiles } from "./export-files";

const run = { exportId: "e", number: 1, at: "2026-12-01T00:00:00Z" };
const row = (breakdown: string) => ({ metric: "m1", period_start: "2026-11-01", period_end: "2026-11-30", value: -5, breakdown, unit: "", changed_at: run.at });

describe("export CSV text cells", () => {
  it("guards a formula hidden behind a separator a spreadsheet may split at, and leaves numbers alone", () => {
    const rows = ["x;=1+1;y", "x\t \"@a", "x\n-1", "=1", "a; b - c"].map(row);
    const [values] = exportFiles({ ...run, format: "csv" }, rows, [], []);
    for (const cell of [`"x;'=1+1;y","",`, `"x\t' ""@a",`, `"x\n'-1",`, `"'=1",`, `"a; b - c",`]) expect(values!.text).toContain(cell);
    expect(values!.text).toContain(`"-5",`);
  });

  it("leaves JSON texts as they are", () => {
    const [values] = exportFiles({ ...run, format: "json" }, [row("x;=1+1")], [], []);
    expect(JSON.parse(values!.text).rows[0].breakdown).toBe("x;=1+1");
  });
});
