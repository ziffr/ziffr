import { describe, expect, it } from "vitest";
import { best, CATALOG_ALIASES, groupSuggestions, score, words } from "./metric-match";

const cat = ["Customer satisfaction", "Customer complaints", "Revenue", "Monthly recurring revenue", "Churn rate", "Net Promoter Score", "Café sales"].map((name) => ({ item: name, name, aliases: CATALOG_ALIASES[name.toLowerCase()] }));

describe("metric matching", () => {
  it("ignores case and accents", () => {
    expect(words("Café  SALES!")).toEqual(["cafe", "sales"]);
    expect(best("cafe", cat, 3)).toEqual(["Café sales"]);
  });
  it("finds short forms by word prefixes", () => {
    expect(best("cust sat", cat, 3)[0]).toBe("Customer satisfaction");
  });
  it("finds aliases", () => {
    expect(best("csat", cat, 3)).toEqual(["Customer satisfaction"]);
    expect(best("mrr", cat, 3)).toEqual(["Monthly recurring revenue"]);
    expect(best("nps", cat, 3)).toEqual(["Net Promoter Score"]);
    expect(best("churn", cat, 3)).toEqual(["Churn rate"]);
  });
  it("ranks an exact word before a prefix, and a name that starts with it before one that only contains it", () => {
    expect(best("revenue", cat, 3)).toEqual(["Revenue", "Monthly recurring revenue"]);
    expect(score("rev", "Revenue")).toBeLessThan(score("revenue", "Revenue"));
  });
  it("needs every typed word and at least two letters", () => {
    expect(best("cust xyz", cat, 3)).toEqual([]);
    expect(best("c", cat, 3)).toEqual([]);
    expect(best("   ", cat, 3)).toEqual([]);
  });
  it("offers at most five in all, from at most three groups", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ item: i, name: `Sales ${i}` }));
    const g = groupSuggestions("sales", many, many, many);
    expect(g.own.length + g.catalog.length + g.packs.length).toBeLessThanOrEqual(5);
    expect(g.own).toHaveLength(2);
    expect(g.catalog.length).toBeGreaterThan(0);
  });
});
