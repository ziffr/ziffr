import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classificationProblem, unclassifiedParts } from "@ziffr/pack/audience";
import { packContains, packWorksWith } from "@ziffr/pack/classify";
import { checkPack } from "./pack";
import { INCLUDED_KIT_ADDED } from "./included-pack-order";
import { filterKits, inTab, kitGroups, sortKits, sortsFor, UNCLASSIFIED, withOfferedSystems, type BrowseKit } from "./kit-browse";
import { repoFile } from "./test/repo-file";

const kit = (id: string, over: Partial<BrowseKit> = {}): BrowseKit => ({ id, name: id, installed: false, author: "ziffr", priced: false, worksWith: [], contains: ["metrics"], ...over });
const values = (kits: BrowseKit[], filter: Parameters<typeof kitGroups>[1], group: string) => kitGroups(kits, filter).find((g) => g.group === group)?.options ?? [];
const ids = (kits: BrowseKit[]) => kits.map((k) => k.id);

describe("Starter Kit filters", () => {
  const sales = kit("sales", { audience: { functions: ["sales"] }, worksWith: ["HubSpot"], installed: true });
  const anyOne = kit("any", { audience: { any: ["functions"] } });
  const old = kit("old", { author: "community", priced: true });
  const all = [sales, anyOne, old];

  it("means either within a group, combines groups, and is strict", () => {
    expect(ids(filterKits(all, { functions: ["sales", "finance"] }))).toEqual(["sales", "any"]);
    expect(filterKits(all, { functions: ["sales"], price: ["paid"] })).toEqual([]);
    expect(filterKits(all, { worksWith: ["HubSpot"] })).toEqual([sales]);
  });

  it("lets Any match every value and keeps Unclassified for files that say neither", () => {
    expect(ids(filterKits(all, { functions: ["finance"] }))).toEqual(["any"]);
    expect(ids(filterKits(all, { functions: [UNCLASSIFIED] }))).toEqual(["old"]);
    expect(values(all, {}, "functions").find((o) => o.value === UNCLASSIFIED)).toEqual({ value: UNCLASSIFIED, count: 1, more: false });
  });

  it("puts values past the fifth behind More, but never Unclassified or a ticked one", () => {
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((s) => kit(s, { worksWith: [s.toUpperCase()] }));
    const options = values([...many, kit("none")], { worksWith: ["G"] }, "worksWith");
    expect(options.filter((o) => o.more).map((o) => o.value)).toEqual(["F"]);
    const functions = values(["sales", "marketing", "finance", "operations", "customer_support", "people"].map((f) => kit(f, { audience: { functions: [f] as never } })).concat(kit("none")), {}, "functions");
    expect(functions.at(-1)).toEqual({ value: UNCLASSIFIED, count: 1, more: false });
    expect(functions.filter((o) => o.more)).toHaveLength(1);
  });

  it("has tabs for favourites, installed and the Workspace's own", () => {
    expect(inTab(all, "favourites", new Set(["old"]))).toEqual([old]);
    expect(inTab(all, "installed", new Set())).toEqual([sales]);
    expect(inTab([sales, { ...anyOne, ours: true }], "ours", new Set())).toHaveLength(1);
  });

  it("sorts by name or newest, and leaves Suggested as given", () => {
    const list = [kit("b", { published: "2026-01-01" }), kit("c"), kit("a", { published: "2026-02-01" })];
    expect(ids(sortKits(list, "suggested"))).toEqual(["b", "c", "a"]);
    expect(ids(sortKits(list, "az"))).toEqual(["a", "b", "c"]);
    expect(ids(sortKits(list, "newest"))).toEqual(["a", "b", "c"]);
  });
});

describe("Ziffr's own kits", () => {
  const files = readdirSync(repoFile("packs")).filter((f) => f.endsWith(".pack.json"));
  it.each(files)("%s says whom it is for and has a date for Newest", (file) => {
    const checked = checkPack(readFileSync(repoFile(`packs/${file}`), "utf8"));
    if (!checked.ok) throw new Error(checked.problems[0].message);
    expect(classificationProblem(checked.pack.audience)).toBeNull();
    expect(unclassifiedParts(checked.pack.audience)).toEqual([]);
    expect(packContains(checked.pack)).toContain("metrics");
    expect(INCLUDED_KIT_ADDED[checked.pack.id]).toBeDefined();
  });

  it("reads Works With from the file's Automation Templates", () => {
    const checked = checkPack(readFileSync(repoFile("packs/subscription-billing.pack.json"), "utf8"));
    expect(checked.ok && packWorksWith(checked.pack)).toEqual(["Stripe", "Zuora"]);
  });
});

describe("Starter Kit counts and systems (spec 0141)", () => {
  it("offers a sort by a count only when some kit has it, and puts kits without one last", () => {
    expect(sortsFor([kit("a")])).toEqual(["suggested", "az", "newest"]);
    expect(sortsFor([kit("a", { installs: 0, favourites: 0, ratingCount: 0 })])).toEqual(["suggested", "az", "newest", "favourites", "installs", "rating"]);
    const kits = [kit("none"), kit("one", { ratingCount: 1, ratingAverage: 5, installs: 2 }), kit("many", { ratingCount: 40, ratingAverage: 4.6, installs: 9 }), kit("bad", { ratingCount: 3, ratingAverage: 1 })];
    expect(ids(sortKits(kits, "rating"))).toEqual(["many", "one", "bad", "none"]);
    expect(ids(sortKits(kits, "installs")).slice(0, 2)).toEqual(["many", "one"]);
  });

  it("filters by a system only when a template knows it or two publishers name it", () => {
    const kits = [kit("ann/a", { worksWith: ["HubSpot", "Our Tool", "Shared"] }), kit("ann/b", { worksWith: ["Our Tool"] }), kit("bob/c", { worksWith: ["shared"] })];
    expect(withOfferedSystems(kits).map((k) => k.systems)).toEqual([["HubSpot", "Shared"], [], ["Shared"]]);
  });
});
