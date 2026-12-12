// Calculated Metrics over offered inputs (spec 0104 decision 13): the Offer's switch, the three refusals, and the handover in plain words.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "./check.js";
import { formulaOfferedRefs, isCalculatedOverOffered } from "./format.js";
import { handoverHtml } from "./handover-html.js";

const metric = (id: string) => ({ id, name: id, periods: 6 });
// The fixture lives here only: alder offers arr and hc to the fund, with the switch as given.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (fund: any = {}, offer: any = { allowCalculations: true }, alder: any = {}): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Fund" },
  workspaces: [
    { slug: "fund", name: "Fund", acceptsOffers: true, metrics: [metric("own"), { id: "per-head", name: "ARR per head", formula: "{alder/arr} / {alder/hc}" }], ...fund },
    { slug: "alder", name: "Alder", metrics: [metric("arr"), metric("hc"), metric("secret")], offers: [{ metrics: ["arr", "hc"], to: ["fund"], ...offer }], ...alder },
  ],
});
const mistakes = (v: unknown) => checkShowcase(v).mistakes;
const messages = (v: unknown) => mistakes(v).map((m) => m.message).join("\n");

describe("calculated Metrics over offered inputs", () => {
  it("reads the offered references of a formula", () => {
    expect(formulaOfferedRefs("{alder/arr} / {alder/hc} + {own}")).toEqual(["alder/arr", "alder/hc"]);
    expect(isCalculatedOverOffered({ formula: "{alder/arr} * 2" })).toBe(true);
    expect(isCalculatedOverOffered({ formula: "{own} * 2" })).toBe(false);
  });
  it("accepts one when the Offer allows calculations (positive)", () => {
    expect(mistakes(file())).toEqual([]);
  });
  it("refuses one when the Offer lacks the switch, or has it off, saying which Offer", () => {
    for (const offer of [{}, { allowCalculations: false }]) {
      const m = mistakes(file({}, offer));
      expect(m.length).toBeGreaterThan(0);
      expect(m[0]?.path).toContain("workspaces[0].metrics[1]");
      expect(m.map((x) => x.message).join("\n")).toMatch(/does not allow calculations/);
    }
  });
  it("refuses a switch that is not true or false", () => {
    expect(mistakes(file({}, { allowCalculations: "yes" })).map((m) => m.path).join()).toContain("allowCalculations");
  });
  it("refuses an offered number the Workspace does not get, or that is not offered", () => {
    expect(mistakes(file({ metrics: [{ id: "x", name: "x", formula: "{alder/secret} * 2" }] })).length).toBeGreaterThan(0);
  });
  it("refuses a chain: offering a calculated Metric on", () => {
    const f = file({ offers: [{ metrics: ["per-head"], to: ["third"] }] });
    f.workspaces.push({ slug: "third", name: "Third", acceptsOffers: true, metrics: [metric("t")] });
    expect(messages(f)).toMatch(/chain|offer/i);
  });
  it("refuses an Alert on a calculated Metric", () => {
    const f = file({ alerts: [{ metric: "per-head", when: "above", value: 1 }] });
    expect(mistakes(f).length).toBeGreaterThan(0);
  });
  it("is described in plain words by the handover, naming the offering Workspace", () => {
    const r = checkShowcase(file());
    expect(r.mistakes).toEqual([]);
    expect(handoverHtml(r.expanded!, { base: "showcase.json" } as never)).toMatch(/offered by Alder/);
  });
  it("refuses an allowed range on a Metric calculated from offered numbers", () => {
    for (const f of ["allowedMin", "allowedMax"]) {
      const m = mistakes(file({ metrics: [metric("own"), { id: "per-head", name: "ARR per head", formula: "{alder/arr} / {alder/hc}", [f]: 1 }] }));
      expect(m.some((x) => x.path.endsWith(`.${f}`)), f).toBe(true);
    }
  });
});
