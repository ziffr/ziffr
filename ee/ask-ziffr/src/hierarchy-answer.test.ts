// The reads Ask Ziffr makes itself to find a named Hierarchy Item (GLOSSARY: Ask Ziffr, Hierarchy Item): within the question's time,
// once per question and no more than the step cap.
import { describe, expect, it } from "vitest";
import { hierarchyAnswer, readForAsker, readLevels } from "./hierarchy-answer";
import type { Writer } from "./compose";
import { CAPS, newFacts, type Facts, type MetricFact, type RunTool } from "./tools";

/** A chain of items, each with one below, which counts the reads. */
function chain() {
  const calls: string[] = [];
  const run: RunTool = async (name, input, facts) => {
    calls.push(name === "list_hierarchies" ? name : String(input.item_id));
    if (name === "list_hierarchies") return JSON.stringify({ hierarchies: [{ name: "Chain", items: [{ item_id: "0", name: "Item0" }] }] });
    const n = Number(input.item_id);
    const row = (i: number) => ({ itemId: String(i), name: `Item${i}`, ref: `t${i}`, hasBelow: true });
    facts.reads.push({ numberId: "n", period: "2026-11-01", rows: [row(n), row(n + 1)], notShown: null, changes: [], highest: null, missing: [] });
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

/** Facts after one read of "Top" with two items below, plus a visible Metric that was never fetched. */
function oneRead(more: { highest?: string | null; notShown?: boolean } = {}): Facts {
  const facts = newFacts();
  for (const [ref, text] of [["t1", "Top: 3"], ["t2", "A: 1"], ["t3", "B: 2"], ["t4", "More items are not shown."]]) facts.takeaways.set(ref!, { ref: ref!, text: text!, strength: null, footer: null, plain: true });
  const row = (itemId: string, ref: string) => ({ itemId, name: itemId, ref, hasBelow: false });
  facts.hierarchy = true;
  facts.reads.push({ numberId: "n", period: "2026-11-01", rows: [row("top", "t1"), row("a", "t2"), row("b", "t3")], notShown: more.notShown ? "t4" : null, changes: [], highest: more.highest ?? null, missing: [] });
  facts.metrics.set("seen", { slug: "seen", name: "Seen", period: "month", unit: null, unit_position: null, decimals: null, values: new Map(), fetched: false, ranges: [] } satisfies MetricFact);
  return facts;
}
const writer: Writer = { value: (_f, v) => String(v), period: (_f, p) => p, resolve: async (_f, d) => d };
const answer = (facts: Facts, said: { give?: unknown; text?: string }, question = "What is it?") => hierarchyAnswer(facts, writer, "en", question, { text: "", ...said });
const give = (...items: unknown[]) => ({ give: { items } });
const take = (ref: string) => ({ type: "takeaway", ref });
const UNCHECKED = /Part of this I could not check/;
const UNSEEN = "Something asked for is not in the numbers you may see.";

describe("the answer from the model's picks", () => {
  it("returns quickly on an unclosed marker followed by thousands of spaces", async () => {
    const started = Date.now();
    for (const text of ["{{takeaway:" + " ".repeat(50_000), "{{figure:x:" + " ".repeat(5_000), "{{ takeaway : t2 }}" + " {{takeaway:".repeat(5_000)]) await answer(oneRead(), { text });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(await answer(oneRead(), { text: "{{ takeaway : t2 }}" })).toBe("A: 1");
  });

  it("keeps the good picks beside a bad one, and shows the rows read where no Hierarchy line is left", async () => {
    expect(await answer(oneRead(), give(take("t2"), take("t99")))).toBe("A: 1");
    const facts = oneRead();
    facts.takeaways.set("x1", { ref: "x1", text: "Another line.", strength: null, footer: null, plain: true });
    expect((await answer(facts, give(take("t99"), take("x1"))))!.split("\n")).toEqual(["Top: 3", "• A: 1", "• B: 2", "Another line."]);
  });

  it("warns for a visible Metric picked but never fetched, a failed read and picks cut", async () => {
    expect(await answer(oneRead(), give(take("t2"), { type: "figure", metric: "seen" }))).toMatch(UNCHECKED);
    const failed = oneRead();
    failed.failed = true;
    expect(await answer(failed, give(take("t2")))).toMatch(UNCHECKED);
    expect(await answer(oneRead(), give(...Array.from({ length: 31 }, () => take("t2"))))).toMatch(UNCHECKED);
    expect(await answer(oneRead(), give(take("t2")))).not.toMatch(UNCHECKED);
  });

  it("adds the not-shown line where the highest is asked and there is none", async () => {
    expect(await answer(oneRead({ notShown: true }), give(take("t2")), "Which is the biggest?")).toBe("A: 1\nMore items are not shown.");
    expect(await answer(oneRead({ notShown: true }), give(take("t2")))).toBe("A: 1");
  });

  it("says the same one sentence for any pick the asker was not given", async () => {
    for (const metric of ["hidden-but-real", "made-up"]) expect(await answer(oneRead(), give(take("t2"), { type: "figure", metric }))).toBe(`A: 1\n${UNSEEN}`);
  });
});

/** Two Hierarchies, each with an item called Germany, which records the reads made. */
function twins() {
  const reads: Record<string, unknown>[] = [];
  const run: RunTool = async (name, input, facts) => {
    if (name === "list_hierarchies") return JSON.stringify({ hierarchies: [["Sales", "s"], ["Staff", "p"]].map(([n, id]) => ({ name: n, items: [{ item_id: id, name: `${n} top` }] })) });
    reads.push(input);
    const id = String(input.item_id);
    const rows = [{ itemId: id, name: id, ref: "t1", hasBelow: id.length === 1 }, ...(id.length === 1 ? [{ itemId: `${id}-de`, name: "Germany", ref: "t2", hasBelow: false }] : [])];
    facts.reads.push({ numberId: "n", period: "2026-11-01", rows, notShown: null, changes: [], highest: null, missing: [] });
    return "{}";
  };
  return { reads, run };
}
const time = { remainingMs: () => 20_000 };

describe("the item a question names", () => {
  it("is asked about where two Hierarchies hold the name, and taken where the Hierarchy is named", async () => {
    const { reads, run } = twins();
    const facts = newFacts();
    expect(await readForAsker(run, facts, time, "What is the value of Germany?", [])).toBe("More than one item has that name. Which do you mean: Germany in Sales below Sales top; Germany in Staff below Staff top? Name the Hierarchy in your question.");
    expect(facts.unknown).toBe(true);
    expect(reads.map((r) => r.item_id)).toEqual(["s", "p"]);
    expect(await readForAsker(run, newFacts(), time, "What is the Staff value of Germany?", [])).toBe(true);
    expect(reads.at(-1)).toEqual({ item_id: "p-de" });
  });

  it("is read in the year the question names", async () => {
    const { reads, run } = twins();
    await readForAsker(run, newFacts(), time, "What was the Sales value of Germany in March 2024?", []);
    expect(reads.at(-1)).toEqual({ item_id: "s-de", period: "2024-03-01" });
    await readForAsker(run, newFacts(), time, "What was the Sales value of Germany in 2023?", []);
    expect(reads.at(-1)).toEqual({ item_id: "s-de", period: "2023-12-01" });
  });
});

/** One item where the view starts, "Top", with "A" below it, which has "A1" below; "A" is read as `below` says. */
function twoLevels(below: { numberId?: string; period?: string } = {}) {
  const run: RunTool = async (name, input, facts) => {
    if (name === "list_hierarchies") return JSON.stringify({ hierarchies: [{ name: "H", items: [{ item_id: "top", name: "Top" }] }] });
    const id = String(input.item_id);
    const [under, at] = id === "top" ? ["a", {}] : ["a1", below];
    const row = (itemId: string) => {
      const ref = `${itemId}-${facts.takeaways.size}`;
      facts.takeaways.set(ref, { ref, text: `${itemId} read at ${id}`, strength: null, footer: null, plain: true });
      return { itemId, name: itemId.toUpperCase(), ref, hasBelow: itemId === "a" };
    };
    facts.hierarchy = true;
    facts.reads.push({ numberId: "n", period: "2026-11-01", ...at, rows: [row(id), row(under!)], notShown: null, changes: [], highest: null, missing: [] });
    return "{}";
  };
  return async (question: string, lang: "en" | "de" = "en") => {
    const facts = newFacts(), budget = { remainingMs: () => 20_000 };
    const drill = await readLevels(run, facts, budget, question);
    return (await hierarchyAnswer(facts, writer, lang, question, null, drill))!.split("\n");
  };
}

describe("a drill-down", () => {
  it("says first that it starts where the view starts, the same for a hidden name and a made-up one", async () => {
    const hidden = await twoLevels()("Drill down two levels below Hidden Region.");
    expect(hidden[0]).toBe("This is where your view starts.");
    expect(await twoLevels()("Drill down two levels below Atlantis.")).toEqual(hidden);
    expect((await twoLevels()("Zwei Ebenen unter Atlantis.", "de"))[0]).toBe("Hier beginnt Ihre Ansicht.");
    expect((await twoLevels()("Drill down two levels below Top."))[0]).toBe("top read at top");
  });

  it("treats a read below of another number or month as not read, and says not every level is shown", async () => {
    for (const other of [{ numberId: "m" }, { period: "2026-10-01" }]) {
      const lines = await twoLevels(other)("Drill down two levels below Top.");
      expect(lines.slice(0, 2)).toEqual(["top read at top", "• a read at top"]);
      expect(lines.join("\n")).not.toContain("read at a\n");
      expect(lines.join("\n")).not.toContain("a1");
      expect(lines.at(-1)).toMatch(/^Not every level asked for below is shown here/);
    }
  });
});
