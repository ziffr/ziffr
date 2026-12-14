// A Showcase File that draws an Offered Metric compiles to a dashboard the Runner places through the core once the Offers exist
// (GLOSSARY: Showcase File; spec 0100 ticket 11). A deck that draws one waits for ticket 4 and is refused clearly.
import { checkShowcase } from "@ziffr/showcase";
import { describe, expect, it } from "vitest";
import { compileWorkspace } from "./showcase-compile.js";
import { expectedOf } from "./showcase-verify.js";

const metric = (id: string) => ({ id, name: id, periods: 6 });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (widgets: any[], deckWidgets?: any[]): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Fund" },
  workspaces: [
    { slug: "fund", name: "Fund", acceptsOffers: true, metrics: [metric("own")], dashboards: [{ name: "P", widgets }], ...(deckWidgets ? { decks: [{ name: "D", widgets: deckWidgets }] } : {}) },
    { slug: "alder", name: "Alder", metrics: [metric("arr"), metric("hc")], offers: [{ metrics: ["arr", "hc"], to: ["fund"] }] },
  ],
});
const ctx = { now: new Date("2026-12-10T00:00:00Z"), readFile: () => undefined };
const compile = (widgets: unknown[]) => {
  const r = checkShowcase(file(widgets));
  expect(r.mistakes).toEqual([]);
  return compileWorkspace(r.expanded!, r.expanded!.workspaces[0]!, ctx);
};

describe("the Runner and an offered reference", () => {
  it("plans a dashboard of offered widgets, with a place for each and the references as the file wrote them", () => {
    const c = compile([{ metric: "alder/arr", view: "line" }, { metrics: ["alder/arr", "alder/hc", "own"], view: "line" }, { metric: "own" }]);
    expect(c.dashboards[0]).toEqual({
      name: "P",
      owner: null,
      widgets: [{ view: "line", metrics: ["alder/arr"] }, { view: "line", metrics: ["alder/arr", "alder/hc", "own"] }, { view: "number", metrics: ["own"] }],
      placed: [{ x: 0, y: 0, w: 6, h: 5 }, { x: 0, y: 5, w: 12, h: 6 }, { x: 0, y: 11, w: 6, h: 5 }],
    });
    // The import gets the dashboard with a placeholder only: the Runner takes it off and places the declared widgets.
    const record = c.records.find((r) => r.kind === "dashboard");
    expect(record?.kind === "dashboard" && record.dashboard.widgets).toHaveLength(1);
  });
  it("names an offered widget in what the file says (verify), as <workspace>/<Metric name>", () => {
    const r = checkShowcase(file([{ metrics: ["alder/arr", "own"], view: "line" }]));
    const { sides } = expectedOf("fund-demo", r.expanded!, ctx);
    expect(sides[0]!.dashboards[0]!.widgets).toEqual([{ view: "line", metrics: ["alder/arr", "own"] }]);
  });
  it("leaves a dashboard of own Metrics to the import, as it was", () => {
    const c = compile([{ metric: "own", view: "line" }]);
    expect(c.dashboards[0]!.placed).toBeUndefined();
    expect(c.dashboards[0]!.widgets).toEqual([{ view: "line", metrics: ["own"] }]);
  });
  it("refuses a deck widget of an offered Metric, saying what it waits for", () => {
    const r = checkShowcase(file([{ metric: "own" }], [{ metric: "alder/arr" }]));
    expect(r.mistakes).toEqual([]);
    expect(() => compileWorkspace(r.expanded!, r.expanded!.workspaces[0]!, ctx)).toThrow(/ticket 4/);
  });
});

describe("the Runner and a calculated Metric over offered numbers (spec 0104 decision 13)", () => {
  const calc = (): ReturnType<typeof file> => {
    const f = file([{ metric: "own" }]);
    f.workspaces[0].metrics.push({ id: "per-head", name: "ARR per head", formula: "{alder/arr} / {alder/hc}", unit: "currency" });
    f.workspaces[1].offers[0].allowCalculations = true;
    return f;
  };
  it("keeps it out of the import and plans it for the Runner, with the formula as the file wrote it", () => {
    const r = checkShowcase(calc());
    expect(r.mistakes).toEqual([]);
    const c = compileWorkspace(r.expanded!, r.expanded!.workspaces[0]!, ctx);
    expect(c.metrics.map((m) => m.id)).toEqual(["own"]);
    expect(c.calculated).toMatchObject([{ id: "per-head", name: "ARR per head", formula: "{alder/arr} / {alder/hc}" }]);
  });
  it("leaves it out of what verify compares, and says so", () => {
    const r = checkShowcase(calc());
    const { sides } = expectedOf("fund-demo", r.expanded!, ctx);
    expect(sides[0]!.metrics.map((m) => m.name)).toEqual(["own"]);
  });
});
