// The rules of a Hierarchy's tree and of a tree file (GLOSSARY: Hierarchy, Hierarchy Item; spec 0131).
import { describe, expect, it } from "vitest";
import { HIERARCHY_LIMITS, hierarchyName, inTreeOrder, monthOf, placesFrom, placesIn, placesUntil, treeIn, treeProblem, type Place } from "./tree";
import { readTreeFile, TREE_FILE_TEMPLATE } from "./tree-file";

const at = (itemId: string, parentId: string | null, from = "2026-01-01", last: string | null = null): Place => ({ itemId, parentId, from, last });
const chain = (n: number) => Array.from({ length: n }, (_, i) => at(String(i), i === 0 ? null : String(i - 1)));
const name = (id: string) => `item ${id}`;

describe("a tree", () => {
  it("takes twelve levels and refuses thirteen", () => {
    expect(treeProblem(chain(12), name)).toBeNull();
    expect(treeProblem(chain(13), name)).toContain("at most 12 levels");
  });
  it("refuses a circle, two parents, a missing parent and more than 1,000 items", () => {
    expect(treeProblem([at("a", "b"), at("b", "a")], name)).toContain("no circles");
    expect(treeProblem([at("a", null), at("b", null), at("c", "a"), at("c", "b")], name)).toContain("two parents");
    expect(treeProblem([at("a", "x")], name)).toContain("not in the Hierarchy");
    expect(treeProblem(Array.from({ length: HIERARCHY_LIMITS.items + 1 }, (_, i) => at(String(i), null)), name)).toContain("at most 1,000 items");
  });
  it("finds a circle that only a later month has", () => {
    expect(treeProblem([at("a", null, "2026-01-01", "2026-05-01"), at("b", "a"), at("a", "b", "2026-06-01")], name)).toContain("no circles");
  });
  it("keeps earlier months in place when an item moves or ends", () => {
    const own = [at("c", "a")];
    const moved = placesFrom(own, "c", "b", "2026-04-01");
    expect(placesIn(moved, "2026-03-01")).toEqual([at("c", "a", "2026-01-01", "2026-03-01")]);
    expect(placesIn(moved, "2026-04-01")).toEqual([at("c", "b", "2026-04-01")]);
    expect(placesUntil(moved, "2026-03-01")).toEqual([at("c", "a", "2026-01-01", "2026-02-01")]);
    expect(placesUntil(own, "2026-01-01")).toEqual([]);
    expect(placesFrom([at("c", "a", "2026-01-01", "2026-09-01")], "c", "b", "2026-04-01").at(-1)!.last).toBe("2026-09-01");
  });
  it("reads a month", () => {
    expect([monthOf("2026-03"), monthOf("2026-13"), monthOf(3)]).toEqual(["2026-03-01", null, null]);
  });
});

describe("a tree file", () => {
  const error = (text: string) => {
    const read = readTreeFile(text);
    return "error" in read ? read.error : null;
  };
  it("reads the template, with any delimiter and a byte order mark", () => {
    expect(readTreeFile(TREE_FILE_TEMPLATE)).toMatchObject({ rows: { length: 5 } });
    expect(readTreeFile("﻿Item;Parent;Owner email\nA;;X@Y.de")).toEqual({ rows: [{ name: "A", parent: null, ownerEmail: "x@y.de" }] });
  });
  it("refuses two parents, a repeat, a parent without a row and too many items", () => {
    expect(error("Item,Parent\nA,\nB,\nC,A\nc,B")).toContain("two parents");
    expect(error("Item,Parent\nA,\na,")).toContain("twice");
    expect(error("Item,Parent\nA,Z")).toContain("no row of its own");
    expect(error("Item,Parent\n" + Array.from({ length: 1001 }, (_, i) => `i${i},`).join("\n"))).toContain("at most 1,000 items");
    expect(error("Name\nA")).toContain("Item and Parent");
  });
});

describe("a tree in a month", () => {
  it("lists each item under its parent, siblings by name", () => {
    const items = ["g", "z", "a", "c"].map((id) => ({ id, name: id }));
    const places = [at("g", null), at("z", "g"), at("a", "g"), at("c", "z", "2026-05-01")];
    expect(treeIn({ items, places }, "2026-01-01").map((r) => [r.item.id, r.level])).toEqual([["g", 1], ["a", 2], ["z", 2]]);
  });
});

describe("access grants", () => {
  it("follow the tree, then the name, with items outside the month last", () => {
    const grants = [["x", "Ann"], ["b", "Zoe"], ["a", "Bo"], ["b", "Al"]].map(([itemId, who]) => ({ itemId, who }));
    expect(inTreeOrder(grants, ["a", "b"], (g) => g.who).map((g) => g.who)).toEqual(["Bo", "Al", "Zoe", "Ann"]);
  });
});

describe("a name", () => {
  it("is stored tidied, up to 120 characters, and refused when it is not plain text", () => {
    expect(hierarchyName("  North\n  East ", "the item")).toEqual({ name: "North East" });
    for (const bad of ["a\u202eb", "a\u200bb", "x".repeat(121), "   ", 7]) expect(hierarchyName(bad, "the item")).toHaveProperty("error");
    expect(readTreeFile("Item,Parent\nA\u202e,")).toHaveProperty("error");
  });
});
