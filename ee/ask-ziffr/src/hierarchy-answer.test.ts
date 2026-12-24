// The reads Ask Ziffr makes itself to find a named Hierarchy Item (GLOSSARY: Ask Ziffr, Hierarchy Item): within the question's time,
// once per question and no more than the step cap.
import { describe, expect, it } from "vitest";
import { readForAsker } from "./hierarchy-answer";
import { CAPS, newFacts, type RunTool } from "./tools";

/** A chain of items, each with one below, which counts the reads. */
function chain() {
  const calls: string[] = [];
  const run: RunTool = async (name, input, facts) => {
    calls.push(name === "list_hierarchies" ? name : String(input.item_id));
    if (name === "list_hierarchies") return JSON.stringify({ hierarchies: [{ items: [{ item_id: "0", name: "Item0" }] }] });
    const n = Number(input.item_id);
    const row = (i: number) => ({ itemId: String(i), name: `Item${i}`, ref: `t${i}`, hasBelow: true });
    facts.reads.push({ rows: [row(n), row(n + 1)], notShown: null, changes: [], highest: null, missing: [] });
    return "{}";
  };
  return { calls, run };
}
const earlier = ["a", "b", "c"].map((question) => ({ question, answer: "", metricIds: [] })) as never;
const ASKED = "What is the biggest there?";

describe("finding the item a question names", () => {
  it("walks once for the question and all earlier ones, and no further than the step cap", async () => {
    const { calls, run } = chain();
    expect(await readForAsker(run, newFacts(), { remainingMs: () => 20_000 }, ASKED, earlier)).toBe(false);
    expect(calls).toEqual(["list_hierarchies", ...Array.from({ length: CAPS.steps }, (_, i) => String(i))]);
  });

  it("starts no read once the time is up", async () => {
    const none = chain();
    expect(await readForAsker(none.run, newFacts(), { remainingMs: () => 500 }, "What is the value of Item1?", [])).toBe(false);
    expect(none.calls).toEqual([]);
    const some = chain();
    expect(await readForAsker(some.run, newFacts(), { remainingMs: () => (some.calls.length < 3 ? 20_000 : 500) }, "What is the value of Item1?", [])).toBe(false);
    expect(some.calls).toEqual(["list_hierarchies", "0", "1"]);
  });
});
