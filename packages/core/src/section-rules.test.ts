// Section (GLOSSARY: Section): which cards belong to it, how it moves and folds with them, and what its line says and does not say.
import { describe, expect, it } from "vitest";
import { judgedAgainst } from "./compare";
import { targetStatus } from "./format";
import { cardStatus, cardsOfSection, canMoveSection, dropSection, foldedCards, foldLayout, moveSection, sectionGroups, sectionLine, sectionPicks, sectionText, unfoldLayout, widgetForReader, withoutCutSectionWords } from "./section-rules";
import type { CanvasData, Metric, WidgetSettings } from "./types";

const card = (id: string, x: number, y: number, w = 4, h = 5) => ({ id, template: "number", x, y, w, h });
const bar = (id: string, y: number) => ({ id, template: "section", x: 0, y, w: 12, h: 1 });
// top | A: a1 a2 | B: b1
const page = [card("top", 0, 0), bar("A", 5), card("a1", 0, 6), card("a2", 4, 6, 4, 7), bar("B", 13), card("b1", 0, 14)];
const ys = (l: { id: string; y: number }[]) => Object.fromEntries(l.map((w) => [w.id, w.y]));

describe("the cards of a Section", () => {
  it("are those below it, down to the next one; those above the first have none", () => {
    expect(sectionGroups(page).map((g) => [g.bar?.id ?? null, g.cards.map((c) => c.id)])).toEqual([[null, ["top"]], ["A", ["a1", "a2"]], ["B", ["b1"]]]);
    expect(cardsOfSection(page, "B").map((c) => c.id)).toEqual(["b1"]);
  });
  it("go along when it moves, and only past another Section", () => {
    // Up past the cards that have no heading: they then stand below its own, and are its cards too.
    expect(canMoveSection(page, "A", -1)).toBe(true);
    expect(ys(moveSection(page, "A", -1))).toEqual({ A: 0, a1: 1, a2: 1, top: 8, B: 13, b1: 14 });
    expect(canMoveSection([bar("A", 0), card("a1", 0, 1)], "A", -1)).toBe(false);
    expect(canMoveSection(page, "A", 1)).toBe(true);
    expect(canMoveSection(page, "B", 1)).toBe(false);
    expect(ys(moveSection(page, "B", -1))).toEqual({ top: 0, B: 5, b1: 6, A: 11, a1: 12, a2: 12 });
  });
  it("go along when it is dragged, and stay when it is let go where it was", () => {
    // Dropped at the top: the grid pushed the rest down by one.
    expect(ys(dropSection(page, page.map((w) => ({ id: w.id, y: w.id === "B" ? 0 : w.y + 1 })), "B"))).toEqual({ B: 0, b1: 1, top: 6, A: 11, a1: 12, a2: 12 });
    expect(ys(dropSection(page, page, "A"))).toEqual(ys(page));
  });
  it("are hidden while it is folded, what is below moves up, and the true places come back", () => {
    const folded = new Set(["A"]);
    expect([...foldedCards(page, folded)]).toEqual(["a1", "a2"]);
    const shown = foldLayout(page, folded);
    expect(ys(shown)).toEqual({ top: 0, A: 5, B: 6, b1: 7 });
    expect(ys(unfoldLayout(page, shown, folded))).toEqual(ys(page));
    // A card moved under the folded Section joins it below its hidden cards.
    const moved = [shown[0], shown[1], { ...card("b1", 0, 6) }, { ...bar("B", 11) }];
    expect(ys(unfoldLayout(page, moved, folded))).toEqual({ top: 0, A: 5, a1: 6, a2: 6, b1: 13, B: 18 });
  });
});

const metric = (id: number, over: Partial<Metric> = {}) => ({ id, slug: `m${id}`, name: `Metric ${id}`, unit: "€", format: "currency", decimals: 0, period: "month", polarity: "higher", target_min: null, target_max: null, formula: null, ...over }) as unknown as Metric;
const points = (...v: number[]) => v.map((value, i) => ({ period: `2026-0${i + 1}-01`, value }));
const dataOf = (metrics: Metric[], series: Record<string, ReturnType<typeof points>>, over: Partial<CanvasData> = {}) => ({ metrics, series, targets: {}, yearStart: 1, ...over }) as unknown as CanvasData;
const at = (id: number, template: string, y: number, metric_ids: number[] = [], settings: WidgetSettings = {}) => ({ id, template, x: 0, y, w: 12, h: 1, metric_ids, settings }) as never;
const say = (settings: WidgetSettings, data: CanvasData, ids = [1, 2, 3]) => {
  const section = at(9, "section", 0, [], settings);
  return sectionLine(section, [section, ...ids.map((id, i) => at(id, "number", i + 1, [id]))], data);
};

describe("a Section's line", () => {
  const three = [metric(1, { target_min: 100 }), metric(2, { target_min: 100 }), metric(3)];
  it("counts what is off target and what is late, judging only what has a Target", () => {
    const parts = say({}, dataOf(three, { m1: points(90), m2: points(120), m3: points(1) }, { late: [3] }));
    expect(parts).toEqual([{ text: "1 of 2 below target", tone: "bad" }, { text: "1 value late", tone: "neutral" }]);
  });
  it("judges a Metric as its card's chip does: by the period's own planned figure before its Target Range, by Polarity", () => {
    const targets = [{ period: "2026-01-01", value: 130 }];
    const series = { targets: { 1: targets, 2: targets } };
    const both = [metric(1, { target_min: 120 }), metric(2, { polarity: "lower", target_max: 90 })];
    // 125 is inside the range but short of the planned 130; 125 costs are above the range but within the planned figure.
    expect(sectionText(say({}, dataOf(both, { m1: points(125), m2: points(125) }, series)))).toBe("1 of 2 below target");
    for (const [m, value] of [[both[0], 125], [both[1], 125]] as const) {
      const data = dataOf([m], { [m.slug]: points(value) }, series);
      expect(cardStatus(m.id, data)).toBe(targetStatus(judgedAgainst(m, "2026-01-01", targets), value));
    }
    // A period without a planned figure falls back to the Target Range.
    expect(sectionText(say({}, dataOf([both[0]], { m1: points(125) })))).toBe("On target");
  });
  it("says all is on target, and nothing where there is nothing to judge", () => {
    expect(sectionText(say({}, dataOf(three, { m1: points(100), m2: points(120), m3: points(1) })))).toBe("All on target");
    expect(say({}, dataOf([metric(3)], { m3: points(1) }))).toEqual([]);
  });
  it("counts no Metric the reader's data does not hold", () => {
    expect(sectionText(say({}, dataOf([three[0]], { m1: points(100), m2: points(1) }, { late: [2] })))).toBe("On target");
    expect(say({ sectionLine: "metrics", sectionMetrics: [2] }, dataOf([three[0]], { m1: points(100), m2: points(1) }))).toEqual([]);
  });
  it("shows a picked Metric with its change, coloured only where a Target or the Polarity says what is good", () => {
    const [good] = say({ sectionLine: "metrics", sectionMetrics: [3] }, dataOf(three, { m3: points(72000, 84000) }));
    expect(good.tone).toBe("good");
    expect(good.text).toMatch(/^Metric 3 .*84.*, up .*12.* on last month$/);
    const [plain] = say({ sectionLine: "metrics", sectionMetrics: [3] }, dataOf([metric(3, { polarity: "target" })], { m3: points(72000, 84000) }));
    expect(plain.tone).toBe("neutral");
  });
  it("leaves the changes out where two are too long, and a Metric no card of it draws", () => {
    const long = [metric(1, { name: "Net result of the whole group" }), metric(2, { name: "Operating costs of the whole group" })];
    const text = sectionText(say({ sectionLine: "metrics", sectionMetrics: [1, 2] }, dataOf(long, { m1: points(1, 2), m2: points(1, 2) })));
    expect(text).toContain(" · ");
    expect(text).not.toContain("last month");
    expect(say({ sectionLine: "metrics", sectionMetrics: [3] }, dataOf(three, { m3: points(1) }), [1])).toEqual([]);
  });
  it("shows own words, or nothing", () => {
    expect(say({ sectionLine: "words", sectionWords: "Closed on the 5th" }, dataOf([], {}))).toEqual([{ text: "Closed on the 5th", tone: "neutral" }]);
    expect(say({ sectionLine: "none" }, dataOf(three, { m1: points(1) }))).toEqual([]);
  });
});

it("keeps two whole ids of whatever is stored, and names no pick a reader does not see", () => {
  expect(sectionPicks({ sectionMetrics: [3, 3, -1, 1.5, "4", 5, 6] as never })).toEqual([3, 5]);
  expect(widgetForReader({ template: "section", metric_ids: [7], settings: { sectionMetrics: [1, 2] } }, (id) => id === 1)).toMatchObject({ metric_ids: [], settings: { sectionMetrics: [1] } });
  expect(widgetForReader({ template: "number", metric_ids: [2], settings: {} }, (id) => id === 1)).toBeNull();
});

it("sends no typed words of a Section that lost a card, and keeps those of a whole one", () => {
  const words = (id: string, y: number) => ({ ...bar(id, y), settings: { sectionLine: "words", sectionWords: "All on track" } as WidgetSettings });
  const all = [words("A", 0), { ...card("a1", 0, 1), settings: {} }, { ...card("a2", 4, 1), settings: {} }, words("B", 8), { ...card("b1", 0, 9), settings: {} }];
  const [a, , b] = withoutCutSectionWords(all, all.filter((w) => w.id !== "a2"));
  expect(a!.settings).toEqual({ sectionLine: "problems" });
  expect(b!.settings).toEqual({ sectionLine: "words", sectionWords: "All on track" });
});
