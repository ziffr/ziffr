import { describe, expect, it } from "vitest";
import { cleanExportSelection, parseExportSelection, SELECTION_MAX_IDS, SelectionProblem } from "./workspace-export-selection";

describe("the selection of a Workspace Export", () => {
  it("means everything when there is none", () => {
    expect(cleanExportSelection(undefined)).toBeUndefined();
    expect(parseExportSelection("")).toBeUndefined();
    expect(parseExportSelection(undefined)).toBeUndefined();
  });
  it("keeps the lists it is given, without repeats, and leaves absent kinds absent", () => {
    expect(cleanExportSelection({ metrics: [3, 3, 1], dashboards: [] })).toEqual({ metrics: [3, 1], dashboards: [] });
    expect(parseExportSelection('{"decks":[7]}')).toEqual({ decks: [7] });
  });
  it("refuses a wrong shape, an unknown kind, a bad id and too many ids", () => {
    for (const bad of [[], "x", { metrics: "1" }, { metrics: [0] }, { metrics: [-1] }, { metrics: [1.5] }, { metrics: ["1"] }, { metrics: [1e300] }, { people: [1] }, { metrics: Array.from({ length: SELECTION_MAX_IDS + 1 }, (_, i) => i + 1) }]) {
      expect(() => cleanExportSelection(bad)).toThrow(SelectionProblem);
    }
    expect(() => parseExportSelection("{not json")).toThrow(SelectionProblem);
    expect(() => parseExportSelection("x".repeat(300_000))).toThrow(SelectionProblem);
  });
});
