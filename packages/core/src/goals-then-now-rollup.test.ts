// The pure part of Then and now (spec 0124 section 7): what is one Scale, which quarter column an answer lands in, and what is left out in words.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SCALE_PRESETS } from "./rating-presets";
import { isThenNowKey, rollUpThenNow, thenNowScaleKey } from "./goals-then-now-rollup";

const scale = SCALE_PRESETS["1-4-status"].steps;
const rating = (id: number, name: string, extra: Record<string, unknown> = {}) => ({ id, slug: `r${id}`, name, polarity: "higher" as const, scale, ...extra });
const key = thenNowScaleKey(scale, "higher")!;
const Q = "2026-10-01";

describe("thenNowScaleKey", () => {
  it("is the same only for identical Steps and Polarity, and is opaque: 16 hex characters that hold no Step word", () => {
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(isThenNowKey(key)).toBe(true);
    for (const bad of [null, 3, "x", "", `${key}0`, key.toUpperCase(), "[]", "x".repeat(5000)]) expect(isThenNowKey(bad)).toBe(false);
    for (const step of scale) expect(key.toLowerCase()).not.toContain(step.label.toLowerCase());
    expect(thenNowScaleKey(scale, "higher")).toBe(thenNowScaleKey([...scale].reverse(), "higher"));
    expect(thenNowScaleKey(scale, "lower")).not.toBe(key);
    expect(thenNowScaleKey(scale.map((s) => ({ ...s, label: `${s.label}!` })), "higher")).not.toBe(key);
    expect(thenNowScaleKey([{ label: "Only", value: 1 }], "higher")).toBeNull();
  });
  it("is the first 16 hex characters of a SHA-256 of the canonical Steps (the same in the browser and on the server)", () => {
    const canon = JSON.stringify(["higher", scale.map((s) => [s.label, s.value])]);
    expect(key).toBe(createHash("sha256").update(canon).digest("hex").slice(0, 16));
    const odd = [{ label: "Très bien ✓", value: 1 }, { label: "x".repeat(300), value: 2 }];
    expect(thenNowScaleKey(odd, "lower")).toBe(createHash("sha256").update(JSON.stringify(["lower", odd.map((s) => [s.label, s.value])])).digest("hex").slice(0, 16));
  });
});

describe("rollUpThenNow", () => {
  it("draws the latest answer on or before the quarter start against the latest answer, and never draws another Scale", () => {
    const answers = { r1: [{ period: "2026-09-30", value: 1 }, { period: "2026-10-01", value: 2 }, { period: "2026-12-01", value: 4 }], r2: [{ period: "2026-09-01", value: 1 }, { period: "2026-12-01", value: 3 }] };
    const facts = rollUpThenNow([rating(1, "Launch"), rating(2, "Other scale", { scale: SCALE_PRESETS["1-5"].steps })], answers, key, Q);
    expect(facts.drawn).toEqual([expect.objectContaining({ name: "Launch", from: { value: 2, words: "At risk" }, to: { value: 4, words: "Done" }, tone: "good", startedLater: false })]);
    expect(facts.leftOut).toEqual([]);
  });
  it("says why a Goal is not drawn: no answer, one answer, nothing new, Not applicable at either end", () => {
    const answers = {
      r2: [{ period: "2026-12-01", value: 3 }], r3: [{ period: "2026-09-01", value: 3 }], r4: [{ period: "2026-09-01", value: -1 }, { period: "2026-12-01", value: 3 }], r5: [{ period: "2026-09-01", value: 3 }, { period: "2026-12-01", value: -1 }],
    };
    const facts = rollUpThenNow([1, 2, 3, 4, 5].map((i) => rating(i, `G${i}`)), answers, key, Q);
    expect(facts.drawn).toEqual([]);
    expect(facts.leftOut.map((r) => r.words)).toEqual(["No check-in yet.", "Only one answer so far.", "No new answer since the quarter began.", "Not applicable at the start of the quarter.", "Not applicable now."]);
  });
  it("lists the Goals above the cap as a number, by name", () => {
    const facts = rollUpThenNow([rating(1, "B"), rating(2, "A"), rating(3, "C")], {}, key, Q, 2);
    expect(facts.leftOut.map((r) => r.name)).toEqual(["A", "B"]);
    expect(facts.more).toBe(1);
  });
});
