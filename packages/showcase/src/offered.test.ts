// Offered references in widgets (spec 0100 decision 17): a widget of a Dashboard or Deck may name a Metric another Workspace offers.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "./check.js";
import { explain } from "./explain.js";
import { OFFERED_WIDGET_VIEWS, vocabulary } from "./vocabulary.js";

const metric = (id: string) => ({ id, name: id, periods: 6 });
// The fixture lives here only: alder offers arr and nrr to the fund; the fund accepts Offers.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (fund: any = {}, alder: any = {}): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Fund" },
  workspaces: [
    { slug: "fund", name: "Fund", acceptsOffers: true, metrics: [metric("own")], ...fund },
    { slug: "alder", name: "Alder", metrics: [metric("arr"), metric("nrr"), metric("secret")], offers: [{ metrics: ["arr", "nrr"], to: ["fund"] }], ...alder },
  ],
});
const dash = (widgets: object[]) => ({ dashboards: [{ name: "Portfolio", widgets }] });
const paths = (v: unknown) => checkShowcase(v).mistakes.map((m) => m.path);
const messages = (v: unknown) => checkShowcase(v).mistakes.map((m) => m.message).join("\n");

describe("offered references in widgets", () => {
  it("accepts an offered metric, a list of them and a mix with an own Metric, in a Dashboard and a Deck", () => {
    const f = file({ ...dash([{ metric: "alder/arr", view: "line" }, { metrics: ["alder/arr", "alder/nrr", "own"], view: "bars" }]), decks: [{ name: "Board", widgets: [{ metric: "alder/nrr" }] }] });
    expect(checkShowcase(f).mistakes).toEqual([]);
  });
  it("still takes a plain own Metric (positive) and refuses an unknown one (negative)", () => {
    expect(paths(file(dash([{ metric: "own" }])))).toEqual([]);
    expect(paths(file(dash([{ metric: "nope" }])))).toContain("workspaces[0].dashboards[0].widgets[0].metric");
  });
  it("needs exactly one of metric and metrics", () => {
    expect(paths(file(dash([{ metric: "own", metrics: ["own"] }])))).toContain("workspaces[0].dashboards[0].widgets[0]");
    expect(paths(file(dash([{ view: "number" }])))).toContain("workspaces[0].dashboards[0].widgets[0]");
  });
  it("refuses a Workspace that is not in the file, with a did-you-mean", () => {
    const r = checkShowcase(file(dash([{ metric: "aldr/arr" }])));
    expect(r.mistakes[0]?.path).toBe("workspaces[0].dashboards[0].widgets[0].metric");
    expect(r.mistakes[0]?.didYouMean).toBe("alder");
  });
  it("refuses a Metric the named Workspace does not have", () => {
    expect(messages(file(dash([{ metric: "alder/arrr" }])))).toContain("has no Metric");
  });
  it("refuses a Metric the Workspace has but does not offer to this Workspace", () => {
    expect(messages(file(dash([{ metric: "alder/secret" }])))).toContain("does not offer");
    expect(paths(file(dash([{ metric: "alder/arr" }])))).toEqual([]);
  });
  it("refuses an offer made to a different Workspace", () => {
    const f = file(dash([{ metric: "alder/arr" }]), { offers: [{ metrics: ["arr"], to: ["third"] }] });
    f.workspaces.push({ slug: "third", name: "Third", acceptsOffers: true, metrics: [metric("x")] });
    expect(messages(f)).toContain("does not offer");
  });
  it("refuses a target that does not accept Offers", () => {
    const f = file({ ...dash([{ metric: "alder/arr" }]), acceptsOffers: false });
    expect(paths(f).length).toBeGreaterThan(0);
    expect(messages(f)).toContain("does not accept Offers");
  });
  it("refuses a reference to its own Workspace", () => {
    expect(messages(file(dash([{ metric: "fund/own" }])))).toContain("names this Workspace itself");
  });
  it("lets only a view that can draw an offered Metric be used (one list)", () => {
    expect(paths(file(dash([{ metric: "alder/arr", view: "forecast" }])))).toContain("workspaces[0].dashboards[0].widgets[0].view");
    for (const v of OFFERED_WIDGET_VIEWS) expect(paths(file(dash([{ metric: "alder/arr", view: v }])))).toEqual([]);
    expect(vocabulary()["views that can draw an offered Metric"]).toEqual([...OFFERED_WIDGET_VIEWS]);
    // an own Metric may still use that view
    expect(paths(file(dash([{ metric: "own", view: "forecast" }])))).toEqual([]);
  });
  it("caps a widget at 12 series", () => {
    const twelve = Array.from({ length: 12 }, () => "alder/arr");
    expect(paths(file(dash([{ metrics: twelve }])))).toEqual([]);
    expect(paths(file(dash([{ metrics: [...twelve, "alder/arr"] }])))).toContain("workspaces[0].dashboards[0].widgets[0].metrics");
  });
  it("caps 60 different offered Metrics on a Dashboard and 20 on a Deck", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `m${i}`);
    // widgets per Dashboard are capped at 24, so the cap on distinct Metrics is reached through lists of series
    const series = (n: number, list: "dashboards" | "decks") => {
      const ids = many(n);
      const widgets = Array.from({ length: Math.ceil(n / 12) }, (_, q) => ({ metrics: ids.slice(q * 12, q * 12 + 12).map((id) => `alder/${id}`) }));
      return file({ [list]: [{ name: "D", widgets }] }, { metrics: ids.map(metric), offers: [{ metrics: ids, to: ["fund"] }] });
    };
    expect(paths(series(60, "dashboards"))).toEqual([]);
    expect(paths(series(61, "dashboards"))).toContain("workspaces[0].dashboards[0]");
    expect(paths(series(20, "decks"))).toEqual([]);
    expect(paths(series(21, "decks"))).toContain("workspaces[0].decks[0]");
  });
  it("keeps an offered reference out of every place that needs an own Metric id", () => {
    expect(paths(file({ shares: [{ metric: "alder/arr", with: "x" }] })).length).toBeGreaterThan(0);
    expect(paths(file({ alerts: [{ metric: "alder/arr", kind: "below", value: 1 }] })).length).toBeGreaterThan(0);
    expect(paths(file({}, { offers: [{ metrics: ["fund/own"], to: ["fund"] }] })).length).toBeGreaterThan(0);
  });
  it("says in plain words what it builds", () => {
    const r = checkShowcase(file(dash([{ metrics: ["alder/arr", "alder/nrr"], view: "line" }])));
    expect(explain(r.expanded!).join("\n")).toContain("The Dashboard “Portfolio” of Fund charts 2 offered numbers from alder.");
    const plain = checkShowcase(file(dash([{ metric: "own" }])));
    expect(explain(plain.expanded!).join("\n")).not.toContain("offered numbers");
  });
});
