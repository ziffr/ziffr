// What a chat says back about a value sent without being asked (capture-words.ts, spec 0077).
import { describe, expect, it } from "vitest";
import type { CapturedPart } from "./capture";
import { CAPTURE_BUTTONS, captureAnswer } from "./capture-words";

const format = (_slug: string, value: number) => `${value} kcal`;
const metric = { slug: "calories", name: "Calories" };
const period = { period: "2026-11-30", label: "30 Nov 2026" };
const at = { part: 0, words: "Calories 900" };

describe("captureAnswer", () => {
  it("says no total to a sender the outcome gives none", () => {
    const part: CapturedPart = { ...at, kind: "recorded", metric, period, value: 900, status: "recorded", total: null, undo: null, detail: "" };
    expect(captureAnswer(part, format)).toEqual({ text: "Recorded: Calories, 30 Nov 2026: 900 kcal.", choices: [], undo: null });
  });

  it("says the new total and what it was before", () => {
    const part: CapturedPart = { ...at, kind: "recorded", metric, period, value: 900, status: "added", total: { before: 100, after: 1000 }, undo: null, detail: "Added." };
    expect(captureAnswer(part, format).text).toBe("Added.\nTotal now: 1000 kcal (before: 100 kcal).");
  });

  it("asks which period without saying that any period has no value", () => {
    const part: CapturedPart = { ...at, kind: "which_period", metrics: [metric], why: "last_missing", choices: [period, { period: "2026-12-01", label: "1 Dec 2026" }] };
    const answer = captureAnswer(part, format);
    expect(answer.text).toBe("Which period is “Calories 900” (Calories) for? Nothing is recorded yet.");
    expect(answer.choices).toEqual([{ label: "30 Nov 2026", metric: "calories", period: "2026-11-30" }, { label: "1 Dec 2026", metric: "calories", period: "2026-12-01" }]);
  });

  it("offers no more than the most choices", () => {
    const choices = Array.from({ length: 12 }, (_, i) => ({ slug: `m${i}`, name: `M${i}`, value: 1, period: null }));
    expect(captureAnswer({ ...at, kind: "which_metric", choices }, format).choices).toHaveLength(CAPTURE_BUTTONS);
  });
});
