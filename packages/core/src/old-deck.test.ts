// An old deck's typed words (GLOSSARY: Deck; spec 0069): what is listed, and what a reader who does not see a Metric
// never gets.
import { describe, expect, it } from "vitest";
import { oldDeckWords, oldSlidesFor } from "./old-deck";

const frame = (id: string, y: number, extra: object = {}) => ({ id, typeName: "shape", type: "frame", parentId: "page:page", x: 0, y, props: { name: "Slide 1" }, meta: {}, ...extra });
const rich = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const text = (id: string, parentId: string, words: string, metrics?: number[]) => ({ id, typeName: "shape", type: "text", parentId, x: 0, y: 0, props: { richText: rich(words) }, meta: metrics ? { metrics } : {} });
const widget = (id: string, parentId: string, metricIds: number[], settings: object = {}) => ({ id, typeName: "shape", type: "ziffr-widget", parentId, x: 0, y: 1, props: { metricIds, settings: JSON.stringify(settings) }, meta: {} });
const doc = (...records: { id: string }[]) => ({ store: Object.fromEntries(records.map((r) => [r.id, r])) });
const words = (d: unknown, seen: number[], kept = true) => {
  const cut = oldSlidesFor(d, (m) => seen.includes(m), kept);
  return { slides: oldDeckWords(cut.document), left: cut.left };
};

const deck = doc(
  frame("shape:b", 900),
  frame("shape:a", 0, { props: { name: "Opening" } }),
  text("shape:t1", "shape:a", "Welcome"),
  text("shape:t2", "shape:b", "Churn was bad because of the Acme contract"),
  widget("shape:w", "shape:b", [7]),
);

describe("the typed words of an old deck", () => {
  it("lists every slide's words in order for someone who sees all it names", () => {
    expect(words(deck, [7])).toEqual({
      left: 0,
      slides: [{ title: "Opening", lines: ["Welcome"] }, { title: null, lines: ["Churn was bad because of the Acme contract"] }],
    });
  });

  it("leaves a whole slide out, its words too, when it names a Metric the reader does not see", () => {
    const got = words(deck, []);
    expect(got).toEqual({ left: 1, slides: [{ title: "Opening", lines: ["Welcome"] }] });
    expect(JSON.stringify(oldSlidesFor(deck, () => false, true).document)).not.toContain("Acme");
  });

  it("judges a text box that counts a Metric as the widget is judged, and never fills a Placeholder", () => {
    const d = doc(frame("shape:a", 0), text("shape:t", "shape:a", "Revenue reached {latest}", [9]));
    expect(words(d, []).slides).toEqual([]);
    expect(words(d, [9]).slides).toEqual([{ title: null, lines: ["Revenue reached …"] }]);
  });

  it("leaves out a slide with a list of Metrics it cannot read", () => {
    const d = doc(frame("shape:a", 0), text("shape:t", "shape:a", "{latest}", ["x" as unknown as number]), text("shape:u", "shape:a", "Secret"));
    expect(words(d, [1, 2, 3]).slides).toEqual([]);
  });

  it("lists a slide that keeps a Snapshot's numbers only where `kept` allows it", () => {
    const d = doc(frame("shape:a", 0, { meta: { snapshot: 3 } }), text("shape:t", "shape:a", "Board numbers"));
    expect(words(d, [], true).slides).toHaveLength(1);
    expect(words(d, [], false)).toEqual({ left: 1, slides: [] });
  });

  it("reads words from a Slide Element and from shapes on no slide", () => {
    const d = doc(frame("shape:a", 0), widget("shape:e", "shape:a", [], { element: { kind: "list", items: [{ text: "Hire two people" }] } }), text("shape:l", "page:page", "Loose note"));
    expect(words(d, []).slides).toEqual([{ title: null, lines: ["Hire two people"] }, { title: null, lines: ["Loose note"] }]);
  });

  it("has nothing to list for a deck nobody opened or a document it cannot read", () => {
    for (const d of [null, {}, { importSeed: { template: 1, fills: [[4]] } }, { store: [] }]) expect(oldDeckWords(oldSlidesFor(d, () => false, false).document)).toEqual([]);
  });
});
