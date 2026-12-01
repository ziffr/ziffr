// The home page's pure half of Quick add (spec 0077 part 2): what it says about each outcome of a capture, which pick
// each choice sends back, and that a pick from a browser is checked.
import { describe, expect, it } from "vitest";
import type { CapturedPart } from "./capture";
import { quickAnswer, quickPickFrom } from "./quick-add-home";

const write = (_slug: string, value: number) => `${value} kcal`;
const calories = { slug: "calories", name: "Calories" };
const today = { period: "2026-12-01", label: "1 Dec 2026" };
const say = (p: object, before?: Parameters<typeof quickAnswer>[2]) => quickAnswer({ part: 0, words: "run 5", ...p } as CapturedPart, write, before);

describe("a pick from a browser", () => {
  it("passes the known fields on and nothing else", () => {
    expect(quickPickFrom({ part: 1, words: "run 5", metric: "running-time", period: "2026-12-01", sender: "U1", more: 1 })).toEqual({ part: 1, words: "run 5", metric: "running-time", period: "2026-12-01" });
    expect(quickPickFrom(undefined)).toBeUndefined();
    expect(quickPickFrom(null)).toBeUndefined();
  });

  it("is refused, never dropped, where it is not one", () => {
    for (const raw of ["x", 1, [], {}, { part: -1 }, { part: 1.5 }, { part: "0" }, { part: 0, metric: 3 }, { part: 0, words: "x".repeat(10_000) }, { part: 0, period: "2026-12-01 or 1=1" }])
      expect(() => quickPickFrom(raw)).toThrow("could not be read");
  });
});

describe("what the page says", () => {
  it("writes what was recorded, and keeps the Undo offer", () => {
    const undo = { id: "u", until: "2026-12-01T12:00:00Z" };
    const recorded = { kind: "recorded", metric: calories, period: today, value: 300, total: { before: 900, after: 1200 }, undo, detail: "" };
    expect(say({ ...recorded, status: "added" })).toMatchObject({ tone: "done", text: "Added 300 kcal to Calories, 1 Dec 2026. It was 900 kcal and is now 1200 kcal.", undo, choices: [] });
    expect(say({ ...recorded, status: "recorded" }).text).toBe("Recorded 300 kcal for Calories, 1 Dec 2026.");
    expect(say({ ...recorded, status: "overwritten" }).text).toContain("It replaces 900 kcal.");
  });

  it("offers each Metric with its value, and each period, as a pick", () => {
    const which = say({ kind: "which_metric", choices: [{ ...calories, value: 5, period: null }] });
    expect(which.choices).toEqual([{ label: "Calories: 5 kcal", pick: { part: 0, words: "run 5", metric: "calories" } }]);
    const when = say({ kind: "which_period", metrics: [calories], why: "last_missing", choices: [today] }, which.choices[0].pick);
    expect(when).toMatchObject({ tone: "ask", text: "Which period is Calories for?" });
    expect(when.choices).toEqual([{ label: "1 Dec 2026", pick: { part: 0, words: "run 5", metric: "calories", period: "2026-12-01" } }]);
  });

  it("does not carry a choice made for one value over to another", () => {
    const which = say({ part: 1, kind: "which_metric", choices: [{ ...calories, value: 5, period: null }] }, { part: 0, period: "2026-11-30" });
    expect(which.choices[0].pick).toEqual({ part: 1, words: "run 5", metric: "calories" });
  });

  it("says that nothing was recorded where no button helps", () => {
    for (const p of [
      { kind: "no_match" }, { kind: "which_value", metrics: [calories], why: "no_number" }, { kind: "unclear", metrics: [], why: "unread_words", unread: ["about"] },
      { kind: "which_period", metrics: [calories], why: "no_such_period", choices: [] },
    ]) {
      const answer = say(p);
      expect(answer).toMatchObject({ tone: "stop", choices: [], undo: null });
      expect(answer.text).toContain("Nothing was recorded.");
    }
    expect(say({ kind: "refused", reason: "x", metric: calories, detail: "The period is locked." }).text).toBe("Calories: The period is locked.");
  });
});
