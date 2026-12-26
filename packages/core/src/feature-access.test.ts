// Feature Access's pure rules (spec 0081): how an override and a plan combine, expiry and lapse, the registry, and a check
// that no code reads a key the registry does not define.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import type { CloudCaller } from "./cloud-api";
import { FEATURES, featureAccess, featureDefinition, InvalidFeatureInput, setCloudFeatureAccount, featureValueFits, licenseFloor, resolveFeature, UnknownFeatureKey, withoutCloud } from "./feature-access";
import { findRepoRoot } from "./internal/repo-root.test-helper";

const now = new Date("2027-03-01T12:00:00Z");

describe("resolveFeature", () => {
  it("is off without a plan or an override", () => {
    expect(resolveFeature("release_lists", { size: null, override: null }, now)).toMatchObject({ value: false, source: "default", lapsed: false });
    expect(resolveFeature("release_list_recipients", { size: null, override: null }, now)).toMatchObject({ value: 0, source: "default" });
  });
  it("takes the plan's value, and a live override replaces it", () => {
    expect(resolveFeature("release_list_recipients", { size: 10, override: null }, now)).toMatchObject({ value: 10, source: "size" });
    expect(resolveFeature("release_list_recipients", { size: 10, override: { value: 3, endsAt: null } }, now)).toMatchObject({ value: 3, source: "override" });
    expect(resolveFeature("release_lists", { size: false, override: { value: true, endsAt: "2027-04-01T00:00:00Z" } }, now)).toMatchObject({ value: true, source: "override" });
  });
  it("lets an ended override count for nothing and tells the lapse", () => {
    const ended = { value: true, endsAt: "2027-02-01T00:00:00Z" };
    expect(resolveFeature("release_lists", { size: null, override: ended }, now)).toMatchObject({ value: false, source: "default", lapsed: true });
    expect(resolveFeature("release_lists", { size: true, override: ended }, now)).toMatchObject({ value: true, source: "size", lapsed: false });
  });
});

describe("-1 is no limit (spec 0087)", () => {
  const free = { size: null, override: null };
  it("beats a plan that sets a limit, as an override and as a License, and a plan of -1 is no limit too", () => {
    expect(resolveFeature("workspace_metrics", { size: 5, override: { value: -1, endsAt: null } }, now)).toMatchObject({ value: null, source: "override" });
    expect(resolveFeature("workspace_metrics", { size: -1, override: null }, now)).toMatchObject({ value: null, source: "size" });
    expect(resolveFeature("workspace_metrics", { ...free, license: { value: -1, endsAt: null } }, now)).toMatchObject({ value: null, source: "license" });
    expect(resolveFeature("workspace_metrics", { ...free, grandfather: { value: -1, until: "2028-01-01T00:00:00Z" } }, now)).toMatchObject({ value: null, source: "grandfather" });
  });
  it("leaves 0 as none allowed and a flag alone", () => {
    expect(resolveFeature("workspace_metrics", { size: 5, override: { value: 0, endsAt: null } }, now)).toMatchObject({ value: 0, source: "override" });
    expect(resolveFeature("release_lists", { size: true, override: null }, now)).toMatchObject({ value: true });
  });
});

describe("an account-only key (partner_edition)", () => {
  const on = { value: true, endsAt: null };
  it("is given by an override alone: a plan, a License and a grandfather source count for nothing", () => {
    const none = { size: null, override: null };
    expect(resolveFeature("partner_edition", { ...none, size: true }, now)).toMatchObject({ value: false, source: "default" });
    expect(resolveFeature("partner_edition", { ...none, license: on }, now)).toMatchObject({ value: false, source: "default" });
    expect(resolveFeature("partner_edition", { ...none, grandfather: { value: true, until: "2028-01-01T00:00:00Z" } }, now)).toMatchObject({ value: false });
    expect(resolveFeature("partner_edition", { ...none, override: on }, now)).toMatchObject({ value: true, source: "override" });
  });
  it("stays off without Ziffr Cloud while licensing is not enforced, unlike kit_tools", () => {
    expect(withoutCloud("partner_edition", now)).toMatchObject({ value: false });
    expect(withoutCloud("kit_tools", now)).toMatchObject({ value: true });
  });
});

describe("licenseFloor", () => {
  it("ignores a License number that is not a whole number from 0 to 1,000,000,000 (or -1)", () => {
    for (const bad of [NaN, Infinity, -2, 1.5, 1_000_000_001]) expect(licenseFloor("number", bad, 5)).toBe(5);
    expect(licenseFloor("number", 10, 5)).toBe(10);
  });
  it("reads -1 as no limit, above any free limit and the free no limit alike", () => {
    expect(licenseFloor("number", -1, 5)).toBeNull();
    expect(licenseFloor("number", -1, null)).toBeNull();
    expect(licenseFloor("number", 0, 5)).toBe(5);
  });
});

describe("the registry", () => {
  it("defines the keys, and reading another is an error", () => {
    expect(Object.keys(FEATURES).sort()).toEqual(["analyses_paid", "analysis_recipes", "ask_with_own_key", "goals_ratings", "guests", "hierarchies", "kit_tools", "metric_pool", "organisation_admin", "own_powerpoint", "partner_edition", "peer_standing_peers", "people", "promotion", "release_list_recipients", "release_lists", "workspace_metrics", "workspaces"]);
    expect(() => featureDefinition("nope")).toThrow(UnknownFeatureKey);
    expect(() => featureDefinition("constructor")).toThrow(UnknownFeatureKey);
    expect(() => resolveFeature("__proto__", { size: null, override: null })).toThrow(UnknownFeatureKey);
  });
  it("takes values of the key's kind only", () => {
    expect(featureValueFits("release_lists", true)).toBe(true);
    expect(featureValueFits("release_lists", 1)).toBe(false);
    expect(featureValueFits("release_list_recipients", 5)).toBe(true);
    expect(featureValueFits("release_list_recipients", -1)).toBe(true);
    expect(featureValueFits("release_list_recipients", -2)).toBe(false);
    expect(featureValueFits("release_list_recipients", 1_000_000_001)).toBe(false);
    expect(featureValueFits("release_list_recipients", 1.5)).toBe(false);
    expect(featureValueFits("release_list_recipients", true)).toBe(false);
  });
  it("is the only place keys come from: every key read in the code is defined", () => {
    const root = findRepoRoot(__dirname);
    const files: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        if (n === "node_modules" || n === ".next" || n.startsWith(".")) continue;
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && !p.endsWith("packages/core/src/feature-access.ts")) files.push(p);
      }
    };
    for (const d of ["packages/core/src", "apps/web/src", "ee"]) { try { walk(join(root, d)); } catch { /* no such folder */ } }
    const used = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/\b(?:featureAccess|assertFeature|accountFeatureAccess)\(\s*[^,()]*,\s*"([^"]+)"/g)) used.add(m[1]);
    for (const k of used) expect(Object.keys(FEATURES), `"${k}" is read but not defined`).toContain(k);
  });
});

describe("without Ziffr Cloud", () => {
  it("has everything on, even for a Workspace that has no Owner (no database is read)", async () => {
    vi.stubEnv("ZIFFR_CLOUD_KEY", "");
    const actor = { workspaceId: "w-none" } as unknown as Actor;
    expect(await featureAccess(actor, "release_lists")).toMatchObject({ value: true, source: "default" });
    expect(await featureAccess(actor, "release_list_recipients")).toMatchObject({ value: null, source: "default" });
    vi.unstubAllEnvs();
  });
});

describe("a push that is not valid", () => {
  const caller = {} as CloudCaller;
  const ov = (key: string, reason: string) => ({ key, value: true, reason, endsAt: null });
  it("is an InvalidFeatureInput (the route answers 400), for a key twice and a blank reason", async () => {
    await expect(setCloudFeatureAccount(caller, { account: "a", size: null, overrides: [ov("release_lists", "x"), ov("release_lists", "y")] })).rejects.toBeInstanceOf(InvalidFeatureInput);
    await expect(setCloudFeatureAccount(caller, { account: "a", size: null, overrides: [ov("release_lists", "   ")] })).rejects.toBeInstanceOf(InvalidFeatureInput);
  });
});
