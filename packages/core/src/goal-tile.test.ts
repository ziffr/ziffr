// The Goal tile's pure rules (spec 0122): tone from Step position and Polarity, first sentence, Not applicable left out.
import { describe, expect, it } from "vitest";
import { firstSentence, goalTileFacts, stepTone } from "./goal-tile";

const scale = [{ label: "Off", value: 1 }, { label: "Mid", value: 2 }, { label: "On", value: 3 }, { label: "NA", value: null }];

describe("goal tile rules", () => {
  it("grades Steps by Polarity", () => {
    expect([1, 2, 3].map((v) => stepTone(scale, v, "higher"))).toEqual(["bad", "middling", "good"]);
    expect([1, 2, 3].map((v) => stepTone(scale, v, "lower"))).toEqual(["good", "middling", "bad"]);
    expect(stepTone(scale, 3, "target")).toBe("neutral");
    expect(stepTone(scale, 9, "higher")).toBe("neutral");
  });
  it("takes the first sentence, cut short", () => {
    expect(firstSentence("  Fine.  Then more. ")).toBe("Fine.");
    expect(firstSentence("")).toBeNull();
    expect(firstSentence("x".repeat(500))!.length).toBeLessThanOrEqual(140);
  });
  it("leaves Not applicable out of the latest Step and the trend", () => {
    const f = goalTileFacts({ scale, polarity: "higher" }, [{ period: "a", value: 1 }, { period: "b", value: 3 }, { period: "c", value: -1 }]);
    expect(f.label).toBe("On");
    expect(f.trend.map((t) => t.period)).toEqual(["a", "b"]);
  });
});
