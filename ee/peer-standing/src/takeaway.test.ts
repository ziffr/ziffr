// The words and the picture of a standing (spec 0097, ticket 2; GLOSSARY: Peer standing, Takeaway): the sentence worked out by hand,
// each case (small group, tie, a peer without a value, a far-off peer, all alike, a refusal), the footer, no forbidden word, no id.
import { describe, expect, it } from "vitest";
import { peerStandingOf, type PeerInput } from "./standing";
import { ordinal } from "@ziffr/core/takeaways/standing-words";
import { STANDING_WORDS, standingTakeaway } from "./takeaway";
import type { ChartUnit } from "@ziffr/core/result-chart";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";

const NRR: ChartUnit = { name: "NRR", unit: "%", unit_position: "after", decimals: 0 };
const ctx = { style: "1,234.5" as const, charts: true };
const peer = (name: string, value: number | null, extra: Partial<PeerInput> = {}): PeerInput => ({ id: `id-${name}`, name, value, unit: "%", format: "percent", polarity: "higher", period: "2026-07-01", ...extra });
const say = (peers: PeerInput[], c = ctx): Takeaway => standingTakeaway(peerStandingOf(peers), NRR, "quarter", c);
const FORBIDDEN = /cause|because|significan|p-value|regression|r²|\br2\b|coefficient|confiden|percentile|benchmark|leaderboard|league/i;
const texts = (t: Takeaway) => [t.sentence, t.refusal, t.basis, t.footer, ...t.assumptions, ...t.cautions, ...t.notes, ...t.numbers.flatMap((n) => [n.label, n.text])].filter((x): x is string => !!x);

describe("the sentence", () => {
  it("5 peers: the range with who is at each end, the middle, the middle half and the places", () => {
    const t = say([peer("Beta", 94), peer("Cora", 100), peer("Dune", 105), peer("Eris", 111), peer("Acme", 118)]);
    expect(t.kind).toBe("answer");
    expect(t.sentence).toBe("In Q3 2026, NRR runs from 94 % (Beta) to 118 % (Acme). The middle is 105 %; the middle half lies between 100 % and 111 %. Acme is 1st of 5; Beta is 5th of 5.");
    expect(t.footer).toBe("This compares what was reported. It does not show that the numbers are defined the same way.");
    expect(t.basis).toBe("5 of 5 picked peers, compared by reported value in Q3 2026");
    expect([t.strength, t.range, t.track]).toEqual([null, null, null]);
  });
  it("lower is better: the lowest value is 1st, and the sentence still runs from low to high", () => {
    const t = say([peer("A", 2, { polarity: "lower" }), peer("B", 4, { polarity: "lower" }), peer("C", 9, { polarity: "lower" })]);
    expect(t.sentence).toBe("In Q3 2026, NRR runs from 2 % (A) to 9 % (C). The middle is 4 %. A is 1st of 3; C is 3rd of 3.");
    expect(t.assumptions[0]).toBe("A lower value is better, so the lowest value is 1st.");
  });
  it("a middle that is not a whole number is not rounded into one", () => {
    const t = say([peer("A", 1), peer("B", 2), peer("C", 3), peer("D", 4), peer("E", 5), peer("F", 10)]);
    expect(t.sentence).toContain("The middle is 3.5 %; the middle half lies between 2.25 % and 4.75 %.");
  });
  it("the Methods guide's example: with Fay at 130 the six values give 108 % in the middle", () => {
    const t = say([peer("Beta", 94), peer("Cora", 100), peer("Dune", 105), peer("Eris", 111), peer("Acme", 118), peer("Fay", 130)]);
    expect(t.sentence).toContain("The middle is 108 %;");
  });
  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "103rd", "111th"]);
  });
});

describe("the cases", () => {
  it("under 5 peers there is no middle half, and it says why", () => {
    const t = say([peer("A", 4), peer("B", 9), peer("C", 6), peer("D", 1)]);
    expect(t.sentence).not.toContain("middle half");
    expect(t.notes).toEqual(["With fewer than 5 peers only the lowest, the highest, the middle and the places are given: quarters of so few numbers would mean little."]);
    expect((t.chart![0] as { half: unknown }).half).toBeNull();
  });
  it("a tie shares a place, and says so", () => {
    const t = say([peer("A", 10), peer("B", 20), peer("C", 20), peer("D", 30), peer("E", 40)]);
    expect(t.sentence).toContain("A is 5th of 5");
    const tied = say([peer("A", 10), peer("B", 20), peer("C", 20), peer("D", 40), peer("E", 40)]);
    expect(tied.sentence).toContain("D and E share 1st of 5; A is 5th of 5.");
    expect(tied.notes).toContain("Peers with the same value share a place.");
    expect(tied.numbers.find((n) => n.label === "B")!.text).toBe("20 %, shares 3rd of 5");
  });
  it("a peer without a value is named, left out and never filled in", () => {
    const t = say([peer("A", 1), peer("B", 5), peer("C", 9), peer("D", null)]);
    expect(t.basis).toBe("3 of 4 picked peers, compared by reported value in Q3 2026");
    expect(t.notes).toContain("D has no value in Q3 2026 and is left out. Nothing is filled in.");
    expect(t.numbers.find((n) => n.label === "D")!.text).toBe("no value");
    expect((t.chart![0] as { rows: unknown[] }).rows).toHaveLength(3);
    const two = say([peer("A", 1), peer("B", 5), peer("C", 9), peer("D", null), peer("E", null)]);
    expect(two.notes).toContain("D and E have no value in Q3 2026 and are left out. Nothing is filled in.");
    expect(say([peer("A", 1), peer("B", 5), peer("C", 9), peer("D", null)]).basis).toContain("4 picked peers");
  });
  it("a far-off peer is a caution that gives the middle without it", () => {
    const t = say([peer("A", -3), peer("B", -2), peer("C", -1), peer("D", 1), peer("E", 60), peer("F", 60), peer("G", 60)]);
    expect(t.cautions).toEqual(["E, F and G are far from the other peers. Without them, the middle would be −1.5 %."]);
  });
  it("peers that are all alike share 1st place and no range is claimed", () => {
    const t = say([peer("A", 100), peer("B", 100), peer("C", 100)]);
    expect(t.sentence).toBe("In Q3 2026, all 3 peers have the same NRR, 100 %. They share 1st place.");
    expect(t.notes).toEqual([]);
    expect((t.chart![0] as { rows: { place: number }[] }).rows.map((r) => r.place)).toEqual([1, 1, 1]);
  });
  it("a refusal carries the reason and no number", () => {
    const t = say([peer("A", 1), peer("B", 2)]);
    expect(t.kind).toBe("refusal");
    expect(t.refusal).toContain("Needs at least 3 peers");
    expect([t.sentence, t.figures, t.numbers, t.chart]).toEqual([null, [], [], undefined]);
  });
  it("the unit's decimals are kept, and widened for small values", () => {
    const t = standingTakeaway(peerStandingOf([peer("A", 0.004), peer("B", 0.5), peer("C", 1)]), NRR, "quarter", ctx);
    expect(t.sentence).toContain("0.004 %");
  });
  it("Number Style is followed", () => {
    const t = standingTakeaway(peerStandingOf([peer("A", 1000), peer("B", 2000), peer("C", 3000)]), NRR, "quarter", { style: "1.234,5", charts: true });
    expect(t.sentence).toContain("1.000 %");
  });
});

describe("the figures, the numbers and the picture", () => {
  const t = say([peer("Beta", 94), peer("Cora", 100), peer("Dune", 105), peer("Eris", 111), peer("Acme", 118)]);
  it("every figure is written in the sentence as it is", () => {
    for (const f of t.figures) expect(t.sentence).toContain(f.text);
  });
  it("Show the numbers lists the period, the peers used, the statistics and every peer's place", () => {
    expect(t.numbers.map((n) => [n.label, n.text])).toEqual([
      ["Period", "Q3 2026"], ["Peers used", "5 of 5"], ["Lowest", "94 %"], ["Middle", "105 %"], ["Middle half", "100 % to 111 %"], ["Highest", "118 %"],
      ["Acme", "118 %, 1st of 5"], ["Eris", "111 %, 2nd of 5"], ["Dune", "105 %, 3rd of 5"], ["Cora", "100 %, 4th of 5"], ["Beta", "94 %, 5th of 5"],
    ]);
  });
  it("the picture is the peers by place with the middle and the middle half, from the same numbers, and holds no id", () => {
    expect(t.chart).toEqual([{ kind: "ranked", unit: NRR, rows: [["Acme", 118, 1], ["Eris", 111, 2], ["Dune", 105, 3], ["Cora", 100, 4], ["Beta", 94, 5]].map(([label, value, place]) => ({ label, value, place })), middle: 105, half: { lo: 100, hi: 111 } }]);
    expect(JSON.stringify(t)).not.toContain("id-");
  });
  it("there is no picture unless it is asked for", () => {
    expect(say([peer("A", 1), peer("B", 2), peer("C", 3)], { style: "1,234.5" } as typeof ctx).chart).toBeUndefined();
  });
});

describe("the words", () => {
  it("no text holds a word a person would have to look up, and none says what caused what", () => {
    for (const w of Object.values(STANDING_WORDS)) expect(w).not.toMatch(FORBIDDEN);
    for (const peers of [[peer("A", 1), peer("B", 2), peer("C", 9)], [peer("A", 1), peer("B", 2), peer("C", 3), peer("D", 4), peer("E", 90), peer("F", null)]]) {
      for (const x of texts(say(peers))) expect(x).not.toMatch(FORBIDDEN);
    }
  });
});

describe("the table over time", () => {
  const at = (period: string, ...values: (number | null)[]) => peerStandingOf(values.map((v, i) => peer(String.fromCharCode(65 + i), v, { period })));
  const over = (earlier: { period: string; result: ReturnType<typeof at> }[]) =>
    standingTakeaway(at("2026-07-01", 5, 3, 9), NRR, "quarter", ctx, earlier).numbers.filter((n) => n.label.endsWith(", by period"));
  it("says each peer's place in the chosen period and the ones before, and leaves a missing value and a thin period as they are", () => {
    const rows = over([{ period: "2026-04-01", result: at("2026-04-01", 7, null, 1, 2) }, { period: "2026-01-01", result: at("2026-01-01", 1, null, null) }, { period: "2025-10-01", result: at("2025-10-01", 4, 4, 4) }]);
    expect(rows.map((r) => r.label)).toEqual(["C, by period", "A, by period", "B, by period"]);
    const b = rows.find((r) => r.label.startsWith("B"))!.text.split("; ");
    expect(b).toEqual(["Q3 2026: 3rd of 3", "Q2 2026: no value", "Q1 2026: too few values to compare", "Q4 2025: shares 1st of 3"]);
  });
  it("adds nothing without earlier periods, and none of it names an id", () => {
    expect(over([])).toEqual([]);
    expect(JSON.stringify(over([{ period: "2026-04-01", result: at("2026-04-01", 7, 8, 1) }]))).not.toContain("id-");
  });
});
