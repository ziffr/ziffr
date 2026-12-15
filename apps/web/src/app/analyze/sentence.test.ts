// The words of the Analyze sentence and the follow-up questions (GLOSSARY: Method; ticket #3175): the sentence reads the same for the
// same choices, and Ask next only names what the real list offers for the Metric, never a locked or unfitting question.
import { describe, expect, it, vi } from "vitest";
import type { PickerList } from "@ziffr/core/analysis-picker";
import { fact, listFor } from "./picker.fixtures";

vi.mock("server-only", () => ({}));
import { askNext, sentenceText } from "./sentence";

describe("the sentence", () => {
  it("reads as one line from the question, the Metrics and the options typed", () => {
    expect(sentenceText("usual", ["Cost"], [])).toBe("Show me what is usual for Cost");
    expect(sentenceText("usual", ["Cost"], [{ id: "value", value: "60,000" }])).toBe("Show me what is usual for Cost at 60,000");
    expect(sentenceText("forecast", ["Cost"], [{ id: "ahead", value: "6" }])).toBe("Show me where it is heading for Cost 6 periods ahead");
    expect(sentenceText("correlation", ["Cost", "Visits"], [])).toBe("Show me whether two Metrics move together for Cost and Visits");
  });
  it("leaves empty options out and has no Metric part before one is chosen", () => {
    expect(sentenceText("forecast", [], [{ id: "ahead", value: " " }])).toBe("Show me where it is heading");
  });
});

describe("Ask next", () => {
  const list = () => listFor([fact(1, "Cost", { hasTarget: true, periods: 24 })]);
  const lock = (l: PickerList, ids: string[]): PickerList => ({ ...l, groups: l.groups.map((g) => ({ ...g, entries: g.entries.map((e) => (ids.includes(e.id) ? { ...e, locked: true as const } : e)) })) });

  it("offers at most two questions the list shows for that Metric, never the one just asked", () => {
    const next = askNext(list(), { entry: "usual", metricId: 1 });
    expect(next.length).toBeGreaterThan(0);
    expect(next.length).toBeLessThanOrEqual(2);
    expect(next.every((s) => s.entry !== "usual" && s.metricId === 1)).toBe(true);
  });
  it("skips a locked question", () => {
    const all = askNext(list(), { entry: "usual", metricId: 1 }).map((s) => s.entry);
    const rest = askNext(lock(list(), all), { entry: "usual", metricId: 1 }).map((s) => s.entry);
    expect(rest.some((id) => all.includes(id))).toBe(false);
  });
  it("offers nothing without a list or for a Metric that is not on the canvas", () => {
    expect(askNext(null, { entry: "usual", metricId: 1 })).toEqual([]);
    expect(askNext(list(), { entry: "usual", metricId: 99 })).toEqual([]);
    expect(askNext(list(), { entry: "usual", metricId: null })).toEqual([]);
  });
});
