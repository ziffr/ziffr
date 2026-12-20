import { describe, expect, it } from "vitest";
import { kindFromParam, metricMatchesSearch, searchFromParam, offeredChoices, originFromParam, recencyFromParam, recencyMatches, tagFilterHref, tagsFromParam } from "./tag-filter";

describe("the Tag filter's address", () => {
  it("reads one or several words, normalised and without repeats", () => {
    expect(tagsFromParam(undefined)).toEqual([]);
    expect(tagsFromParam("finance")).toEqual(["finance"]);
    expect(tagsFromParam(["#Finance", "finance", "  weekly   review "])).toEqual(["Finance", "weekly review"]);
  });
  it("drops words that no Tag can be and caps the number", () => {
    expect(tagsFromParam(["", "x".repeat(40), "ok"])).toEqual(["ok"]);
    expect(tagsFromParam(Array.from({ length: 50 }, (_, i) => `t${i}`))).toHaveLength(10);
  });
  it("writes the address back, with Archived when asked", () => {
    expect(tagFilterHref([])).toBe("/metrics");
    expect(tagFilterHref(["a b", "c"], true)).toBe("/metrics?tag=a+b&tag=c&show=archived");
  });
});

describe("the Origin and Kind filters in the address", () => {
  it("are read as one word each, and written beside the Tags", () => {
    expect(originFromParam(["ziffr/people", "here"])).toBe("ziffr/people");
    expect(originFromParam("")).toBeNull();
    expect(originFromParam("x".repeat(500))).toHaveLength(100);
    expect(kindFromParam("calculated")).toBe("calculated");
    expect(kindFromParam("anything")).toBeNull();
    expect(tagFilterHref(["c"], true, { origin: "ziffr/people", kind: "values" })).toBe("/metrics?tag=c&origin=ziffr%2Fpeople&kind=values&show=archived");
    expect(tagFilterHref([], false, { origin: null, kind: null })).toBe("/metrics");
  });

  it("offer choices only when there is more than one, or one to take back", () => {
    const choices = (a: number, b: number) => [{ value: "values", label: "Takes values", n: a }, { value: "calculated", label: "Calculated", n: b }];
    expect(offeredChoices(choices(3, 0), null)).toEqual([]);
    expect(offeredChoices(choices(3, 1), null)).toHaveLength(2);
    expect(offeredChoices(choices(3, 0), "values")).toHaveLength(1);
    expect(offeredChoices(choices(3, 0), "calculated")).toHaveLength(2);
    expect(offeredChoices(choices(3, 0), "unknown")).toEqual([]);
  });
});

describe("the Metrics search", () => {
  it("reads one folded, capped line", () => {
    expect(searchFromParam(undefined)).toBe("");
    expect(searchFromParam(["  net   revenue ", "x"])).toBe("net revenue");
    expect(searchFromParam("a".repeat(500))).toHaveLength(100);
  });
  it("finds every word in the name, description, other names or Tags, ignoring case", () => {
    const m = { name: "Net Revenue", description: "Money in after refunds", other_names: "Umsatz" };
    expect(metricMatchesSearch("", m)).toBe(true);
    expect(metricMatchesSearch("revenue", m)).toBe(true);
    expect(metricMatchesSearch("REFUNDS net", m)).toBe(true);
    expect(metricMatchesSearch("umsatz", m)).toBe(true);
    expect(metricMatchesSearch("finance", m, ["Finance"])).toBe(true);
    expect(metricMatchesSearch("churn", m, ["Finance"])).toBe(false);
  });
  it("treats wildcards and quotes as plain text", () => {
    expect(metricMatchesSearch("%", { name: "Revenue" })).toBe(false);
    expect(metricMatchesSearch("100%", { name: "Margin 100% ok" })).toBe(true);
  });
  it("keeps the search in the address", () => {
    expect(tagFilterHref(["a"], false, { q: "net rev" })).toBe("/metrics?tag=a&q=net+rev");
  });
});

describe("recency", () => {
  it("takes only the five words", () => {
    expect(recencyFromParam("week")).toBe("week");
    expect(recencyFromParam(["none"])).toBe("none");
    for (const bad of [undefined, "", "year", "week; drop", "WEEK"]) expect(recencyFromParam(bad)).toBeNull();
  });
  it("counts days from the start of the latest period", () => {
    const t = "2026-12-20";
    expect(recencyMatches("week", "2026-12-14", t)).toBe(true);
    expect(recencyMatches("week", "2026-12-12", t)).toBe(false);
    expect(recencyMatches("month", "2026-11-26", t)).toBe(true);
    expect(recencyMatches("quarter", "2026-09-30", t)).toBe(true);
    expect(recencyMatches("older", "2026-09-20", t)).toBe(true);
    expect(recencyMatches("older", "2026-12-01", t)).toBe(false);
    expect(recencyMatches("none", null, t)).toBe(true);
    expect(recencyMatches("none", "2026-12-01", t)).toBe(false);
    expect(recencyMatches("week", null, t)).toBe(false);
  });
});
