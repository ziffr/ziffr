import { describe, expect, it } from "vitest";
import { THUMB, thumbKind, thumbnailBlocks } from "./dashboard-thumbnail-geometry";

describe("the wireframe of a dashboard", () => {
  it("tells widget templates into a few kinds", () => {
    expect(thumbKind("big-number")).toBe("stat");
    expect(thumbKind("line")).toBe("chart");
    expect(thumbKind("table")).toBe("list");
    expect(thumbKind("goals-overview")).toBe("goal");
    expect(thumbKind("note")).toBe("text");
    expect(thumbKind("something-new")).toBe("chart");
  });
  it("never draws a block outside the box, however odd the place", () => {
    const blocks = thumbnailBlocks([
      { template: "number", x: 0, y: 0, w: 3, h: 4 },
      { template: "line", x: 10, y: 2, w: 9, h: 99 },
      { template: "table", x: -4, y: -2, w: 0, h: 0 },
      { template: "bars", x: 3, y: 15, w: 4, h: 6 },
      { template: "note", x: 0, y: 40, w: 4, h: 4 },
      { template: "note", x: Number.NaN, y: 1, w: Infinity, h: 2 },
    ]);
    expect(blocks.length).toBe(5);
    for (const b of blocks) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.w).toBeGreaterThan(0);
      expect(b.h).toBeGreaterThan(0);
      expect(b.x + b.w).toBeLessThanOrEqual(THUMB.width);
      expect(b.y + b.h).toBeLessThanOrEqual(THUMB.height);
    }
  });
  it("gives the same blocks in the same order for the same widgets, whatever order they come in", () => {
    const a = { template: "number", x: 0, y: 0, w: 3, h: 3 };
    const b = { template: "line", x: 3, y: 0, w: 9, h: 3 };
    const c = { template: "table", x: 0, y: 3, w: 12, h: 4 };
    expect(thumbnailBlocks([c, b, a])).toEqual(thumbnailBlocks([a, b, c]));
    expect(thumbnailBlocks([a, b, c]).map((x) => x.kind)).toEqual(["stat", "chart", "list"]);
  });
  it("carries geometry and kind only", () => {
    const [block] = thumbnailBlocks([{ template: "number", x: 0, y: 0, w: 3, h: 3, title: "Secret", metric_ids: [1] } as never]);
    expect(Object.keys(block).sort()).toEqual(["h", "kind", "w", "x", "y"]);
  });
  it("stops at a number of blocks", () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ template: "number", x: i % 12, y: Math.floor(i / 12), w: 1, h: 1 }));
    expect(thumbnailBlocks(many).length).toBe(THUMB.maxBlocks);
  });
});
