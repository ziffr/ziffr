/**
 * Rows of plain amounts that could be read as dates (spec 0147): a date without a date format is taken only from a line
 * whose numbers step by one period. Amounts between 36,526 and 73,051 are also the numbers of days since 2000.
 */
import { beforeAll, describe, expect, it } from "vitest";

import { open, reader } from "./corpus";
import { workbookOf, type MadeCell } from "./hostile";

const months = Array.from({ length: 11 }, (_, i) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"][i]} 2026`);
const settings = { scale: 1, sign: 1, percent: false, periodLength: "month", actuals: { kind: "up_to_last_completed" } } as const;
const serial = (year: number, month: number, day = 1) => Date.UTC(year, month, day) / 86_400_000 + 25_569;

describe("a row of amounts is never a date header", () => {
  let api: Awaited<ReturnType<typeof reader>>;
  beforeAll(async () => {
    api = await reader();
  });
  const periods = async (rows: MadeCell[][], name: string) => {
    const book = await open(api, { bytes: workbookOf({ Sheet1: rows }), name: "f.xlsx" });
    const known = { id: 1, name, otherNames: [], periodLength: "month" as const };
    return api.suggestPlaces(book, [known]).map((s) => s.at.cell);
  };
  const values = async (rows: MadeCell[][], name: string) => {
    const book = await open(api, { bytes: workbookOf({ Sheet1: rows }), name: "f.xlsx" });
    const known = { id: 1, name, otherNames: [], periodLength: "month" as const };
    const [s] = api.suggestPlaces(book, [known]);
    const result = api.placeAt(book, known, s!.at, settings, "2026-12-30");
    return result.ok ? result.preview.map((v) => v.period) : [];
  };

  it("keeps the months of the header when another line's amounts fall on month ends", async () => {
    // Amounts that are, one by one, the first of a month: the line above must not date the line below.
    const amounts = [serial(2012, 3), serial(2012, 8), serial(2013, 1), serial(2015, 0), serial(2016, 5), serial(2018, 0), 41001, 41002, 41003, 41004, 41005];
    const rows: MadeCell[][] = [["EUR", ...months], ["Cost of goods sold", ...amounts], [], ["Cash balance", ...amounts.map((n) => n + 100_000)]];
    const got = await values(rows, "Cash balance");
    expect(got).toHaveLength(11);
    expect(got.every((p) => p.startsWith("2026-"))).toBe(true);
    expect(await periods(rows, "Cash balance")).toHaveLength(1);
  });

  it("still reads a header of serial month starts without a date format", async () => {
    const rows: MadeCell[][] = [["EUR", serial(2026, 0), serial(2026, 1), serial(2026, 2)], ["Revenue", 10, 20, 30]];
    expect(await values(rows, "Revenue")).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
  });
});

describe("serial headers with other columns between", () => {
  it("does not take one amount repeated for a month (the large workbooks cover months that do repeat)", async () => {
    const api = await reader();
    const known = { id: 1, name: "Revenue", otherNames: [], periodLength: "month" as const };
    const found = async (header: MadeCell[]) => {
      const book = await open(api, { bytes: workbookOf({ Sheet1: [header, ["Revenue", ...header.slice(1).map((_, i) => 10 + i)]] }), name: "f.xlsx" });
      const result = api.placeAt(book, known, { tab: "Sheet1", cell: "B2" }, settings, "2026-12-30");
      return result.ok ? result.preview.map((v) => v.period) : [];
    };
    expect(await found(["Fee", serial(2025, 0), serial(2025, 0), serial(2025, 0)])).not.toContain("2025-01-01");
  });
});
