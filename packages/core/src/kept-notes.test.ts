// The period rule every copy's Value Notes go through (kept-notes.ts).
import { describe, expect, it } from "vitest";
import { notesInSeries } from "./kept-notes";

const note = { id: 1, words: "w", author: "a", correctedBy: null, at: "", addedLater: false, writtenWhenItShowed: null };

describe("notesInSeries", () => {
  it("drops the notes of periods and Metrics a copy no longer shows", () => {
    const data = { metrics: [{ id: 1, slug: "a" }], series: { a: [{ period: "2026-10-01", value: 1 }] } } as never;
    expect(notesInSeries({ 1: { "2026-09-01": [note], "2026-10-01": [note] }, 2: { "2026-10-01": [note] } }, data)).toEqual({ 1: { "2026-10-01": [note] } });
  });
});
