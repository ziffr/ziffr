import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePricingPage, syncPlans } from "../src/plans-page.ts";

const page = readFileSync(resolve(import.meta.dirname, "fixtures/pricing.astro"), "utf8");

describe("parsePricingPage", () => {
  it("reads a plan sold on request as having no price", () => {
    const page = readFileSync(join(import.meta.dirname, "fixtures/pricing.astro"), "utf8").replace(/<p class="amount monthly">79[\s\S]*?<p class="amount yearly">790[\s\S]*?<\/p>/, '<p class="amount">Contact us</p>');
    expect(parsePricingPage(page).plans.at(-1)).toMatchObject({ name: "Business", pricePerMonth: null, pricePerYear: null, currency: null });
  });
  it("reads the plans, terms and questions of the page", () => {
    const b = parsePricingPage(page);
    expect(b.plans.map((p) => [p.name, p.pricePerMonth, p.pricePerYear])).toEqual([["Free", 0, 0], ["Founder", 9, 90], ["Team", 19, 190], ["Business", 79, 790]]);
    expect(b.plans[2]?.limits).toEqual(["10 Workspaces", "No limit on numbers or people", "Release Lists, 25 recipients", "All 16 analyses", "Write your own analyses"]);
    expect(b.plans[1]?.limits).toEqual(["3 Workspaces", "50 numbers", "5 people", "The 4 everyday analyses", "Write your own analyses"]);
    expect(b.terms.join(" ")).toMatch(/14 days.*2 months free.*Prices include VAT\. Cancel at any time\./);
    expect(b.faq.length).toBe(5);
    expect(b.faq[1]?.question).toBe("Which analyses are free, and which are not?");
  });
  it("fails loudly when the page shape changes", () => {
    expect(() => parsePricingPage("<html></html>")).toThrow(/shape changed|expected at least/);
    expect(() => parsePricingPage(page.replaceAll("<details>", "<div>"))).toThrow(/no questions/);
    expect(() => parsePricingPage(page.replaceAll('class="amount', 'class="sum'))).toThrow(/lacks/);
  });
});

describe("syncPlans", () => {
  it("keeps the committed file when the page is absent", () => {
    const dir = mkdtempSync(join(tmpdir(), "plans-"));
    const file = join(dir, "plans.json");
    writeFileSync(file, "keep");
    expect(syncPlans(join(dir, "missing.astro"), file)).toBe(false);
    expect(readFileSync(file, "utf8")).toBe("keep");
  });
  it("writes the file when the page exists, and throws on a broken page", () => {
    const dir = mkdtempSync(join(tmpdir(), "plans-"));
    const file = join(dir, "plans.json");
    writeFileSync(join(dir, "p.astro"), page);
    expect(syncPlans(join(dir, "p.astro"), file)).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8")).plans).toHaveLength(4);
    writeFileSync(join(dir, "bad.astro"), "nothing");
    expect(() => syncPlans(join(dir, "bad.astro"), file)).toThrow();
  });
});
