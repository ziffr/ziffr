import { describe, expect, it } from "vitest";
import type { Widget } from "@ziffr/core/types";
import { printRows } from "./print-rows";

const w = (id: number, x: number, y: number, width: number, template = "line", h = 7) => ({ id, x, y, w: width, h, template }) as unknown as Widget;
const ids = (blocks: ReturnType<typeof printRows>) => blocks.map((b) => b.map((r) => r.map((c) => c.widget.id)));

describe("printRows", () => {
  it("reads top to bottom, left to right, in rows of twelve columns", () => {
    expect(ids(printRows([w(3, 0, 8, 12), w(2, 6, 0, 6), w(1, 0, 0, 6), w(4, 0, 16, 4), w(5, 4, 16, 4), w(6, 8, 16, 4), w(7, 0, 23, 3), w(8, 3, 23, 3), w(9, 6, 23, 3)]))).toEqual([[[1, 2]], [[3]], [[4, 5, 6]], [[7, 8]], [[9]]]);
  });
  it("keeps a Section heading with the row under it", () => {
    expect(ids(printRows([w(1, 0, 0, 3), w(2, 0, 7, 12, "section", 1), w(3, 0, 8, 6), w(4, 0, 15, 12)]))).toEqual([[[1]], [[2], [3]], [[4]]]);
  });
  it("lets a table be as long as it is and limits a chart's height", () => {
    const [[[table]], [[chart]]] = printRows([w(1, 0, 0, 12, "variance-table", 30), w(2, 0, 30, 12, "line", 30)]);
    expect([table.height, chart.height]).toEqual([undefined, 500]);
  });
  it("gives a Goals heatmap the whole width, so no period is cut", () => {
    expect(printRows([w(1, 0, 0, 6, "goals-heatmap")])[0][0][0].span).toBe(12);
  });
});
