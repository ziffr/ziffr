// Saved analyses over Offered Metrics, the pure parts (GLOSSARY: Offered Metric, Takeaway, Finding; spec 0100 decision 14, ticket 7).
import { describe, expect, it } from "vitest";
import { Refused, creatorOf } from "./actor";
import { entryOf } from "./method-picker";
import { FINDING_OFFERED_REFUSED, assertFindingKeepable, findingRefusal, inputsUsedNote, reduceSlots } from "./offered-saved-analysis";

const moves = entryOf("moves")!.slots; // one single slot and a many-slot of at least one
const matrix = entryOf("matrix")!.slots; // a many-slot of at least three

describe("reduceSlots", () => {
  it("drops the gone inputs and keeps the order of the rest", () => {
    expect(reduceSlots(moves, { metric: [1], drivers: [2, 3, 4] }, new Set([3]))).toEqual({ metric: [1], drivers: [2, 4] });
  });
  it("gives up when the Metric to explain is gone, or a many-slot falls below its minimum", () => {
    expect(reduceSlots(moves, { metric: [1], drivers: [2] }, new Set([1]))).toBeNull();
    expect(reduceSlots(moves, { metric: [1], drivers: [2, 3] }, new Set([2, 3]))).toBeNull();
    expect(reduceSlots(matrix, { metrics: [1, 2, 3] }, new Set([3]))).toBeNull();
    expect(reduceSlots(matrix, { metrics: [1, 2, 3, 4] }, new Set([4]))).toEqual({ metrics: [1, 2, 3] });
  });
});

describe("the words", () => {
  it("says how many inputs were used and names none", () => {
    expect(inputsUsedNote(9, 10)).toBe("9 of 10 inputs used. The others are no longer available.");
  });
  it("refuses a Finding over an offered input in the words of the spec, and only then", () => {
    expect(findingRefusal([{ offered: false }])).toBeNull();
    expect(() => assertFindingKeepable([{ offered: false }, { offered: true }])).toThrow(FINDING_OFFERED_REFUSED);
    expect(() => assertFindingKeepable([{ offered: true }])).toThrow(Refused);
    expect(() => assertFindingKeepable([{ offered: false }])).not.toThrow();
    expect(FINDING_OFFERED_REFUSED).toBe("This uses numbers offered by another Workspace, so it can't be kept as a Finding. Pin the analysis as a Widget instead, or run it again here.");
  });
});

describe("creatorOf", () => {
  it("always marks a key's creator and copies nothing else of the key", () => {
    const made = creatorOf({ personId: "p", workspaceId: "w", role: "member", key: { id: "1", scopes: ["metrics:read"] } });
    expect(made).toEqual({ personId: "p", workspaceId: "w", role: "member", viaKey: true });
  });
});
