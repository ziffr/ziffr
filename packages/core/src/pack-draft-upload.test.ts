// What a file would do to a Pack Draft (spec 0073, ticket 2; GLOSSARY: Pack Draft), with the Sales forecast Pack.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { comparePackTexts, stillTaken } from "./pack-draft-upload";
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
      "added Metric", "changed About the Starter Kit", "changed Metric", "changed Repeat",
      "removed About the Starter Kit", "removed Metric", "removed Position",
    ]);
    expect(changes.find((c) => c.change === "removed" && c.part === "About the Starter Kit")?.name).toBe("Guide");
  });

  it("names what stood beside a changed item and no longer does", () => {
    const next = changed((p) => { delete p.contents.metrics.find((m) => "per" in m)!.per; });
    expect(comparePackTexts(sales, next).changes).toMatchObject([{ change: "changed", part: "Metric", takesOut: ["its Repeat"] }]);
  });
});

describe("where a Pack Draft's items came from, after an uploaded file", () => {
  const [first, second, third] = (JSON.parse(sales) as Loose).contents.metrics.map((m) => m.key);
  const taken = { [first]: "metric:1", [second]: "metric:2", [third]: "metric:3" };

  it("is kept for items the file leaves as they were, whatever their order or layout", () => {
    expect(stillTaken(sales, changed((p) => p.contents.metrics.reverse()), taken)).toEqual(taken);
  });

  it("is dropped for an item that changed, even beside its description, or is gone", () => {
    const next = changed((p) => {
      p.contents.metrics.find((m) => m.key === first)!.note = "changed";
      p.contents.metrics = p.contents.metrics.filter((m) => m.key !== second);
    });
    expect(stillTaken(sales, next, taken)).toEqual({ [third]: "metric:3" });
  });

  it("is dropped for a key that now stands for another kind of thing, or never stood for one", () => {
    const moved = changed((p) => {
      p.contents.themes = p.contents.metrics.filter((m) => m.key === first);
      p.contents.metrics = p.contents.metrics.filter((m) => m.key !== first);
    });
    expect(stillTaken(sales, moved, { [first]: "metric:1", nothing: "metric:9" })).toEqual({});
  });
});
