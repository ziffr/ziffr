// What changed, the pure roll-up (spec 0124 section 4): down first, then up; Not applicable and no check-in told in words; "unchanged" a count.
import { describe, expect, it } from "vitest";
import { rollUpChanges } from "./goals-changes-rollup";
import { SCALE_PRESETS } from "./rating-presets";

const scale = SCALE_PRESETS["1-5"].steps;
const rating = (id: number, name: string, polarity: "higher" | "lower" = "higher") => ({ id, slug: `r${id}`, name, polarity, scale });
const two = (a: number, b: number) => [{ period: "2026-12-01", value: a }, { period: "2026-12-08", value: b }];

describe("rollUpChanges", () => {
  it("lists down before up, counts the unchanged, and carries the note of each", () => {
    const f = rollUpChanges(
      [rating(1, "Delivery"), rating(2, "Morale"), rating(3, "Quality"), rating(4, "Support")],
      { r1: two(3, 4), r2: two(4, 2), r3: two(3, 3), r4: [{ period: "2026-12-08", value: 4 }] },
      { 2: "Two people left." },
    );
    expect(f.rows.map((r) => [r.name, r.kind])).toEqual([["Morale", "down"], ["Delivery", "up"], ["Support", "new"]]);
    expect(f.unchanged).toBe(1);
    expect(f.rows[0]).toMatchObject({ from: expect.any(String), to: expect.any(String), note: "Two people left." });
    expect(f.rows[0].from).not.toBe(f.rows[0].to);
  });
  it("tells Not applicable in words, neither down nor up, and reads the later period even when given out of order", () => {
    const f = rollUpChanges([rating(1, "A"), rating(2, "B"), rating(3, "C")], { r1: two(3, -1), r2: two(-1, 3), r3: [{ period: "2026-12-08", value: 2 }, { period: "2026-12-01", value: 5 }] });
    expect(f.rows.map((r) => [r.name, r.kind])).toEqual([["C", "down"], ["B", "new"], ["A", "na"]]);
    expect(f.rows.find((r) => r.kind === "na")).toMatchObject({ to: "Not applicable", tone: "neutral" });
  });
  it("turns the direction round where lower is better, and caps the rows with the rest as a number", () => {
    const f = rollUpChanges([rating(1, "Cost", "lower")], { r1: two(2, 4) });
    expect(f.rows[0].kind).toBe("down"); // a higher number is a worse Step here
    const many = rollUpChanges([rating(1, "A"), rating(2, "B"), rating(3, "C")], { r1: two(1, 2), r2: two(1, 2), r3: two(1, 2) }, {}, 2);
    expect(many.rows).toHaveLength(2);
    expect(many.more).toBe(1);
  });
  it("leaves out a Goal with no answer and one whose Step the Scale does not have", () => {
    const f = rollUpChanges([rating(1, "A"), rating(2, "B")], { r1: [], r2: two(3, 99) });
    expect(f).toEqual({ rows: [], unchanged: 0, more: 0 });
  });
});
