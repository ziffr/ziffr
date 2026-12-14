// An approved value outside the allowed range is named in the Takeaway, and nothing else changes (spec 0107, ticket #2615). Seeded, no database.
import { describe, expect, it } from "vitest";
import { entryOf } from "../method-picker";
import { runEntry, type PickWorld } from "../method-picker-run";
import { metric, months } from "../test/fixtures";
import { outsideRangeNotes, withOutsideRangeNotes } from "./outside-range-note";
import { answerTakeaway } from "./takeaway";

const ctx = { style: "1,234.5" as const };
const base = { slug: "score", name: "Score", unit: "", unit_position: "after" as const, format: "number" as const, decimals: 0, period: "month" as const, aggregation: "average" as const, target_min: null, target_max: null };
const values = [3, 4, 3, 5, 4, 3, 4, 5, 4, 3, 4, 7];
const world = (m: ReturnType<typeof metric>): PickWorld => ({ metrics: [m], series: { score: months("2022-01", values) }, breakdowns: {}, ctx, yearStart: 1 });
const run = (m: ReturnType<typeof metric>) => runEntry(entryOf("forecast")!, world(m), { slots: { metric: [m] }, settings: {} });

describe("a Takeaway and a value outside the allowed range", () => {
  it("reads exactly as before with no range, and with a range no value lies outside of", () => {
    const plain = run(metric(base));
    expect(run(metric({ ...base, allowed_min: -1000, allowed_max: 1000 }))).toEqual(plain);
    expect(run(metric({ ...base, allowed_min: null, allowed_max: null }))).toEqual(plain);
  });
  it("adds one plain note for one value and changes nothing else (hand-worked: 7 in December 2022 against 1 to 5)", () => {
    const plain = run(metric(base));
    const t = run(metric({ ...base, allowed_min: 1, allowed_max: 5 }));
    // The forecast's own allowed-range note (#2582) and the how-sure help line (spec 0109) may be there too; ours is the last line, and nothing but notes differs.
    expect({ ...t, notes: plain.notes }).toEqual(plain);
    expect(t.notes.at(-1)).toEqual("One value of Score (7 in December 2022) is outside its allowed range of 1 to 5. It was approved, so it counts here.");
    expect(t.notes.slice(0, -1).every((n) => n.startsWith("The forecast is above") || n.startsWith("Your Metric has"))).toBe(true);
  });
  it("counts several values and names the latest; an end that is missing reads as at most / at least", () => {
    const m = metric({ ...base, allowed_min: null, allowed_max: 3 });
    expect(outsideRangeNotes([m, m], () => months("2022-01", [3, 4, 5, 2]), ctx)).toEqual(["2 values of Score are outside its allowed range of at most 3, the latest 5 in March 2022. They were approved, so they count here."]);
    expect(outsideRangeNotes([metric({ ...base, allowed_min: 4, allowed_max: null })], () => months("2022-01", [3, 4]), ctx)[0]).toContain("at least 4");
  });
  it("leaves a refusal and an empty list as they are", () => {
    const refusal = { ...answerTakeaway("x"), kind: "refusal" as const };
    expect(withOutsideRangeNotes(refusal, ["a note"])).toBe(refusal);
    const answer = answerTakeaway("x");
    expect(withOutsideRangeNotes(answer, [])).toBe(answer);
  });
});
