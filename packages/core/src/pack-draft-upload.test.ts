// What a file would do to a Pack Draft (spec 0073, ticket 2; GLOSSARY: Pack Draft), with the Sales forecast Pack.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { comparePackTexts } from "./pack-draft-upload";
import { repoFile } from "./test/repo-file";

const sales = readFileSync(repoFile("packs/sales-forecast.pack.json"), "utf8");
type Item = Record<string, unknown> & { key: string };
type Loose = Record<string, unknown> & { contents: Record<string, Item[]>; positions: Item[]; repeats: Item[] };
const changed = (change: (p: Loose) => void) => {
  const p = JSON.parse(sales) as Loose;
  change(p);
  return JSON.stringify(p, null, 2);
};

describe("comparing a file with a Pack Draft", () => {
  it("says when the text is the same, and when only layout or order differ", () => {
    expect(comparePackTexts(sales, sales)).toEqual({ changes: [], unlisted: "nothing" });
    expect(comparePackTexts(sales, changed(() => {}) + "\n\n")).toEqual({ changes: [], unlisted: "layout" });
    expect(comparePackTexts(sales, changed((p) => p.contents.metrics.reverse()))).toEqual({ changes: [], unlisted: "order" });
  });

  it("names every item, Position and Repeat that is added, changed or removed", () => {
    const next = changed((p) => {
      const [first, second] = p.contents.metrics;
      p.contents.metrics = p.contents.metrics.filter((m) => m !== first);
      p.contents.metrics.push({ ...first, key: "another" });
      delete second.per;
      delete second.submitters;
      p.positions.pop();
      p.repeats[0].name = "Seller";
      delete p.guide;
      p.summary = "Shorter.";
    });
    const { changes, unlisted } = comparePackTexts(sales, next);
    expect(unlisted).toBeNull();
    const said = changes.map((c) => `${c.change} ${c.part}`).sort();
    expect(said).toEqual([
      "added Metric", "changed About the Pack", "changed Metric", "changed Repeat",
      "removed About the Pack", "removed Metric", "removed Position",
    ]);
    expect(changes.find((c) => c.change === "removed" && c.part === "About the Pack")?.name).toBe("Guide");
  });

  it("names what stood beside a changed item and no longer does", () => {
    const next = changed((p) => { delete p.contents.metrics.find((m) => "per" in m)!.per; });
    expect(comparePackTexts(sales, next).changes).toMatchObject([{ change: "changed", part: "Metric", takesOut: ["its Repeat"] }]);
  });
});
