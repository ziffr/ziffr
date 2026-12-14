// A pinned analysis, the pure parts (GLOSSARY: Pinned Analysis, Takeaway, Offered Metric; spec 0100 ticket 7b): the recipe is read with its
// limits, and the result is worked out again over what the viewer was given, from own and offered inputs alike.
import { describe, expect, it } from "vitest";
import { ENTRIES } from "./method-picker";
import { MOST_PINNED_INPUTS, readPinned, readRecipe, recipeMetricIds, recipeName, standingRecipe } from "./pinned-analysis";
import { NOT_AVAILABLE_SAVED } from "./offered-saved-analysis";
import { OFFERED_WINDOW } from "./offered-limits";
import { metric } from "./test/fixtures";
import type { CanvasData, Point } from "./types";

const month = (i: number) => `${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`;
const at = (vs: number[]): Point[] => vs.map((value, i) => ({ period: month(i), value }));
const wobble = (n: number, k: number) => Array.from({ length: n }, (_, i) => Math.round((100 + ((i * 37 + k * 11) % 23) * 3 + Math.sin(i * k) * 9 + i * 0.5) * 100) / 100);
const own = metric({ id: 1, slug: "revenue", name: "Revenue" });
// An Offered Metric as the overlay lays it over the data: the key as its slug, its id the one in its source.
const offered = metric({ id: 900, slug: "offered:900", name: "Visits" });
const data = (over: Partial<CanvasData> = {}, series: Record<string, Point[]> = { revenue: at(wobble(36, 3)), "offered:900": at(wobble(36, 5)) }): CanvasData =>
  ({ viewer: "p", metrics: [own, offered], series, targets: {}, projections: {}, breakdowns: {}, numberStyle: "1,234.5", yearStart: 1, ...over }) as unknown as CanvasData;
const usual = { entry: "usual", slots: { metric: [900] }, settings: {} };

describe("readRecipe", () => {
  it("keeps a known Method with its Slots and settings, and nothing else", () => {
    expect(readRecipe({ ...usual, extra: "x" })).toEqual(usual);
    expect(recipeMetricIds(readRecipe({ entry: "correlation", slots: { first: [1], second: [900] }, settings: {} })!)).toEqual([1, 900]);
  });
  it("refuses what is not a recipe: an unknown Method, a Slot it has not got, too few Metrics, too many inputs, a non-object", () => {
    for (const bad of [null, "x", [], { entry: "nope", slots: {}, settings: {} }, { entry: "usual", slots: { other: [1] }, settings: {} }, { entry: "usual", slots: { metric: [] }, settings: {} }, { entry: "usual", slots: { metric: [1, 2] }, settings: {} }]) expect(readRecipe(bad)).toBeNull();
    const many = Array.from({ length: MOST_PINNED_INPUTS + 1 }, (_, i) => i + 1);
    expect(readRecipe({ entry: "matrix", slots: { metrics: many }, settings: {} })).toBeNull();
  });
});

describe("readPinned", () => {
  it("works out an own, an offered and a mixed run from the same data, for every Method that takes them", () => {
    const run = (r: unknown) => readPinned(data(), readRecipe(r)!, new Set());
    expect(run(usual).ok).toBe(true);
    expect(run({ entry: "usual", slots: { metric: [1] }, settings: {} }).ok).toBe(true);
    expect(run({ entry: "correlation", slots: { first: [1], second: [900] }, settings: {} }).ok).toBe(true);
    expect(ENTRIES.length).toBeGreaterThan(10);
  });
  it("is not available, in one set of words, when an input is not in the data, whatever the reason", () => {
    const gone = readPinned(data({ metrics: [own] }), readRecipe({ entry: "correlation", slots: { first: [1], second: [900] }, settings: {} })!, new Set());
    expect(gone).toEqual({ ok: false, message: NOT_AVAILABLE_SAVED });
    // Only an Offer that ended and that the viewer was told about may drop out; a gone input not on that list voids the result.
    const noted = readPinned(data({ metrics: [own] }), readRecipe({ entry: "correlation", slots: { first: [1], second: [900] }, settings: {} })!, new Set([900]));
    expect(noted.ok).toBe(false); // a correlation needs both: nothing left to use
  });
  it("uses the inputs that remain and says how many, where the Method can do with fewer", () => {
    const d = data({ metrics: [own, offered, metric({ id: 3, slug: "price", name: "Price" })] }, { revenue: at(wobble(36, 3)), "offered:900": at(wobble(36, 5)), price: at(wobble(36, 7)) });
    const recipe = readRecipe({ entry: "matrix", slots: { metrics: [1, 900, 3, 77] }, settings: {} })!;
    expect(readPinned(d, recipe, new Set()).ok).toBe(false); // 77 is simply not there: no smaller result
    const r = readPinned(d, recipe, new Set([77]));
    expect(r.ok && r.takeaway.notes.join(" ")).toContain("3 of 4 inputs used");
  });
  it("notes a cut where an offered series fills the window", () => {
    const long = { revenue: at(wobble(36, 3)), "offered:900": at(wobble(OFFERED_WINDOW, 5)) };
    const r = readPinned(data({}, long), readRecipe(usual)!, new Set());
    expect(r.ok && r.takeaway.notes.join(" ")).toContain(`latest ${OFFERED_WINDOW} values only`);
    const short = readPinned(data(), readRecipe(usual)!, new Set());
    expect(short.ok && short.takeaway.notes.join(" ")).not.toContain("values only");
  });
});

describe("a pinned standing", () => {
  const ok = { entry: "standing", slots: { peers: [4, 5, 6] }, settings: {} };
  it("keeps 3 to 50 distinct whole ids and at most the day, and drops anything else", () => {
    expect(readRecipe({ ...ok, extra: 1 })).toEqual(ok);
    expect(readRecipe({ ...ok, settings: { on: "2026-05-14", junk: 1 } })).toEqual({ ...ok, settings: { on: "2026-05-14" } });
    for (const bad of [{ ...ok, slots: { peers: [4, 5] } }, { ...ok, slots: { peers: [4, 4, 5] } }, { ...ok, slots: { peers: [4, 5, 1.5] } }, { ...ok, slots: { peers: [4, 5, "6"] } }, { ...ok, slots: { peers: Array.from({ length: 51 }, (_, i) => i + 1) } }, { ...ok, slots: {} }, { ...ok, settings: { on: "2026-02-30" } }, { ...ok, settings: [] }]) expect(readRecipe(bad)).toBeNull();
    expect(readRecipe({ ...ok, slots: { peers: Array.from({ length: 50 }, (_, i) => i + 1) } })).not.toBeNull();
  });
  it("is made by standingRecipe, names its Metrics for the checks, says the generic question and is never worked out in the browser", () => {
    expect(standingRecipe([4, 5, 6], null)).toEqual(ok);
    expect(recipeMetricIds(standingRecipe([4, 5, 6], "2026-05-14"))).toEqual([4, 5, 6]);
    expect(recipeName(ok as never)).toBe("Where does each stand?");
    expect(readPinned({ metrics: [], series: {} } as never, ok as never, new Set())).toEqual({ ok: false, message: "Not available" });
  });
});
