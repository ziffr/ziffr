// The pure parts of the analysis adapter for Offered Metrics (spec 0100 ticket 6; GLOSSARY: Offered Metric, Method).
import { describe, expect, it } from "vitest";
import { ENTRIES } from "./method-picker";
import { cutOffered, isOfferedInput, OFFERED_INPUT_REFUSED, offeredRefusal, windowNotes } from "./offered-canvas";
import { OFFERED_WINDOW } from "./offered-limits";

describe("the analysis adapter's rules", () => {
  it("knows an offered input by its reserved key only", () => {
    expect(isOfferedInput({ slug: "offered:7" })).toBe(true);
    expect(isOfferedInput({ slug: "offered-7" })).toBe(false);
  });
  it("lets every Method, what-if included, take an offered input (spec 0100 decision 4, amended 2026-12-10)", () => {
    for (const e of ENTRIES) expect(offeredRefusal(e.id, [{ slug: "revenue" }, { slug: "offered:7" }])).toBeNull();
  });
  it("notes a cut only for an offered input whose history was longer than the window", () => {
    const full = { "offered:1": OFFERED_WINDOW + 1, "offered:2": OFFERED_WINDOW, revenue: 900 };
    const cut = cutOffered([{ slug: "offered:1" }, { slug: "offered:2" }, { slug: "revenue" }], full);
    expect(cut).toBe(1);
    expect(windowNotes(cut)[0]).toContain(`latest ${OFFERED_WINDOW} values only`);
    expect(windowNotes(0)).toEqual([]);
  });
  it("classifies every Method of the picker as taking an offered input or refusing it, so a new Method must be sorted", () => {
    // The refusals are a deny-list: a new Method is allowed by default. Adding one fails here until it is listed on one side.
    const allowed = ["forecast", "reach-target", "correlation", "matrix", "rank", "partial", "lag", "moves", "needs", "after-date", "change-point", "bridge", "usual", "top-share", "pareto", "what-if"];
    const refused: string[] = []; // none: what-if keeps its assumptions in the run, not in the Offer
    expect(Object.keys(OFFERED_INPUT_REFUSED).sort()).toEqual([...refused].sort());
    expect(ENTRIES.map((e) => e.id).sort()).toEqual([...allowed, ...refused].sort());
  });
});
