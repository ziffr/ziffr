// The pure parts of the analysis adapter for Offered Metrics (spec 0100 ticket 6; GLOSSARY: Offered Metric, Method).
import { describe, expect, it } from "vitest";
import { cutOffered, isOfferedInput, offeredRefusal, windowNotes } from "./offered-canvas";
import { OFFERED_WINDOW } from "./offered-limits";

describe("the analysis adapter's rules", () => {
  it("knows an offered input by its reserved key only", () => {
    expect(isOfferedInput({ slug: "offered:7" })).toBe(true);
    expect(isOfferedInput({ slug: "offered-7" })).toBe(false);
  });
  it("refuses what-if for an offered input in words that name nothing, and lets every other Method and own Metrics through", () => {
    const words = offeredRefusal("what-if", [{ slug: "revenue" }, { slug: "offered:7" }]);
    expect(words).toMatch(/assumptions of its own/);
    expect(words).not.toMatch(/\d|offered:/);
    expect(offeredRefusal("what-if", [{ slug: "revenue" }])).toBeNull();
    for (const e of ["forecast", "correlation", "rank", "usual", "moves", "matrix"]) expect(offeredRefusal(e, [{ slug: "offered:7" }])).toBeNull();
  });
  it("notes a cut only for an offered input whose history was longer than the window", () => {
    const full = { "offered:1": OFFERED_WINDOW + 1, "offered:2": OFFERED_WINDOW, revenue: 900 };
    const cut = cutOffered([{ slug: "offered:1" }, { slug: "offered:2" }, { slug: "revenue" }], full);
    expect(cut).toBe(1);
    expect(windowNotes(cut)[0]).toContain(`latest ${OFFERED_WINDOW} values only`);
    expect(windowNotes(0)).toEqual([]);
  });
});
