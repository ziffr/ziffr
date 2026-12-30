// The name check of Export as Pack on its own (spec 0058; GLOSSARY: Pack): keys made from names are made again.
import { describe, expect, it } from "vitest";
import { checkNames } from "./pack-export-names";
import type { Pack } from "./pack";

describe("keys made from a name", () => {
  it("loses a multi-word name and a name written without its accents", () => {
    const pack = { id: "northwind/joerg", contents: { metrics: [{ key: "steering-circle-revenue" }, { key: "muller-notes" }, { key: "j-rg-cost" }, { key: "very-long-name-of-a-metric-for-vanto" }] } } as unknown as Pack;
    checkNames(pack, { exact: ["Steering Circle", "Müller", "Jörg", "Vantongeren"], any: [] }, {}, true);
    expect(pack.contents.metrics!.map((m) => m.key)).toEqual(["revenue", "notes", "cost", "very-long-name-of-a-metric-for"]);
  });

  it("finds a name in the Starter Kit's address", () => {
    const pack = { id: "northwind/steering-circle", contents: {} } as unknown as Pack;
    expect(checkNames(pack, { exact: ["Steering Circle"], any: [] }, {}, true).map((h) => h.words)).toEqual([["Steering Circle"]]);
  });

  it("are never made again for someone who may not be told every name", () => {
    const pack = { id: "northwind/x", contents: { metrics: [{ key: "quarter-close" }] } } as unknown as Pack;
    checkNames(pack, { exact: [], any: ["quarter-close"], hidden: new Set(["quarter-close"]) });
    expect(pack.contents.metrics!.map((m) => m.key)).toEqual(["quarter-close"]);
  });

  it("finds a hidden word again for someone who may not be told of it, whatever they call no person", () => {
    const pack = { id: "northwind/x", summary: "About Vantongeren", contents: {} } as unknown as Pack;
    const hits = checkNames(pack, { exact: [], any: ["vantongeren"], hidden: new Set(["vantongeren"]) }, { notPeople: ["Vantongeren"] });
    expect(hits).toMatchObject([{ restricted: true, words: [] }]);
  });
});
