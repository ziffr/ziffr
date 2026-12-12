// The words of a result's state, sureness, what the check can see and what would help, as built (spec 0109, ticket 3): a snapshot of the texts the owner reads,
// each through the real writer, and the rules of the lines. The numbers in "what the check can see" and "what would help" come from the committed tables of ticket 2.
import { describe, expect, it } from "vitest";
import { changePointTakeaway } from "../methods/change-point";
import type { ValueUnit } from "../format";
import type { Point } from "../types";
import { HELP_CAP, helpLine, judgementWords, seesLine, stateRow, surenessDots } from "./judging-words";
import type { Judgement } from "./judging";
import type { TakeawayContext } from "./takeaway";
import { LANGUAGES, WORDING } from "./wording";

const ctx: TakeawayContext = { style: "1,234.5" };
const unit: ValueUnit = { unit: "", unit_position: "after", decimals: 0 };
const series = (v: number[]): Point[] => v.map((value, i) => ({ period: new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10), value }));
const wobble = (i: number) => ((i * 37) % 11) - 5;
const j = (state: Judgement["state"], sureness: Judgement["sureness"]): Judgement => ({ state, sureness });

describe("the state row", () => {
  it("is the phrase, the dots and the words, with no percent and no number", () => {
    expect(stateRow(j("found", 2), "change", ctx)).toBe("Yes, something changed · ●●○ Fairly sure");
    expect(stateRow(j("found", 3), "link", ctx)).toBe("Yes, they move together · ●●● Quite sure");
    expect(stateRow(j("nothing", 2), "change", ctx)).toBe("Nothing stands out · ●●○ Fairly sure");
    expect(stateRow(j("too-early", 1), "link", ctx)).toBe("Too early to tell · ●○○ Not very sure");
    for (const state of ["found", "nothing", "too-early"] as const) for (const s of [1, 2, 3] as const) expect(stateRow(j(state, s), "change", ctx)).not.toMatch(/[%\d]/);
  });
  it("has as many dots as the step, out of three", () => {
    expect([1, 2, 3].map((s) => surenessDots(s as 1 | 2 | 3))).toEqual(["●○○", "●●○", "●●●"]);
  });
});

describe("what the check can see and what would help", () => {
  it("says the size in the person's own periods and unit", () => {
    expect(seesLine({ n: 36, span: "month", size: "40 tickets" }, ctx)).toBe("With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time.");
    expect(seesLine({ n: 1, span: "week", size: "3" }, ctx)).toBe("With your 1 week, Ziffr sees a step of about 3 or more most of the time.");
  });
  it("gives a number only where a function gave one: never an invented one, and none above the cap", () => {
    expect(helpLine(6, "month", ctx)).toBe("Check again after 6 more months.");
    expect(helpLine(5.2, "week", ctx)).toBe("Check again after 6 more weeks.");
    expect(helpLine(0.2, "month", ctx)).toBe("Check again after 1 more month.");
    expect(helpLine(HELP_CAP, "month", ctx)).toBe("Check again after 24 more months.");
    expect(helpLine(HELP_CAP + 0.5, "month", ctx)).toBe("A change this small will not show, even with more months.");
    expect(helpLine(Infinity, "month", ctx)).toBe("A change this small will not show, even with more months.");
    expect(helpLine(Number.NaN, "month", ctx)).toBe("A change this small will not show, even with more months.");
    expect(helpLine(null, "quarter", ctx)).toBe("More quarters will help.");
  });
});

describe("the change point's sentence by state, as built", () => {
  const long = changePointTakeaway("Support tickets", series(Array.from({ length: 60 }, (_, i) => 200 + wobble(i))), "month", unit, ctx);
  const short = changePointTakeaway("Signups", series(Array.from({ length: 12 }, (_, i) => 100 + wobble(i))), "month", unit, ctx);
  const found = changePointTakeaway("Signups", series(Array.from({ length: 30 }, (_, i) => 100 + 5 * i - (i >= 15 ? 200 : 0) + wobble(i))), "month", unit, ctx);
  it("reads 'nothing stands out' only where the check could have seen a clear step", () => {
    expect(long.state).toBe("nothing");
    expect(long.sentence).toBe("Over 60 months, nothing in Support tickets stands out as a change in its level or in where it was heading.");
  });
  it("reads 'too early' with 'yet' where it could not", () => {
    expect(short.state).toBe("too-early");
    expect(short.sentence).toBe("Over 12 months, nothing in Signups stands out as a change yet.");
  });
  it("keeps the found sentence, and its assumptions line no longer says the ups and downs are not carried over", () => {
    expect(found.state).toBe("found");
    expect(found.sentence).toMatch(/^Around /);
    expect(found.assumptions.join(" ")).toContain("carry over");
    expect(found.assumptions.join(" ")).not.toContain("not carrying over");
  });
  it("every state reads through the one writer to the same row on any surface", () => {
    expect([long, short, found].map((t) => stateRow({ state: t.state!, sureness: t.sureness! }, "change", ctx))).toMatchInlineSnapshot(`
      [
        "Nothing stands out · ●●○ Fairly sure",
        "Too early to tell · ●○○ Not very sure",
        "Yes, something changed · ●●○ Fairly sure",
      ]
    `);
  });
});

describe("the wording table", () => {
  it.each(LANGUAGES)("%s: the three state phrases and the three sureness words are fixed", (language) => {
    const w = WORDING[language];
    expect([w["state-found-change"], w["state-found-link"], w["state-nothing"], w["state-too-early"], w["sure-3"], w["sure-2"], w["sure-1"]]).toEqual([
      "Yes, something changed", "Yes, they move together", "Nothing stands out", "Too early to tell", "Quite sure", "Fairly sure", "Not very sure",
    ]);
  });
});

describe("a result with no state (a forecast, a what-if)", () => {
  it("is only the dots and the words of how sure, and its sheet says what the sureness is read from", () => {
    const f = judgementWords({ state: null, sureness: 2, strength: null, range: { lo: 1, hi: 2, text: "1 – 2" } })!;
    expect(f.state).toBeNull();
    expect(f.plain).toBe("●●○ Fairly sure");
    expect(f.sheet.lines[0]).toContain("range would have held");
    expect(judgementWords({ state: null, sureness: 3, strength: null, range: null })!.sheet.lines[0]).toContain("worked out from a formula");
    expect(judgementWords({ state: null, sureness: null, strength: null, range: null })).toBeNull();
  });
});
