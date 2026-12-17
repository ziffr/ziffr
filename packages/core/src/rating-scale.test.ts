import { describe, expect, it } from "vitest";
import { Refused } from "./actor";
import { SCALE_PRESETS, nearestStep, readScale, scaleFromChoice, scaleOf, stepLabel, stepOfNumber, stepsInWords, takesValue, type Scale } from "./rating-scale";

const steps = (...labels: string[]) => labels.map((label, i) => ({ label, value: i + 1 }));

describe("readScale", () => {
  it("accepts every preset Scale as it is", () => {
    for (const p of Object.values(SCALE_PRESETS)) expect(readScale(p.steps)).toEqual(p.steps);
  });
  it("cleans labels to plain text and keeps markup as text", () => {
    expect(readScale([{ label: "  Off\ntrack\u0007 ", value: 1 }, { label: "<b>On</b>", value: 2 }])).toEqual([{ label: "Off track", value: 1 }, { label: "<b>On</b>", value: 2 }]);
  });
  it.each([
    ["not a list", "x"], ["one Step", steps("a")], ["13 Steps", steps(..."abcdefghijklm".split(""))],
    ["empty label", [{ label: " ", value: 1 }, { label: "b", value: 2 }]],
    ["long label", [{ label: "x".repeat(41), value: 1 }, { label: "b", value: 2 }]],
    ["same label twice", [{ label: "Yes", value: 1 }, { label: "yes", value: 2 }]],
    ["numbers not rising", [{ label: "a", value: 2 }, { label: "b", value: 2 }]],
    ["number too large", [{ label: "a", value: 1 }, { label: "b", value: 1001 }]],
    ["number not finite", [{ label: "a", value: 1 }, { label: "b", value: Infinity }]],
    ["number as text", [{ label: "a", value: 1 }, { label: "b", value: "2" }]],
    ["two without number", [{ label: "a", value: 1 }, { label: "b", value: 2 }, { label: "c", value: null }, { label: "d", value: null }]],
    ["one numbered Step", [{ label: "a", value: 1 }, { label: "b", value: null }]],
    ["a Step that is not an object", [1, 2]],
  ])("refuses %s", (_n, input) => { expect(() => readScale(input)).toThrow(Refused); });
});

describe("scaleFromChoice and reading", () => {
  it("takes a preset or a custom list and refuses anything else", () => {
    expect(scaleFromChoice("1-5", undefined)).toHaveLength(5);
    expect(scaleFromChoice("custom", steps("Low", "High"))).toHaveLength(2);
    expect(() => scaleFromChoice("__proto__", undefined)).toThrow(Refused);
    expect(() => scaleFromChoice("constructor", undefined)).toThrow(Refused);
  });
  it("reads a stored Scale back, or none", () => {
    expect(scaleOf(null)).toBeNull();
    expect(scaleOf([{ label: "a", value: 1 }])).toBeNull();
    expect(scaleOf(SCALE_PRESETS["yes-no"].steps)).toHaveLength(2);
  });
  it("finds the Step of a number and words the choices", () => {
    const s = SCALE_PRESETS["yes-maybe-no"].steps.map((x) => ({ ...x }));
    expect(stepOfNumber(s, 3)?.label).toBe("Yes");
    expect(stepOfNumber(s, 2.5)).toBeNull();
    expect(stepLabel(s, 1)).toBe("No");
    expect(stepsInWords(s)).toBe("1 (No), 2 (Maybe), 3 (Yes), -1 (Not applicable)");
    // -1 is the recorded Not applicable, only for a Scale that has the Step, and it reads as that Step's label.
    expect(takesValue(s, -1)).toBe(true);
    expect(takesValue(SCALE_PRESETS["yes-no"].steps as unknown as Scale, -1)).toBe(false);
    expect(stepLabel(s, -1)).toBe("Not applicable");
    expect(() => readScale([{ label: "Low", value: -1 }, { label: "High", value: 2 }])).toThrow(/never negative/);
  });
  it("takes the lower Step on a tie", () => {
    const s = SCALE_PRESETS["1-4-status"].steps.map((x) => ({ ...x }));
    expect(nearestStep(s, 3.5)?.label).toBe("On track");
    expect(nearestStep(s, 3.6)?.label).toBe("Done");
  });
});
