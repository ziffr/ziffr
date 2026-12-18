// A Rating in a Metric file (GLOSSARY: Rating, Scale; spec 0122, #3236): ziffr.metric/4 carries kind and Scale; an older Ziffr refuses it.
import { describe, expect, it } from "vitest";
import { checkMetricFile } from "./metric-file";

const base = { format: "ziffr.metric/4", name: "Mood", period: "week", aggregation: "last", polarity: "higher", kind: "rating", submissionRule: "overwrite" };
const steps = [{ label: "Low", value: 1 }, { label: "High", value: 2 }, { label: "Not applicable", value: null }];
const check = (o: object) => checkMetricFile(JSON.stringify({ ...base, ...o }));

describe("a Rating in a Metric file", () => {
  it("reads a Rating with a Scale", () => expect(check({ scale: steps })).toMatchObject({ ok: true }));
  it("refuses a Rating without a Scale, and a Scale without a Rating", () => {
    expect(check({}).ok).toBe(false);
    expect(check({ kind: "number", scale: steps }).ok).toBe(false);
  });
  it("refuses a bad Scale", () => {
    expect(check({ scale: [{ label: "A", value: 1 }] }).ok).toBe(false);
    expect(check({ scale: [{ label: "A", value: 2 }, { label: "B", value: 1 }] }).ok).toBe(false);
    expect(check({ scale: [{ label: "A", value: 1 }, { label: "a", value: 2 }] }).ok).toBe(false);
    expect(check({ scale: [{ label: "A", value: null }, { label: "B", value: null }] }).ok).toBe(false);
    expect(check({ scale: [{ label: "A", value: 5000 }, { label: "B", value: 5001 }] }).ok).toBe(false);
    expect(check({ scale: steps, submissionRule: "add" }).ok).toBe(false);
  });
  it("keeps a Rating's Target a Step of its Scale, in the bound its Polarity fits (Targets for Ratings)", () => {
    expect(check({ scale: steps, targetMin: 2 })).toMatchObject({ ok: true });
    expect(check({ scale: steps, polarity: "lower", targetMax: 1 })).toMatchObject({ ok: true });
    expect(check({ scale: steps, targetMin: 1.5 }).ok).toBe(false); // not a Step
    expect(check({ scale: steps, targetMin: -1 }).ok).toBe(false); // Not applicable is never the Target
    expect(check({ scale: steps, targetMax: 2 }).ok).toBe(false); // higher takes targetMin
    expect(check({ scale: steps, polarity: "lower", targetMin: 1 }).ok).toBe(false);
    expect(check({ scale: steps, polarity: "target", targetMin: 1 }).ok).toBe(false);
  });
  it("is refused by the format before /4 with its own words", () => {
    const r = check({ format: "ziffr.metric/9", scale: steps });
    expect(r.ok).toBe(false);
    const old = checkMetricFile(JSON.stringify({ ...base, format: "ziffr.metric/3", scale: steps }));
    expect(old.ok).toBe(false);
  });
});

describe("a Rating in a Pack", () => {
  it("is refused: the catalog holds no kind or Scale, so it would arrive as a Number", async () => {
    const { checkPackValue } = await import("./pack");
    const text = JSON.stringify({ format: "ziffr.pack/1", id: "ziffr/r", name: "R", version: "1.0.0", summary: "S", author: { name: "A" }, license: "MIT", contents: { metrics: [{ key: "mood", metric: { ...base, scale: steps } }] } });
    const r = checkPackValue(JSON.parse(text));
    expect(r.ok ? "" : JSON.stringify(r.problems)).toMatch(/A Rating cannot be part of a Pack/);
  });
});
