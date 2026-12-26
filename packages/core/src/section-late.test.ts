// What a Section's line needs before it goes to a browser (GLOSSARY: Section): a picked Metric the reader does not see is not named.
import { expect, it } from "vitest";
import { withSections } from "./section-late";
import type { CanvasData, Widget } from "./types";

it("sends no id of a picked Metric the reader does not see", async () => {
  const bar = { id: 1, template: "section", metric_ids: [], settings: { sectionLine: "metrics", sectionMetrics: [2, 3] } } as unknown as Widget;
  const { widgets } = await withSections("ws", [bar], { metrics: [{ id: 2 }] } as unknown as CanvasData);
  expect(widgets[0]!.settings.sectionMetrics).toEqual([2]);
});
