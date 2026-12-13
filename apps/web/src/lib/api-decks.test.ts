// The words of a slide as a key is answered them (ticket #2732; GLOSSARY: Slide): what the slide says, without the
// furniture every slide carries.
import type { SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { describe, expect, it } from "vitest";
import { slideWords } from "./api-decks";

const body = (...words: string[]) => ({ paras: words.map((t) => ({ runs: [{ t }] })) });

describe("slideWords", () => {
  it("gives text, shapes and table rows, and leaves out the headline and the slide's furniture", () => {
    const slide = { objects: [
      { type: "text", placeholder: "title", body: body("The headline") },
      { type: "text", role: "tracker", body: body("Summary", "Performance") },
      { type: "text", role: "page", body: body("3") },
      { type: "text", body: body("Revenue rose", " ") },
      { type: "shape", body: body("On target") },
      { type: "table", rows: [{ cells: [{ body: body("Revenue") }, { body: body("121k €") }] }] },
      { type: "line" },
    ] } as unknown as SlideDrawing;
    expect(slideWords(slide)).toEqual(["Revenue rose", "On target", "Revenue | 121k €"]);
  });
});
