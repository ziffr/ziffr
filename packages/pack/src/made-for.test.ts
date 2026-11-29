// Made for checks (GLOSSARY: Made For; spec 0073, decision 13): a manifest's `madeFor` in every Pack format, the Ziffr
// version it needs, what is refused, and what a reader keeps of a listing it does not trust.
import { describe, expect, it } from "vitest";
import { knownMadeFor, MADE_FOR_SINCE } from "./made-for.js";
import { checkMarketplaceAnswer, listedExtras, marketplaceSearchPath } from "./marketplace.js";
import { checkPack, PACK_FORMAT, PACK_FORMAT_2, PACK_FORMAT_3, PACK_FORMAT_4 } from "./pack.js";

const base = {
  format: PACK_FORMAT, id: "ziffr/test", name: "Test", version: "1.0.0", summary: "A test.", author: { name: "Ziffr" }, license: "MIT", ziffr: `>=${MADE_FOR_SINCE}`,
  contents: { metrics: [{ key: "orders", metric: { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } }] },
};
const made = (madeFor: unknown, over: Record<string, unknown> = {}) => checkPack(JSON.stringify({ ...base, ...over, madeFor }, null, 2));
const problems = (r: ReturnType<typeof checkPack>) => (r.ok ? [] : r.problems.map((p) => `${p.path}: ${p.message}`));

describe("madeFor in a Pack", () => {
  it.each([PACK_FORMAT, PACK_FORMAT_2, PACK_FORMAT_3, PACK_FORMAT_4])("passes in %s", (format) => {
    for (const sizes of [["desktop"], ["phone"], ["desktop", "phone"], ["phone", "desktop"]]) {
      const r = made(sizes, { format });
      expect(problems(r)).toEqual([]);
      expect(r.ok && r.pack.madeFor).toEqual(sizes);
    }
  });
  it("is optional", () => {
    const r = checkPack(JSON.stringify({ ...base, ziffr: ">=0.12" }));
    expect(r.ok && r.pack.madeFor).toBeFalsy();
  });
  it.each([
    ["none in the list", [], "madeFor"],
    ["a third", ["desktop", "phone", "desktop"], "madeFor"],
    ["an unknown size", ["watch"], "madeFor[0]"],
    ["a size twice", ["phone", "phone"], "madeFor[1]"],
    ["a text instead of a list", "phone", "madeFor"],
    ["null", null, "madeFor"],
  ])("refuses %s", (_name, sizes, path) => {
    expect(problems(made(sizes)).some((p) => p.startsWith(path))).toBe(true);
  });
  it("needs a ziffr minimum that reads it", () => {
    expect(problems(made(["phone"], { ziffr: undefined }))[0]).toContain("madeFor: “madeFor” needs the field “ziffr”");
    expect(problems(made(["phone"], { ziffr: ">=0.21" }))[0]).toContain(`ziffr: “madeFor” needs the field “ziffr”, at least “>=${MADE_FOR_SINCE}”`);
  });
});

const LISTING = { id: "someone/sales", name: "Sales", summary: "A Pack.", author: "Someone", license: "MIT", version: "1.0.0" };

describe("madeFor in a Marketplace listing", () => {
  it("is taken from a service that says it rightly, and refused from one that does not", () => {
    const listed = (madeFor: unknown) => checkMarketplaceAnswer("packs", JSON.stringify({ packs: [{ ...LISTING, madeFor }] })).ok;
    expect(listed(["desktop", "phone"])).toBe(true);
    for (const odd of [[], ["watch"], ["phone", "phone"], "phone"]) expect(listed(odd)).toBe(false);
  });
  it("a reader keeps the sizes it knows and drops the rest, never the listing", () => {
    expect(knownMadeFor(["phone", "watch", 3, "desktop", "phone"])).toEqual(["desktop", "phone"]);
    expect(listedExtras({ madeFor: ["watch", "phone"] })).toEqual({ madeFor: ["phone"] });
    for (const odd of [undefined, null, 3, "phone", {}, [], ["watch"]]) expect(listedExtras({ madeFor: odd })).toEqual({});
  });
  it("can be searched for", () => {
    expect(marketplaceSearchPath({ madeFor: "phone" })).toBe("v1/packs?q=&madeFor=phone");
    expect(checkMarketplaceAnswer("searchRequest", JSON.stringify({ madeFor: "desktop" })).ok).toBe(true);
    expect(checkMarketplaceAnswer("searchRequest", JSON.stringify({ madeFor: "both" })).ok).toBe(false);
  });
});
