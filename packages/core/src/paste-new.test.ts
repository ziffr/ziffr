import { describe, expect, it } from "vitest";
import { newNumbers } from "./paste-new";
import { readPaste, type PasteContext } from "./paste-reader";
import { appendedLink, buttonTo } from "./mail-links";

const ctx: PasteContext = { style: "1,234.5", today: "2026-12-29", yearStart: 1, metrics: [] };
const read = (text: string) => { const r = readPaste(text, ctx); if (!r.ok) throw new Error(r.reason); return newNumbers(r.values, ctx); };

describe("numbers a paste names that are not known (spec 0146)", () => {
  it("reads Name, Period, Value rows as monthly numbers with their unit", () => {
    const [cash, margin] = read("Name\tPeriod\tValue\nCash in bank\tNov 2026\t€52300\nCash in bank\tDec 2026\t€53000\nGross margin\t2026-12-31\t41%");
    expect(cash).toMatchObject({ name: "Cash in bank", period: "month", unit: "€", format: "currency" });
    expect(cash.values.map((v) => [v.period, v.value])).toEqual([["2026-11-01", 52300], ["2026-12-01", 53000]]);
    expect(margin).toMatchObject({ period: "month", format: "percent", unit: "%" });
  });

  it("reads names down with months across, and names the cells with errors", () => {
    const [cash] = read("\tOct 2026\tNov 2026\tDec 2026\nCash in bank\t1\t#REF!\t3");
    expect(cash.values.map((v) => v.value)).toEqual([1, 3]);
    expect(cash.refused).toEqual([{ place: "C2", why: "The cell shows the spreadsheet error #REF!." }]);
  });

  it("reads days in one month as weekly, and refuses the future and two values for one period", () => {
    const [n] = read("Name\tPeriod\tValue\nVisits\t2026-12-07\t1\nVisits\t2026-12-14\t2");
    expect(n.period).toBe("week");
    const [m] = read("Name\tPeriod\tValue\nVisits\tJan 2027\t1\nVisits\tDec 2026\t2\nVisits\tDec 2026\t3");
    expect(m.values).toEqual([]);
    expect(m.refused).toHaveLength(3);
  });

  it("gives the reminder's last line the button Add my numbers", () => {
    const url = appendedLink("Hi\n\nAdd my numbers: https://z.test/paste-values", ["https://z.test"]);
    expect(buttonTo(url!, ["https://z.test"]).label).toBe("Add my numbers");
    const named = appendedLink("Hi\n\nAdd my numbers: https://z.test/paste-values?w=d3e00000-0000-4000-8000-000000000001", ["https://z.test"]);
    expect(buttonTo(named!, ["https://z.test"]).label).toBe("Add my numbers");
  });
});
