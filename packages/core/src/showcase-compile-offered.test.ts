// A Showcase File that draws an Offered Metric passes `check` but the Runner refuses it clearly until spec 0100 ticket 11 builds it
// (GLOSSARY: Showcase File).
import { checkShowcase } from "@ziffr/showcase";
import { describe, expect, it } from "vitest";
import { compileWorkspace } from "./showcase-compile.js";

const metric = (id: string) => ({ id, name: id, periods: 6 });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (widget: any): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Fund" },
  workspaces: [
    { slug: "fund", name: "Fund", acceptsOffers: true, metrics: [metric("own")], dashboards: [{ name: "P", widgets: [widget] }] },
    { slug: "alder", name: "Alder", metrics: [metric("arr")], offers: [{ metrics: ["arr"], to: ["fund"] }] },
  ],
});
const ctx = { now: new Date("2026-12-10T00:00:00Z"), readFile: () => undefined };

describe("the Runner and an offered reference", () => {
  it("refuses an offered widget, and a metrics list, with 'not built yet'", () => {
    for (const widget of [{ metric: "alder/arr" }, { metrics: ["alder/arr"] }]) {
      const r = checkShowcase(file(widget));
      expect(r.mistakes).toEqual([]);
      expect(() => compileWorkspace(r.expanded!, r.expanded!.workspaces[0]!, ctx)).toThrow(/not built yet/);
    }
  });
  it("still builds a widget of an own Metric", () => {
    const r = checkShowcase(file({ metric: "own", view: "line" }));
    expect(compileWorkspace(r.expanded!, r.expanded!.workspaces[0]!, ctx).dashboards).toHaveLength(1);
  });
});
