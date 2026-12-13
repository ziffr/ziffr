// The two lines under an answer (GLOSSARY: Takeaway; spec 0109's mock-ups, as built): the sizes and the further periods come from the
// committed tables, so a changed table changes a snapshot here and the words are looked at again.
import { describe, expect, it } from "vitest";
import { changeOutlook, gapOutlook, linkOutlook } from "./outlook";

const ctx = { style: "1,234.5" as const };
const TICKETS = { unit: "tickets", unit_position: "after" as const, decimals: 0 };
const change = (n: number, state: "found" | "nothing" | "too-early", sureness: 1 | 2 | 3, effective = n) => changeOutlook({ state, sureness }, { n, effective, span: "month", spread: 8, unit: TICKETS }, ctx);
const gap = (state: "found" | "nothing" | "too-early", sureness: 1 | 2 | 3, more: Partial<Parameters<typeof gapOutlook>[1]> = {}) =>
  gapOutlook({ state, sureness }, { before: 24, since: 5, sinceDate: "1 Nov 2025", span: "month", gap: 3, bar: 20, df: 22, spread: 8, blind: false, yearly: false, unit: TICKETS, expected: 400, ...more }, ctx);
const link = (n: number, state: "found" | "nothing" | "too-early", sureness: 1 | 2 | 3, r: number) => linkOutlook({ state, sureness }, { n, effective: n, span: "month", r, bar: 1.959963984540054 }, ctx);

describe("what the check can see, and what would help", () => {
  it("says them under each kind of answer, as built", () => {
    expect([change(30, "found", 2), change(36, "nothing", 2), change(14, "too-early", 1)]).toMatchInlineSnapshot(`
      [
        {
          "help": "More months will help.",
          "sees": "With your 30 months, Ziffr sees a step of about 44 tickets or more most of the time.",
        },
        {
          "help": null,
          "sees": "With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time. Nothing that big is there. A smaller one could be.",
        },
        {
          "help": "Check again after 22 more months.",
          "sees": "With your 14 months, Ziffr sees a step of about 64 tickets or more most of the time.",
        },
      ]
    `);
    expect([gap("found", 2), gap("nothing", 2), gap("too-early", 1)]).toMatchInlineSnapshot(`
      [
        {
          "help": "More months will help.",
          "sees": "With your 24 months before 1 Nov 2025 and 5 since, Ziffr sees a gap of about 7 % or more most of the time.",
        },
        {
          "help": null,
          "sees": "With your 24 months before 1 Nov 2025 and 5 since, Ziffr sees a gap of about 7 % or more most of the time. Nothing that big is there. A smaller one could be.",
        },
        {
          "help": "A change this small will not show, even with more months.",
          "sees": "With your 24 months before 1 Nov 2025 and 5 since, Ziffr sees a gap of about 7 % or more most of the time.",
        },
      ]
    `);
    expect([link(30, "found", 2, 0.5), link(36, "nothing", 2, 0.1), link(9, "too-early", 1, 0.45)]).toMatchInlineSnapshot(`
      [
        {
          "help": "More months will help.",
          "sees": "With your 30 months, Ziffr sees even a fairly loose link most of the time.",
        },
        {
          "help": null,
          "sees": "With your 36 months, Ziffr sees even a fairly loose link most of the time. No link that close is there. A looser one could be.",
        },
        {
          "help": "A link this loose will not show, even with more months.",
          "sees": "With your 9 months, Ziffr reliably spots a link only when the two move almost in step.",
        },
      ]
    `);
  });
  it("says nothing under a result that is Quite sure", () => {
    for (const o of [change(30, "found", 3), gap("found", 3), link(30, "found", 3, 0.8)]) expect(o).toEqual({ sees: null, help: null });
  });
  it("gives no size and no number where the reading cannot be trusted or has no table row", () => {
    expect(gap("too-early", 1, { blind: true })).toEqual({ sees: null, help: "More months will help." });
    expect(change(6, "too-early", 1).sees).toBeNull();
  });
  it("counts further periods in the person's own, never fewer where values carry over", () => {
    const wait = (o: { help: string | null }) => Number(/after (\d+) more/.exec(o.help ?? "")?.[1] ?? Infinity);
    expect(wait(change(30, "too-early", 1, 20))).toBeGreaterThanOrEqual(wait(change(20, "too-early", 1)));
  });
});
