import { describe, expect, it } from "vitest";
import { writtenName, fillWidgetText, listOf } from "./placeholders";
import { canvas, metric, months } from "./test/fixtures";

const revenue = metric();
const orders = metric({ id: 2, slug: "orders", name: "Orders", format: "number", unit: "" });
const data = canvas([revenue, orders], { revenue: months("2025-10", [100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 120]), orders: months("2026-10", [7]) });

/** Words filled for a widget that draws these Metrics, as a viewer who sees them all reads it. */
const fill = (text: string, metrics: { id: number }[]) => fillWidgetText(text, { metric_ids: metrics.map((m) => m.id), settings: {} }, data);

describe("placeholders", () => {
  it("fills words from the data", () => {
    expect(fill("{metric} in {period}: {latest}", [revenue])).toBe("Revenue in October 2026: 120 €");
    expect(fill("{metric} {change yoy}", [revenue])).toBe("Revenue up 20.0 %");
  });
  it("numbers further metrics and lists them all", () => {
    expect(fill("{metric 2}", [revenue, orders])).toBe("Orders");
    expect(fill("{metrics}", [revenue, orders])).toBe("Revenue and Orders");
    expect(listOf(["A", "B", "C"])).toBe("A, B and C");
  });
  it("leaves a placeholder it cannot fill visible", () => {
    expect(fill("{metric 3} {top row}", [revenue])).toBe("{metric 3} {top row}");
  });
  describe("a widget's title", () => {
    const widget = { metric_ids: [1, 2], settings: {} };
    it("fills in from the widget's own Metrics", () => {
      expect(fillWidgetText("{metric}: {latest} ({change yoy})", { metric_ids: [1], settings: {} }, data)).toBe("Revenue: 120 € (up 20.0 %)");
      expect(fillWidgetText("{metric} vs {metric 2}", widget, data)).toBe("Revenue vs Orders");
      expect(fillWidgetText("Plain words, {unknown}", widget, data)).toBe("Plain words, {unknown}");
    });
    it("leaves nothing of a Metric the viewer may not see, and does not shift the next one into its place", () => {
      // The viewer's data carries only Orders: Revenue (the widget's first Metric) is hidden from them.
      const seen = canvas([orders], { orders: months("2026-10", [7]) });
      const out = fillWidgetText("A {metric} B {latest} C {metric 2} D {metrics}", widget, seen);
      expect(out).toBe("A  B  C Orders D Orders");
      expect(out).not.toContain("Revenue");
      expect(out).not.toContain("120");
      // A hidden second Metric is empty as well, and {metrics} lists only what is seen.
      expect(fillWidgetText("{metric 2}|{metrics}", widget, canvas([revenue], { revenue: months("2025-10", [100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 120]) }))).toBe("|Revenue");
    });
  });
});

describe("writtenName", () => {
  it("takes the first written words and stops at a Placeholder", () => {
    expect(writtenName([null, "", "Revenue bridge"])).toBe("Revenue bridge");
    expect(writtenName(["{metric}, {period}", "Change against last year"])).toBe("Change against last year");
    expect(writtenName(["Orders fell {change prev} since May"])).toBe("Orders fell…");
    expect(writtenName(["{metric} {change yoy} on last year"])).toBe("on last year…");
    expect(writtenName(["{metric 2}: {latest}"])).toBe("");
  });
  it("cuts a long text at a word", () => {
    const name = writtenName(["One two three four five six seven eight nine ten eleven twelve thirteen"]);
    expect(name).toBe("One two three four five six seven eight nine ten eleven…");
  });
});
