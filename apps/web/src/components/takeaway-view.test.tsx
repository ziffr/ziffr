// The order of a Takeaway as drawn (spec 0041, "The Takeaway format"; ticket #988): the sentence first, then what was done differently,
// the basis, the cautions and assumptions, the track record, and the footer last. A caution never stands above the sentence.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";
import { judgementWords } from "@ziffr/core/takeaways/judging-words";
import { headsUpMessage } from "@ziffr/core/heads-up-message";
import { TakeawayView } from "./takeaway-view";

const takeaway = { kind: "answer", method: "Pearson", sentence: "Support tickets and Return rate tend to move together over 17 months (moderate).", refusal: null, strength: "moderate", strengthText: "moderate", range: null, basis: "compared month by month", assumptions: ["It assumes the link is a straight line."], cautions: ["This result is pulled by 1 month far from the rest."], notes: ["Rank correlation was used instead."], track: "The range would have held 10 of 12 times.", footer: "This shows what moved together; it does not show why.", figures: [], numbers: [], state: null, sureness: null, sees: null, help: null } as Takeaway;

describe("TakeawayView", () => {
  it("with a picture, reads the answer and its caution first, then the picture, then the rest, and a refusal in the same place", () => {
    const html = renderToStaticMarkup(<TakeawayView id="w" takeaway={{ ...takeaway, state: "found", sureness: 2 }} picture={<figure />} />);
    const at = [takeaway.sentence!, "Yes, they move together", "pulled by 1 month", "<figure", "Rank correlation was used", "How sure are we?", "Show the values"].map((t) => html.indexOf(t));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((x, y) => x - y));
    expect(html.indexOf('id="w"')).toBeLessThan(at[0]);
    const refused = renderToStaticMarkup(<TakeawayView takeaway={{ ...takeaway, kind: "refusal", sentence: null, refusal: "Too few values." }} picture={<figure />} />);
    expect(refused.indexOf("Too few values.")).toBeLessThan(refused.indexOf("<figure"));
  });

  it("draws the sentence, the notes, the basis, the cautions, the assumptions, the track record and the footer, in that order", () => {
    const html = renderToStaticMarkup(<TakeawayView takeaway={takeaway} />);
    const at = [takeaway.sentence, "Rank correlation was used", "Compared month by month", "pulled by 1 month", "straight line", "would have held", "does not show why", "Show the values"].map((t) => html.indexOf(t!));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((x, y) => x - y));
  });

  it("draws the state row and the How sure are we? button from the one writer, and the email says the same words (spec 0041 rule 10)", () => {
    const judged = { ...takeaway, state: "found", sureness: 2 } as Takeaway;
    const w = judgementWords(judged)!;
    const html = renderToStaticMarkup(<TakeawayView takeaway={judged} />);
    expect(w.plain).toBe("Yes, they move together \u00b7 \u25cf\u25cf\u25cb Fairly sure");
    for (const part of [w.state!, w.dots, w.sure, w.aria, w.sheet.title]) expect(html).toContain(part);
    expect(html.indexOf(judged.sentence!)).toBeLessThan(html.indexOf(w.state!));
    expect(headsUpMessage({ takeaway: judged }, ["A", "B"])!.text.startsWith(`${judged.sentence}\n${w.plain}`)).toBe(true);
  });
  it("draws no row where the Method makes no claim", () => {
    expect(renderToStaticMarkup(<TakeawayView takeaway={takeaway} />)).not.toContain("judgement-row");
  });
});
