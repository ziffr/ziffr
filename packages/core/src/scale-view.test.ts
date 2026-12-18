import { describe, expect, it } from "vitest";
import { MANY_STEPS, scaleView, stepWords } from "./scale-view";
import { SCALE_PRESETS } from "./rating-presets";
import { PRESET_MEANINGS } from "./rating-meanings";

describe("scaleView", () => {
  it("gives the status preset its Steps worst to best with tone and meaning", () => {
    const v = scaleView(SCALE_PRESETS["1-4-status"].steps, "higher");
    expect(v.steps.map((s) => [s.label, s.tone])).toEqual([["Off track", "bad"], ["At risk", "middling"], ["On track", "good"], ["Done", "good"]]);
    expect(v.steps[1].meaning).toBe("Could slip; needs attention soon");
    expect(v.ends).toEqual({ worst: "Off track", best: "Done" });
    expect(v.direction).toEqual({ from: "Worse", to: "Better" });
    expect(v.many).toBe(false);
    expect(v.notApplicable).toBeNull();
  });
  it("keeps Not applicable apart with the reserved number, from either shape", () => {
    expect(scaleView(SCALE_PRESETS["yes-maybe-no"].steps, "higher").notApplicable).toEqual({ label: "Not applicable", value: -1 });
    const v = scaleView([{ label: "No", value: 1 }, { label: "Maybe", value: 2 }, { label: "Yes", value: 3 }, { label: "Not applicable", value: -1 }], "higher");
    expect(v.notApplicable).toEqual({ label: "Not applicable", value: -1 });
    expect(v.steps).toHaveLength(3);
    expect(v.steps[2].meaning).toBe("The case");
  });
  it("is many above six Steps and names only the two ends of 1 to 10", () => {
    const v = scaleView(SCALE_PRESETS["1-10"].steps, "higher");
    expect(v.many).toBe(true);
    expect(v.steps).toHaveLength(MANY_STEPS + 4);
    expect(v.ends).toEqual({ worst: "Not at all", best: "Completely" });
    expect(v.direction).toEqual({ from: "Not at all", to: "Completely" });
    expect(v.steps.every((s) => s.meaning === null)).toBe(true);
    expect(stepWords(v, v.steps[6])).toBe("7 of 10");
  });
  it("runs worst to best when lower is better, without meanings that would read backwards", () => {
    const v = scaleView(SCALE_PRESETS["1-5"].steps, "lower");
    expect(v.steps.map((s) => s.value)).toEqual([5, 4, 3, 2, 1]);
    expect(v.steps[0].tone).toBe("bad");
    expect(v.steps.every((s) => s.meaning === null)).toBe(true);
  });
  it("shows a custom Scale by its labels, neutral for a target Polarity", () => {
    const v = scaleView([{ label: "Cold", value: 1 }, { label: "Warm", value: 2 }], "target");
    expect(v.steps.map((s) => [s.label, s.tone, s.meaning])).toEqual([["Cold", "neutral", null], ["Warm", "neutral", null]]);
    expect(v.direction).toEqual({ from: "Lower", to: "Higher" });
    expect(stepWords(v, v.steps[0])).toBe("Cold");
  });
  it("uses a long custom Scale's own labels and reads rubbish as empty", () => {
    const long = Array.from({ length: 8 }, (_, i) => ({ label: `L${i}`, value: i }));
    const v = scaleView(long, "higher");
    expect(v.ends).toEqual({ worst: "L0", best: "L7" });
    expect(stepWords(v, v.steps[1])).toBe("L1");
    expect(scaleView("x", "higher")).toMatchObject({ steps: [], ends: { worst: "", best: "" }, many: false });
    expect(scaleView([{ label: 1 }, null, { label: "a", value: NaN }], "higher").steps).toEqual([]);
  });
  it("ships a meaning for every Step of every preset that has them", () => {
    for (const [id, p] of Object.entries(SCALE_PRESETS)) {
      const m = PRESET_MEANINGS[id as keyof typeof SCALE_PRESETS];
      for (const s of p.steps) if (s.value !== null && !m.ends) expect(m.steps?.[s.value], `${id} ${s.label}`).toBeTruthy();
    }
  });
});
