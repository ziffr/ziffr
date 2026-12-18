// A Rating's Target Step (GLOSSARY: Rating, Scale, Step, Target Range; spec 0122, Targets for Ratings): how it is read, worded and judged, and what a Metric may store.
import { describe, expect, it } from "vitest";
import { judgeRatingTarget, ratingTargetColumns, ratingTargetSentence, ratingTargetStep, ratingTargetWords, RATING_TARGET_VERDICT_TONE, RATING_TARGET_VERDICT_WORDS } from "./rating-target";
import { ratingTargetRefusal } from "./rating-scale";

const STATUS = [{ label: "Off track", value: 1 }, { label: "At risk", value: 2 }, { label: "On track", value: 3 }, { label: "Done", value: 4 }, { label: "Not applicable", value: null }];
const higher = { scale: STATUS, polarity: "higher", target_min: 3, target_max: null };
const lower = { scale: STATUS, polarity: "lower", target_min: null, target_max: 2 };

describe("a Rating's target Step", () => {
  it("is target_min when higher is better and target_max when lower is", () => {
    expect(ratingTargetStep(higher)).toBe(3);
    expect(ratingTargetStep(lower)).toBe(2);
    expect(ratingTargetStep({ ...higher, target_min: null })).toBeNull();
    expect(ratingTargetStep({ ...higher, polarity: "target" })).toBeNull();
  });
  it("is worded with the Step's own label", () => {
    expect(ratingTargetWords(higher)).toBe("On track or better");
    expect(ratingTargetWords(lower)).toBe("At risk or lower");
    expect(ratingTargetSentence(higher)).toBe("Target: On track or better");
    expect(ratingTargetWords({ ...higher, target_min: null })).toBeNull();
  });
  it("is judged met or below, in words and tone", () => {
    expect(judgeRatingTarget(higher, 3)).toBe("met");
    expect(judgeRatingTarget(higher, 4)).toBe("met");
    expect(judgeRatingTarget(higher, 2)).toBe("below");
    expect(judgeRatingTarget(lower, 2)).toBe("met");
    expect(judgeRatingTarget(lower, 1)).toBe("met");
    expect(judgeRatingTarget(lower, 3)).toBe("below");
    expect(RATING_TARGET_VERDICT_WORDS).toEqual({ met: "Target met", below: "Below target" });
    expect(RATING_TARGET_VERDICT_TONE).toEqual({ met: "good", below: "bad" });
  });
  it("never judges Not applicable, no check-in, no target or a value that is not a Step", () => {
    expect(judgeRatingTarget(higher, -1)).toBeNull();
    expect(judgeRatingTarget(higher, undefined)).toBeNull();
    expect(judgeRatingTarget({ ...higher, target_min: null }, 3)).toBeNull();
    expect(judgeRatingTarget(higher, 3.5)).toBeNull();
  });
  it("works on a custom Scale", () => {
    const m = { scale: [{ label: "Bad", value: 10 }, { label: "Fine", value: 20 }, { label: "Great", value: 30 }], polarity: "higher", target_min: 20, target_max: null };
    expect(judgeRatingTarget(m, 30)).toBe("met");
    expect(judgeRatingTarget(m, 10)).toBe("below");
  });
  it("is stored in the one bound the Polarity fits, the other cleared", () => {
    expect(ratingTargetColumns("higher", 3)).toEqual({ targetMin: 3, targetMax: null });
    expect(ratingTargetColumns("lower", 2)).toEqual({ targetMin: null, targetMax: 2 });
    expect(ratingTargetColumns("higher", null)).toEqual({ targetMin: null, targetMax: null });
  });
});

describe("what a Rating may store as its Target", () => {
  it("accepts none, and a numbered Step in the right bound", () => {
    expect(ratingTargetRefusal(STATUS, "higher", null, null)).toBeNull();
    expect(ratingTargetRefusal(STATUS, "higher", 3, null)).toBeNull();
    expect(ratingTargetRefusal(STATUS, "lower", null, 2)).toBeNull();
  });
  it("refuses Not applicable, a number that is no Step, the wrong bound and a range Polarity", () => {
    expect(ratingTargetRefusal(STATUS, "higher", -1, null)).toMatch(/\S/);
    expect(ratingTargetRefusal(STATUS, "higher", 2.5, null)).toMatch(/\S/);
    expect(ratingTargetRefusal(STATUS, "higher", null, 3)).toMatch(/\S/);
    expect(ratingTargetRefusal(STATUS, "lower", 3, null)).toMatch(/\S/);
    expect(ratingTargetRefusal(STATUS, "target", 3, null)).toMatch(/closer to target/);
  });
});
