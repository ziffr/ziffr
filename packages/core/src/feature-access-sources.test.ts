// Feature Access sources (spec 0087 D1; GLOSSARY: Feature Access, Catalogue, License): the order in which sources name a key
// (override, size, license, grandfather, default), the free defaults, and the rule that a License never takes away what is free.
// Also golden checks that, while LICENSING_ENFORCED is false, existing keys resolve as they did before spec 0087.
import { describe, expect, it } from "vitest";
import { FEATURES, FREE_CATALOGUE_VERSION, resolveFeature, type FeatureKey } from "./feature-access";
import { LICENSING_ENFORCED } from "./licensing";

const now = new Date("2027-03-01T12:00:00Z");
const past = "2027-02-01T00:00:00Z";
const future = "2027-04-01T00:00:00Z";
const none = { size: null, override: null } as const;

describe("the registry's tiers and free defaults", () => {
  it("gives every key a tier and a default of its kind; a paid key defaults to off", () => {
    for (const [key, def] of Object.entries(FEATURES)) {
      expect(["free", "paid"], key).toContain(def.tier);
      if (def.tier === "paid") expect(def.default, key).toBe(def.kind === "flag" ? false : 0);
      if (def.kind === "flag") expect(typeof def.default, key).toBe("boolean");
      else expect(def.default === null || Number.isInteger(def.default), key).toBe(true);
    }
    expect(FREE_CATALOGUE_VERSION).toBe(1);
  });
  it("registers the four counted limits with no limit", () => {
    for (const k of ["workspaces", "workspace_metrics", "metric_pool", "people"] as const) {
      expect(FEATURES[k]).toMatchObject({ kind: "number", tier: "free", default: null });
      expect(resolveFeature(k, none, now)).toMatchObject({ value: null, source: "default", lapsed: false });
    }
  });
  it("keeps the licensing gate a constant that is off until ticket 8", () => {
    expect(LICENSING_ENFORCED).toBe(false);
  });
});

describe("the order of sources", () => {
  const all = {
    override: { value: 1, endsAt: future },
    size: 2,
    license: { value: 3, endsAt: future },
    grandfather: { value: 4, until: future },
  };
  const k = "release_list_recipients";
  it("asks override, size, license, grandfather, default, each only when the one before names nothing", () => {
    expect(resolveFeature(k, all, now)).toMatchObject({ value: 1, source: "override" });
    expect(resolveFeature(k, { ...all, override: null }, now)).toMatchObject({ value: 2, source: "size" });
    expect(resolveFeature(k, { ...all, override: null, size: null }, now)).toMatchObject({ value: 3, source: "license", endsAt: future });
    expect(resolveFeature(k, { ...all, override: null, size: null, license: null }, now)).toMatchObject({ value: 4, source: "grandfather", endsAt: future });
    expect(resolveFeature(k, { size: null, override: null, license: null, grandfather: null }, now)).toMatchObject({ value: 0, source: "default" });
  });
  it("lets an ended override, License and grandfather count for nothing and falls through", () => {
    const ended = { override: { value: 1, endsAt: past }, size: null, license: { value: 3, endsAt: past }, grandfather: { value: 4, until: past } };
    expect(resolveFeature(k, ended, now)).toMatchObject({ value: 0, source: "default", lapsed: true });
    expect(resolveFeature(k, { ...ended, grandfather: { value: 4, until: future } }, now)).toMatchObject({ value: 4, source: "grandfather" });
    expect(resolveFeature(k, { ...ended, license: { value: 3, endsAt: future } }, now)).toMatchObject({ value: 3, source: "license" });
  });
  it("tells a lapse only when an override that gave access ended and nothing else gives it", () => {
    const ended = { value: true, endsAt: past };
    expect(resolveFeature("release_lists", { size: null, override: ended }, now)).toMatchObject({ value: false, source: "default", lapsed: true });
    expect(resolveFeature("release_lists", { size: null, override: ended, license: { value: true, endsAt: future } }, now)).toMatchObject({ value: true, source: "license", lapsed: false });
    expect(resolveFeature("release_lists", { size: null, override: { value: false, endsAt: past } }, now)).toMatchObject({ lapsed: false });
  });
  it("treats a License or grandfather with no end as live", () => {
    expect(resolveFeature("release_lists", { size: null, override: null, license: { value: true, endsAt: null } }, now)).toMatchObject({ value: true, source: "license" });
    expect(resolveFeature("release_lists", { size: null, override: null }, new Date("2099-01-01T00:00:00Z"))).toMatchObject({ source: "default" });
  });
  it("lets a hosted plan lower a number below the free default on purpose", () => {
    expect(resolveFeature("workspaces", { size: 1, override: null }, now)).toMatchObject({ value: 1, source: "size" });
  });
});

describe("a License never takes away what is free", () => {
  it("flags: the License value or the free default", () => {
    expect(resolveFeature("release_lists", { ...none, license: { value: true, endsAt: future } }, now).value).toBe(true);
    expect(resolveFeature("release_lists", { ...none, license: { value: false, endsAt: future } }, now).value).toBe(false);
  });
  it("numbers: the larger of the two, no limit the largest (the free default of a limit key is no limit)", () => {
    // A free limit key whose free default is no limit stays no limit whatever the License says.
    expect(resolveFeature("workspaces", { ...none, license: { value: 3, endsAt: future } }, now)).toMatchObject({ value: null, source: "license" });
    expect(resolveFeature("workspaces", { ...none, license: { value: null, endsAt: future } }, now)).toMatchObject({ value: null, source: "license" });
    // A paid number key's free default is 0: the License's number counts.
    expect(resolveFeature("release_list_recipients", { ...none, license: { value: 25, endsAt: future } }, now).value).toBe(25);
    expect(resolveFeature("release_list_recipients", { ...none, license: { value: null, endsAt: future } }, now).value).toBeNull();
  });
});

describe("golden: existing keys resolve as before spec 0087", () => {
  // The same inputs as the cases of feature-access.test.ts before this change give the same values (only the source word "none" is "default").
  const cases: [FeatureKey, Parameters<typeof resolveFeature>[1], { value: boolean | number | null; source: string; lapsed: boolean }][] = [
    ["release_lists", { size: null, override: null }, { value: false, source: "default", lapsed: false }],
    ["release_list_recipients", { size: null, override: null }, { value: 0, source: "default", lapsed: false }],
    ["release_list_recipients", { size: 10, override: null }, { value: 10, source: "size", lapsed: false }],
    ["release_list_recipients", { size: 10, override: { value: 3, endsAt: null } }, { value: 3, source: "override", lapsed: false }],
    ["release_lists", { size: false, override: { value: true, endsAt: future } }, { value: true, source: "override", lapsed: false }],
    ["release_lists", { size: null, override: { value: true, endsAt: past } }, { value: false, source: "default", lapsed: true }],
    ["release_lists", { size: true, override: { value: true, endsAt: past } }, { value: true, source: "size", lapsed: false }],
    ["release_lists", { size: false, override: { value: true, endsAt: past } }, { value: false, source: "size", lapsed: true }],
  ];
  it.each(cases)("%s %j", (key, inputs, want) => {
    expect(resolveFeature(key, inputs, now)).toMatchObject(want);
  });
});
