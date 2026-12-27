import type { FlowNode, MetricFlow } from "@ziffr/core/metric-flow";
import { describe, expect, it } from "vitest";
import { boxHeight, boxText, drawing, hrefFor, leftWords, listSections, showsWhole, SIZE, visibleNodes } from "./where-used-layout";

const node = (id: string, column: FlowNode["column"], more: Partial<FlowNode> = {}): FlowNode => ({ id, kind: "metric", column, count: 1, name: id, ...more });
const flow: MetricFlow = {
  nodes: [node("far", 1, { step: 2 }), node("near", 1, { step: 1 }), node("asked", 1, { kind: "asked" }), node("centre", 2, { step: 0 }), node("sum", 3, { step: 1 }), node("deck", 5, { kind: "deck", link: { id: 7 } })],
  edges: [{ from: "far", to: "near" }, { from: "near", to: "centre" }, { from: "asked", to: "centre" }, { from: "centre", to: "sum" }, { from: "centre", to: "deck" }],
  more: 0,
  left: [],
};

describe("Where used layout", () => {
  it("shows an input a step further back only once the box it feeds is opened", () => {
    expect(visibleNodes(flow, new Set()).map((n) => n.id)).not.toContain("far");
    expect(visibleNodes(flow, new Set(["near"])).map((n) => n.id)).toContain("far");
  });

  it("words an unseen box by kind, count and Workspace only, and links nowhere", () => {
    const unseen = node("u", 4, { kind: "dashboard", name: undefined, unseen: true, count: 3, elsewhere: true, workspaceName: "Company" });
    expect(boxText(unseen)).toEqual({ title: "3 Dashboards", detail: "You cannot see them, in another Workspace (Company)" });
    expect(hrefFor(unseen, "m")).toBeNull();
  });

  it("marks a hidden Metric and opens a box by its own link", () => {
    expect(boxText(node("h", 3, { hidden: true })).detail).toBe("Hidden · Metric");
    expect(hrefFor(flow.nodes[5], "m")).toBe("/decks/7");
    expect(hrefFor(node("o", 1, { elsewhere: true }), "m")).toBeNull();
  });

  it("keeps a line that passes a column in an empty slot there", () => {
    const drawn = drawing(flow, new Set());
    const deck = drawn.boxes.find((b) => b.node.id === "deck")!;
    const sum = drawn.boxes.find((b) => b.node.id === "sum")!;
    expect(deck.x).toBeGreaterThan(sum.x);
    expect(drawn.lines.find((l) => l.key === "centre deck")!.path).toContain(" L ");
    expect(drawn.width).toBe(4 * (SIZE.width + SIZE.gap));
  });

  it("words what is left out, and says when even the list is not whole", () => {
    expect(leftWords(flow, false)).toEqual({ button: null, note: null });
    expect(leftWords({ ...flow, more: 37 }, false).button).toBe("And 37 more. Show the list");
    expect(leftWords({ ...flow, more: 37, truncated: true }, true)).toEqual({ button: "And 37 more. Hide the list", note: expect.stringContaining("even more") });
  });

  it("indents the list by step and says what feeds a box further on", () => {
    const sections = listSections(flow, new Set(["near"]));
    expect(sections[0].rows.map((r) => [r.node.id, r.depth])).toEqual([["near", 0], ["far", 1], ["asked", 0]]);
    expect(sections.map((s) => s.title)).toEqual(["Where its numbers come from", "The Metric", "Calculated from it", "Decks and Offers"]);
  });
});

describe("a box that shows its whole second line", () => {
  it("grows with the text, and every other box keeps its height", () => {
    expect(boxHeight(node("a", 4, { name: "A long name that stays as it was before" }))).toBe(SIZE.box);
    const grey = node("g", 4, { kind: "dashboard", name: undefined, unseen: true, elsewhere: true });
    const named = { ...grey, workspaceName: "The Company Workspace of Europe" };
    expect(boxHeight(grey)).toBe(SIZE.box);
    expect(boxHeight(named)).toBeGreaterThan(SIZE.box);
    expect(drawing({ nodes: [named], edges: [], more: 0, left: [] }, new Set()).boxes[0].height).toBe(boxHeight(named));
  });
});

describe("Hierarchy boxes (spec 0131)", () => {
  const id = "3b2f0c1a-0000-4000-8000-000000000001";
  const node: FlowNode = { id: "n2", kind: "added-up", column: 3, step: 2, count: 1, name: "Group, Revenue", link: { id, slug: "num-1" }, note: "Added up", figure: { value: 1234.5, period: "November 2026", unit: "EUR", unit_position: "before", decimals: 0 } };

  it("writes the figure with its period and the note, never the kind", () => {
    const { title, detail } = boxText(node);
    expect(title).toBe("Group, Revenue");
    expect(detail).toBe("EUR1,235, November 2026 · Added up");
  });

  it("opens the item's page for that number", () => {
    expect(hrefFor(node, "x")).toBe(`/hierarchies/items/${id}?number=num-1`);
  });

  it("gives a box with a note room for all of it", () => {
    expect(showsWhole(node)).toBe(true);
  });
});
