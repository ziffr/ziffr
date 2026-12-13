// The Metric Catalog as the migrations leave it (GLOSSARY: Metric Catalog): every entry is a complete, consistent
// Metric Description, so picking one never yields a Metric that combines or reads wrongly.
import { describe, expect, it } from "vitest";
import { metricCatalog } from "./page-data";
import type { CatalogMetric } from "./types";

// A Workspace with no Pack installed sees only the entries every Workspace has.
const NOWHERE = { workspaceId: "00000000-0000-4000-8000-000000000000" };
const INDUSTRIES = ["saas", "ecommerce", "retail", "manufacturing", "logistics", "construction", "hospitality", "professional_services", "agency"];

describe("metricCatalog", () => {
  it("holds about a hundred Metrics in the business categories, each name once", async () => {
    const items = (await metricCatalog(NOWHERE)) as CatalogMetric[];
    expect(items.length).toBeGreaterThanOrEqual(100);
    expect(new Set(items.map((c) => c.category))).toEqual(new Set(["Finance", "Sales", "Marketing", "Customers", "Operations", "People", "Product", "E-commerce", "Support", "Personal"]));
    expect(new Set(items.map((c) => c.name.toLowerCase())).size).toBe(items.length);
  });
  it("describes each entry fully and consistently", async () => {
    for (const c of (await metricCatalog(NOWHERE)) as CatalogMetric[]) {
      const where = `${c.category} / ${c.name}`;
      expect(c.description, where).toMatch(/^[A-Z].{8,}\.$/);
      expect(c.sources.length, where).toBeGreaterThan(0);
      // A rate cannot be summed over a longer period.
      if (c.format === "percent") expect(c.aggregation, where).toMatch(/^(none|average)$/);
      if (c.target_min !== null && c.target_max !== null) expect(Number(c.target_min), where).toBeLessThanOrEqual(Number(c.target_max));
      for (const i of c.industries ?? []) expect(INDUSTRIES, where).toContain(i);
      for (const s of c.segments ?? []) expect(["b2b", "b2c"], where).toContain(s);
    }
  });
  it("holds about thirty personal Metrics in plain words, with no Target Range set for the person", async () => {
    const personal = ((await metricCatalog(NOWHERE)) as CatalogMetric[]).filter((c) => c.category === "Personal");
    expect(personal.length).toBeGreaterThanOrEqual(30);
    const names = personal.map((c) => c.name);
    for (const n of ["Sleep score", "Resting heart rate", "Steps", "Mood", "Net worth", "Books finished", "Body weight", "Hours of sleep"]) expect(names, n).toContain(n);
    expect(names.filter((n) => n === "Body weight")).toHaveLength(1);
    const added = personal.filter((c) => c.name === "Steps" || c.name === "Net worth" || c.name === "Water");
    expect(added.map((c) => [c.name, c.target_min, c.target_max])).toEqual(expect.arrayContaining([["Steps", null, null], ["Net worth", null, null], ["Water", null, null]]));
    expect(personal.find((c) => c.name === "Net worth")).toMatchObject({ format: "currency", period: "month", aggregation: "last" });
  });
  it("suggests quarterly and yearly Metrics where that is how they are reported", async () => {
    const period = new Map(((await metricCatalog(NOWHERE)) as CatalogMetric[]).map((c) => [c.name, c.period]));
    expect([period.get("Net Promoter Score"), period.get("Headcount"), period.get("Annual revenue target")]).toEqual(["quarter", "quarter", "year"]);
  });
});
