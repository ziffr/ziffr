// The gate of the paid Analyses without a database (GLOSSARY: Analysis, Method, Feature Access; spec 0116): the registry shape, the
// two lists against the Method picker's real entries, and that nothing free imports from ee/.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EVERYDAY_ANALYSES, PAID_ANALYSES, isPaidAnalysis } from "./analyses-gate";
import { FEATURES, resolveFeature } from "./feature-access";
import { ENTRIES } from "./method-picker";

describe("the registry", () => {
  it("has both keys paid, off by default, an override replacing the plan", () => {
    for (const k of ["analyses_basic", "analyses_paid", "analysis_recipes"] as const) {
      expect(FEATURES[k]).toMatchObject({ kind: "flag", combine: "override_replaces_size", tier: "paid", default: false });
      expect(resolveFeature(k, { size: null, override: null })).toMatchObject({ value: false, source: "default" });
    }
    expect(FEATURES.analyses_paid.description).toBe("Analyses: all sixteen questions of the Method picker and Where does each stand?.");
    expect(FEATURES.analysis_recipes.description).toBe("Analysis Recipes: writing your own analyses and running them.");
  });
  it("leaves peer standing as it was", () => {
    expect(FEATURES.peer_standing_peers).toMatchObject({ kind: "number", tier: "free", default: 3 });
  });
});

describe("the lists", () => {
  it("together are exactly the ids of the picker entries (a new entry must be placed in one list)", () => {
    expect([...EVERYDAY_ANALYSES, ...PAID_ANALYSES].sort()).toEqual(ENTRIES.map((e) => e.id).sort());
  });
  it("holds twelve distinct paid ids, none of them free", () => {
    expect(PAID_ANALYSES).toHaveLength(12);
    expect(new Set(PAID_ANALYSES).size).toBe(12);
    expect(EVERYDAY_ANALYSES).toHaveLength(4);
    for (const id of PAID_ANALYSES) expect((EVERYDAY_ANALYSES as readonly string[]).includes(id)).toBe(false);
    expect(isPaidAnalysis("lag")).toBe(true);
    expect(isPaidAnalysis("forecast")).toBe(false);
    expect(isPaidAnalysis(7)).toBe(false);
  });
  it("names every entry of the Method picker exactly once between them", () => {
    expect(ENTRIES.map((e) => e.id).sort()).toEqual([...EVERYDAY_ANALYSES, ...PAID_ANALYSES].sort());
  });
});

describe("paid only adds", () => {
  it("has no file of the open core importing from ee/", () => {
    // Recursive: methods/, takeaways/ and analysis-recipes/ are part of the open core too.
    const files = (readdirSync(__dirname, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/(^|\/)(node_modules|test)\//.test(f));
    const bad = files.filter((f) => /from\s+["'][^"']*(\.\.\/)+ee\/|from\s+["']@ziffr\/ee/.test(readFileSync(join(__dirname, f), "utf8")));
    expect(bad).toEqual([]);
  });
  it("has no free question named in the code of ee/analyses", () => {
    // The ee package registers by entry id; a free id there would mean free code moved behind the licence.
    const src = join(__dirname, "../../../ee/analyses/src");
    const text = readdirSync(src).filter((n) => /\.ts$/.test(n) && !/\.test\.ts$/.test(n)).map((n) => readFileSync(join(src, n), "utf8")).join("\n");
    for (const free of EVERYDAY_ANALYSES) expect(text.includes(`"${free}"`), free).toBe(false);
  });
});
