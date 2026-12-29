// The roll-up of many Ratings (spec 0124 section 2): counted by tone, worst first, Not applicable and no check-in left out and named.
import { describe, expect, it } from "vitest";
import { rollUpGoals } from "./goals-rollup";
import { SCALE_PRESETS } from "./rating-presets";

const scale = SCALE_PRESETS["1-5"].steps;
const rating = (id: number, name: string, polarity: "higher" | "lower" = "higher") => ({ id, slug: `r${id}`, name, polarity, scale });
const at = (value: number) => [{ period: "2026-12", value }];

describe("rollUpGoals", () => {
  it("counts counted Goals by tone, lists the worst first, and leaves out Not applicable and no check-in", () => {
    const facts = rollUpGoals(
      [rating(1, "Delivery"), rating(2, "Morale"), rating(3, "Quality"), rating(4, "Support"), rating(5, "Hiring"), rating(6, "Safety")],
      { r1: at(5), r2: at(3), r3: at(1), r4: at(-1), r5: [], r6: at(2) },
    );
    expect(facts.counts).toEqual({ good: 1, middling: 1, bad: 2, neutral: 0 });
    expect(facts.left).toEqual({ notApplicable: 1, noCheckIn: 1 });
    expect(facts.rows.map((r) => r.name)).toEqual(["Quality", "Safety", "Morale", "Delivery", "Hiring", "Support"]);
    expect(facts.rows.slice(4).every((r) => !r.counted && r.tone === "neutral")).toBe(true);
  });
  it("counts a latest Not applicable under notApplicable, never as no check-in, and lists it neutral and uncounted", () => {
    const facts = rollUpGoals([rating(1, "A"), rating(2, "B")], { r1: [{ period: "2026-11", value: 5 }, { period: "2026-12", value: -1 }], r2: at(5) });
    expect(facts.left).toEqual({ notApplicable: 1, noCheckIn: 0 });
    expect(facts.counts).toEqual({ good: 1, middling: 0, bad: 0, neutral: 0 });
    expect(facts.rows.find((r) => r.name === "A")).toMatchObject({ words: "Not applicable", tone: "neutral", counted: false });
  });
  it("turns a Rating round where lower is better, and counts different Scales by tone only", () => {
    const yesNo = { id: 9, slug: "r9", name: "Open issues", polarity: "lower" as const, scale: SCALE_PRESETS["yes-no"].steps };
    const facts = rollUpGoals([rating(1, "A", "lower"), yesNo], { r1: at(5), r9: at(1) });
    expect(facts.rows.map((r) => [r.name, r.tone])).toEqual([["A", "bad"], ["Open issues", "good"]]);
  });
  it("counts every Rating but lists only the capped rows, worst first, and tells the rest as a number", () => {
    const many = Array.from({ length: 30 }, (_, i) => rating(i + 1, `Goal ${String(i + 1).padStart(2, "0")}`));
    const series = Object.fromEntries(many.map((m) => [m.slug, at(m.id === 30 ? 1 : 5)]));
    const facts = rollUpGoals(many, series, 0, 24);
    expect(facts.counts).toEqual({ good: 29, middling: 0, bad: 1, neutral: 0 });
    expect(facts.rows).toHaveLength(24);
    expect(facts.rows[0].name).toBe("Goal 30");
    expect(facts.more).toBe(6);
  });
  it("reads the latest period and is empty for no Ratings", () => {
    expect(rollUpGoals([rating(1, "A")], { r1: [{ period: "2026-11", value: 1 }, { period: "2026-12", value: 5 }] }).counts.good).toBe(1);
    expect(rollUpGoals([], {})).toEqual({ rows: [], counts: { good: 0, middling: 0, bad: 0, neutral: 0 }, left: { notApplicable: 0, noCheckIn: 0 }, more: 0 });
  });
  it("rolls a numeric Scale up as an average with the nearest Step, the lower on a tie, Not applicable left out", () => {
    const named = ["Stuck", "Behind", "On track", "Ahead", "Done"].map((label, i) => ({ label, value: i + 1 }));
    const roll = (values: number[], steps: readonly { label: string; value: number | null }[] = named) =>
      rollUpGoals(values.map((_, i) => ({ ...rating(i + 1, `G${i}`), scale: steps })), Object.fromEntries(values.map((v, i) => [`r${i + 1}`, at(v)]))).rollup;
    expect(roll([4, 4, 3, 4, 3, -1])).toBe("3.6 of 5, nearest Ahead");
    expect(roll([3, 4])).toBe("3.5 of 5, nearest On track");
    expect(roll([4, 4, 3, 4, 3], scale)).toBe("Average 3.6 of 5");
    expect(roll([3])).toBeUndefined();
  });
  it("rolls Yes Scales up as counts per Step and the share of Yes", () => {
    const yes = SCALE_PRESETS["yes-maybe-no"].steps;
    const list = [3, 3, 3, 2, 1].map((_, i) => ({ ...rating(i + 1, `G${i}`), scale: yes }));
    const series = Object.fromEntries([3, 3, 3, 2, 1].map((v, i) => [`r${i + 1}`, at(v)]));
    expect(rollUpGoals(list, series).rollup).toBe("3 Yes, 1 Maybe, 1 No (60% Yes)");
  });
  it("never rolls up different Scales or Polarities together", () => {
    const yesNo = { ...rating(2, "B"), scale: SCALE_PRESETS["yes-no"].steps };
    expect(rollUpGoals([rating(1, "A"), yesNo], { r1: at(5), r2: at(2) }).rollup).toBeUndefined();
    expect(rollUpGoals([rating(1, "A"), rating(2, "B", "lower")], { r1: at(5), r2: at(2) }).rollup).toBeUndefined();
  });
});
