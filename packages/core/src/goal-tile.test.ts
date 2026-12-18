// The Goal tile's pure rules (spec 0122): tone from Step position and Polarity, first sentence, Not applicable left out.
import { describe, expect, it } from "vitest";
import { firstSentence, goalTileFacts, stepTone, type GoalTone } from "./goal-tile";
import { SCALE_PRESETS, type ScalePresetId } from "./rating-presets";

const scale = [{ label: "Off", value: 1 }, { label: "Mid", value: 2 }, { label: "On", value: 3 }, { label: "NA", value: null }];

describe("goal tile rules", () => {
  it("grades Steps by Polarity", () => {
    expect([1, 2, 3].map((v) => stepTone(scale, v, "higher"))).toEqual(["bad", "middling", "good"]);
    expect([1, 2, 3].map((v) => stepTone(scale, v, "lower"))).toEqual(["good", "middling", "bad"]);
    expect(stepTone(scale, 3, "target")).toBe("neutral");
    expect(stepTone(scale, 9, "higher")).toBe("neutral");
  });
  const tones = (steps: readonly { label: string; value: number | null }[], polarity: string) => steps.filter((s) => s.value !== null).map((s) => stepTone(steps, s.value as number, polarity));
  const custom = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `Level ${String.fromCharCode(65 + i)}`, value: i + 1 }));
  const [B, M, G]: GoalTone[] = ["bad", "middling", "good"];
  it("gives each preset Scale the tones its words call for (higher is better)", () => {
    const want: Record<ScalePresetId, GoalTone[]> = {
      "1-4-status": [B, M, G, G], // Off track, At risk, On track, Done
      "1-5": [B, B, M, G, G],
      "1-4": [B, M, G, G],
      "1-10": [B, B, B, M, M, M, M, G, G, G],
      "yes-maybe-no": [B, M, G],
      "yes-no": [B, G],
    };
    for (const id of Object.keys(want) as ScalePresetId[]) expect(tones(SCALE_PRESETS[id].steps, "higher"), id).toEqual(want[id]);
  });
  it("turns every preset round where lower is better", () => {
    for (const id of Object.keys(SCALE_PRESETS) as ScalePresetId[]) expect(tones(SCALE_PRESETS[id].steps, "lower"), id).toEqual(tones(SCALE_PRESETS[id].steps, "higher").reverse());
  });
  it("counts At risk as middling, not bad", () => {
    expect(stepTone(SCALE_PRESETS["1-4-status"].steps, 2, "higher")).toBe("middling");
    expect(stepTone(SCALE_PRESETS["1-4-status"].steps, 4, "higher")).toBe("good");
  });
  it("tones a custom Scale by place: the bottom 30% bad, the top 30% good, the middle middling", () => {
    expect(tones(custom(2), "higher")).toEqual([B, G]);
    expect(tones(custom(3), "higher")).toEqual([B, M, G]);
    expect(tones(custom(4), "higher")).toEqual([B, M, M, G]);
    expect(tones(custom(5), "higher")).toEqual([B, B, M, G, G]);
    expect(tones(custom(7), "higher")).toEqual([B, B, M, M, M, G, G]);
    for (const n of [2, 3, 4, 5, 7]) expect(tones(custom(n), "lower")).toEqual(tones(custom(n), "higher").reverse());
  });
  it("has no tone for target, one Step, a missing number or Not applicable", () => {
    expect(tones(custom(5), "target")).toEqual(["neutral", "neutral", "neutral", "neutral", "neutral"]);
    expect(stepTone(custom(1), 1, "higher")).toBe("neutral");
    expect(stepTone(SCALE_PRESETS["1-5"].steps, -1, "higher")).toBe("neutral");
    expect(stepTone(SCALE_PRESETS["yes-maybe-no"].steps, -1, "higher")).toBe("neutral");
    expect(stepTone("nonsense", 1, "higher")).toBe("neutral");
  });
  it("takes the first sentence, cut short", () => {
    expect(firstSentence("  Fine.  Then more. ")).toBe("Fine.");
    expect(firstSentence("")).toBeNull();
    expect(firstSentence("a".repeat(200), 120)).toHaveLength(120);
    expect(firstSentence("x".repeat(500))!.length).toBeLessThanOrEqual(140);
  });
  it("leaves Not applicable out of the latest Step and the trend", () => {
    const f = goalTileFacts({ scale, polarity: "higher" }, [{ period: "a", value: 1 }, { period: "b", value: 3 }, { period: "c", value: -1 }]);
    expect(f.label).toBe("On");
    expect(f.trend.map((t) => t.period)).toEqual(["a", "b"]);
  });
});
