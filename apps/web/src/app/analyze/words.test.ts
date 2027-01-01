import { describe, expect, it } from "vitest";
import { askFirst, split, strengthWords, withEarlier, wordsFor, recentOf } from "./words";

describe("the Analyze page's words", () => {
  it("keeps the less common questions behind More, unless there are no others", () => {
    expect(split([{ id: "usual", name: "a" }, { id: "needs", name: "b" }])).toMatchObject({ main: [{ id: "usual" }], more: [{ id: "needs" }] });
    expect(split([{ id: "bridge", name: "b" }])).toMatchObject({ main: [{ id: "bridge" }], more: [] });
    expect(wordsFor("new-one", "Its name")).toMatchObject({ title: "Its name", more: true });
  });
  it("asks only required inputs first", () => {
    const s = [{ id: "goal", kind: "number" as const, required: true }, { id: "value", kind: "number" as const, required: false }];
    expect(askFirst("needs", s).map((x) => x.id)).toEqual(["goal"]);
    expect(askFirst("what-if", [{ id: "by", kind: "number" as const, required: false }]).length).toBe(1);
  });
  it("counts dots and keeps each earlier question once", () => {
    expect(strengthWords("Moderate").dots).toBe(2);
    expect(strengthWords("Can't tell").dots).toBe(0);
    expect(withEarlier([{ question: "a", metricIds: [1] }, { question: "b", metricIds: [1] }], { question: "a", metricIds: [1] })).toHaveLength(2);
  });
});

describe("recentOf", () => {
  it("never carries the id of a Metric the person cannot pick", () => {
    expect(recentOf([{ metricIds: [2, 9] }], [7, 1, 2], [{ id: 1 }, { id: 2 }])).toEqual([2, 1]);
  });
});
