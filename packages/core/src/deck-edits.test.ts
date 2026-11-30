// What may be stored of a made deck's description, after a form's change or a Metric's deletion (GLOSSARY: Deck
// Description; spec 0069).
import { checkDeckDescription } from "@ziffr/pack/deck-description";
import { describe, expect, it, vi } from "vitest";
import { changedDescription, describedFrom, descriptionAfterDeletion } from "./deck-edits";
import { deckWithout } from "./metric-delete-rules";

vi.mock("./made-decks-on", () => ({ MADE_DECKS_ON: true }));

/** A deck about Metrics 11 and 22, and what is left of it without the slides that list Metric 22. */
const made = describedFrom([11, 22]);
const left = { ...made, slides: made.slides.filter((s) => !s.metrics.includes(22)) };

describe("a form's change of a made deck", () => {
  const by = { sees: () => true, words: (text: string) => text, today: "2026-11-30" };

  it("sets the design and the emphasis, and keeps what it does not name", () => {
    expect(changedDescription(made, { emphasis: "quiet" }, by)).toEqual({ ...made, emphasis: "quiet" });
    expect(changedDescription(made, { design: "column-right" }, by)).toEqual({ ...made, design: "column-right" });
  });

  it("refuses an emphasis Ziffr does not know", () => {
    expect(() => changedDescription(made, { emphasis: "loud" }, by)).toThrow();
  });
});

describe("a made deck's description after a Metric's deletion", () => {
  it("is kept as it is when it passes the checks", () => {
    expect(descriptionAfterDeletion(left)).toEqual(left);
  });

  it("is what dropping the slides leaves", () => {
    expect(deckWithout(made, new Set([22]), true).document).toEqual(left);
  });

  it("keeps only a cover and the last slide, with no Metric and no words, when it would fail them", () => {
    // A headline no write takes, on a slide that stays.
    const failing = { ...left, slides: left.slides.map((s) => (s.type === "chart" ? { ...s, headline: "x".repeat(200) } : s)) };
    expect(checkDeckDescription(failing).ok).toBe(false);
    const kept = descriptionAfterDeletion(failing);
    expect(checkDeckDescription(kept).ok).toBe(true);
    expect(kept.slides.map((s) => [s.type, s.metrics, s.headline, s.answers])).toEqual([
      ["cover", [], null, []],
      ["about", [], null, []],
    ]);
  });
});
