// The cut of a Metric before it leaves the Workspace (GLOSSARY: View Link, Guest, Allowed range; #2594).
import { describe, expect, it } from "vitest";
import { insideOnly } from "./outsider-cut";

describe("insideOnly", () => {
  it("leaves out the description, the calculation note and the allowed range, and keeps the rest", () => {
    const cut = insideOnly({ id: 1, name: "Score", description: "d", calculation_note: "n", allowed_min: 1, allowed_max: 5, target_min: 3 });
    expect(cut).toEqual({ id: 1, name: "Score", description: "", calculation_note: "", target_min: 3 });
    expect("allowed_min" in cut).toBe(false);
  });
  it("adds nothing to a Metric that has no range", () => {
    expect(insideOnly({ id: 2, description: "d" })).toEqual({ id: 2, description: "", calculation_note: "" });
  });
});
