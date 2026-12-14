// The words of the Metric File screen (GLOSSARY: Metric File; spec 0115): the count line and the button's number.
import { describe, expect, it } from "vitest";
import { METRIC_FILE_COLUMNS } from "@ziffr/core/metrics-from-file";
import { COLUMN_WORDS, countLine, previewStateWords, roomLine, willBeMade, type Preview } from "./words";

const row = (n: number, state: "will_make" | "needs_owner" | "problem" | "exists" | "same_name", waits = false) => ({ row: n, name: `M${n}`, state, message: "", notes: [], waits });
const preview = (rows: ReturnType<typeof row>[], room: number | null = null) => {
  const c = (s: string) => rows.filter((r) => r.state === s).length;
  return { ok: true, previewKey: "k", rows, room, unknownColumns: [], counts: { total: rows.length, willMake: c("will_make"), needOwner: c("needs_owner"), problem: c("problem"), exists: c("exists"), sameName: c("same_name") } } as Extract<Preview, { ok: true }>;
};

describe("the Metric File screen's words", () => {
  it("explains every column of the file, in order", () => {
    expect(COLUMN_WORDS.map(([n]) => n)).toEqual([...METRIC_FILE_COLUMNS]);
  });
  it("says the count in one line", () => {
    const p = preview([row(1, "will_make"), row(2, "needs_owner"), row(3, "problem"), row(4, "exists")]);
    expect(countLine(p)).toBe("2 will be made, 1 of them needs an owner, 1 has a problem, 1 already exists.");
  });
  it("counts what the button makes without the rows that wait", () => {
    const p = preview([row(1, "will_make"), row(2, "will_make", true), row(3, "problem")], 1);
    expect(willBeMade(p)).toBe(1);
    expect(roomLine(p, 1)).toContain("may hold 1 more Metric.");
    expect(previewStateWords("will_make", true).label).toBe("Waits: no room");
  });
  it("says nothing about room when there is enough or no limit", () => {
    expect(roomLine(preview([row(1, "will_make")], 5), 1)).toBeNull();
    expect(roomLine(preview([row(1, "will_make")], null), 1)).toBeNull();
  });
});
