import { describe, expect, it } from "vitest";
import { COHORT_COLUMNS, COHORT_STARTS, cohortFigures, startFromLabel, type CohortInput } from "./cohort-figures";
import { cohortWords } from "./cohort-words";

const write = (x: number) => `${x}`;
const label = (s: string) => s.slice(0, 7);
const input = (byPeriod: CohortInput["byPeriod"], over: Partial<CohortInput> = {}): CohortInput => ({ name: "Active customers", span: "month", yearStart: 1, unit: "customers", byPeriod, today: "2026-12-20", label, ...over });
const rows = (...p: [string, number][]) => p.map(([label, value]) => ({ label, value }));
const triangle = {
  "2026-01-01": rows(["2026-01", 100]),
  "2026-02-01": rows(["2026-01", 80], ["2026-02", 120]),
  "2026-03-01": rows(["2026-01", 70], ["2026-02", 90], ["2026-03", 110]),
};

describe("startFromLabel", () => {
  it("reads the labels of a period and refuses the rest", () => {
    expect(startFromLabel("2026-01", "month", 1)).toBe("2026-01-01");
    expect(startFromLabel("2026-01-01", "month", 1)).toBe("2026-01-01");
    expect(startFromLabel("2026-01-15", "month", 1)).toBeNull();
    expect(startFromLabel("2026-13", "month", 1)).toBeNull();
    expect(startFromLabel("2026-Q2", "quarter", 1)).toBe("2026-04-01");
    expect(startFromLabel("2026-02", "quarter", 1)).toBeNull();
    expect(startFromLabel("2026", "year", 1)).toBe("2026-01-01");
    expect(startFromLabel("Germany", "month", 1)).toBeNull();
    expect(startFromLabel("2026-01-05", "week", 1)).toBe("2026-01-05");
    expect(startFromLabel("2026-01-06", "week", 1)).toBeNull();
  });
});

describe("cohortFigures", () => {
  it("lays start periods by periods since start; a cell is its Breakdown row", () => {
    const f = cohortFigures(input(triangle));
    if (!f.ok) throw new Error("not ok");
    expect(f.rows.map((r) => r.start)).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect(f.columns).toBe(3);
    expect(f.rows[0].cells.map((c) => c.value)).toEqual([100, 80, 70]);
    expect(f.rows[1].cells.map((c) => c.value)).toEqual([120, 90, null]);
    expect(f.rows[0].cells.map((c) => c.share)).toEqual([1, 0.8, 0.7]);
    expect(f.blank).toBe(0);
    expect(f.shares).toBe(true);
  });
  it("leaves a missing cell blank (never 0) and counts it", () => {
    const f = cohortFigures(input({ ...triangle, "2026-02-01": rows(["2026-02", 120]) }));
    if (!f.ok) throw new Error("not ok");
    expect(f.rows[0].cells[1].value).toBeNull();
    expect(f.blank).toBe(1);
  });
  it("marks the cells of a period still running", () => {
    const f = cohortFigures(input(triangle, { today: "2026-03-20" }));
    if (!f.ok) throw new Error("not ok");
    expect(f.running).toBe(true);
    expect(f.rows.map((r) => r.cells.filter((c) => c.running).length)).toEqual([1, 1, 1]);
  });
  it("gives no share for a unit in % or a first cell of 0", () => {
    const f = cohortFigures(input(triangle, { unit: "%" }));
    expect(f.ok && f.shares).toBe(false);
  });
  it("refuses labels that are not periods and names them", () => {
    const f = cohortFigures(input({ "2026-01-01": rows(["Germany", 5], ["France", 3]), "2026-02-01": rows(["Germany", 6]) }));
    expect(f.ok).toBe(false);
    if (!f.ok) { expect(f.why[0]).toContain('"Germany", "France"'); expect(f.why).toHaveLength(1); }
    const w = cohortWords(f, "X", write, label);
    expect(w.ok).toBe(false);
  });
  it("refuses a start after the period it is counted in, a label twice, and a negative value", () => {
    expect(cohortFigures(input({ "2026-01-01": rows(["2026-02", 5]), "2026-02-01": rows(["2026-01", 4]) })).ok).toBe(false);
    expect(cohortFigures(input({ "2026-01-01": rows(["2026-01", 5], ["2026-01-01", 4]), "2026-02-01": rows(["2026-01", 4]) })).ok).toBe(false);
    expect(cohortFigures(input({ "2026-01-01": rows(["2026-01", -5]), "2026-02-01": rows(["2026-01", 4]) })).ok).toBe(false);
  });
  it("says it needs at least 2 starts and 2 periods instead of drawing", () => {
    const one = cohortFigures(input({ "2026-01-01": rows(["2026-01", 5]), "2026-02-01": rows(["2026-01", 4]) }));
    expect(one.ok).toBe(false);
    if (!one.ok) expect(one.why[0]).toContain("at least 2 start periods and 2 periods");
    expect(cohortFigures(input({})).ok).toBe(false);
  });
  it("draws the latest 12 starts and 12 columns and counts the rest", () => {
    const by: CohortInput["byPeriod"] = {};
    const months = Array.from({ length: 16 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
    months.forEach((p, i) => { by[`${p}-01`] = months.slice(0, i + 1).map((s) => ({ label: s, value: 10 })); });
    const f = cohortFigures(input(by, { today: "2027-06-01" }));
    if (!f.ok) throw new Error("not ok");
    expect(f.rows).toHaveLength(COHORT_STARTS);
    expect(f.earlierStarts).toBe(4);
    expect(f.columns).toBe(COHORT_COLUMNS);
    expect(f.laterPeriods).toBe(0);
    const w = cohortWords(f, "X", write, label);
    expect(w.ok && w.notes.join(" ")).toContain("4 earlier starts not drawn.");
    expect(w.ok && w.alt).toContain("12 start periods by 12 periods");
  });
  it("counts the periods after the 12th that are not drawn", () => {
    const months = Array.from({ length: 16 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
    const by = Object.fromEntries(months.map((p, i) => [`${p}-01`, months.slice(0, Math.min(i + 1, 2)).map((s) => ({ label: s, value: 10 }))]));
    const f = cohortFigures(input(by, { today: "2027-06-01" }));
    if (!f.ok) throw new Error("not ok");
    expect(f.columns).toBe(12);
    expect(f.laterPeriods).toBe(4);
  });
  it("writes every cell and the share in the text alternative", () => {
    const f = cohortFigures(input(triangle));
    const w = cohortWords(f, "Active customers", write, label);
    expect(w.ok && w.alt).toContain("2026-01: 0 100, 1 80 (80 %), 2 70 (70 %).");
    expect(w.ok && w.alt).not.toContain("blank");
  });
});
