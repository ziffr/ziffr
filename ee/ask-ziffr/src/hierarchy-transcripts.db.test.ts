// The two real runs of Ask Ziffr about a Hierarchy (GLOSSARY: Ask Ziffr, Hierarchy Item, Item Access, Chat Memory) with
// claude-haiku-4-5, replayed: the model's replies as they were sent, plus hostile variants, over the real reads and database, and the
// whole final text asserted. No model is called.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { readVisibleDialog, setAskMemory } from "@ziffr/core/ask-dialog";
import { db } from "../../../packages/core/src/db";
import type { ChatBlock, ChatTurn } from "../../../packages/core/src/model-provider";
import { submitValue } from "../../../packages/core/src/submissions";
import { workspace } from "../../../packages/core/src/test/db-fixtures";
import { createHierarchy, getHierarchy, previewHierarchy } from "../../hierarchies/src/hierarchies";
import { attachNumber, giveItemAccess } from "../../hierarchies/src/numbers";
import { runHierarchySums } from "../../hierarchies/src/sums";
import { realDeps } from "./index";
import { _resetRunning, runAsk, type LoopDeps } from "./loop";
import { newFacts, OutOfTime } from "./tools";

type Ws = Awaited<ReturnType<typeof workspace>>;
let realNow = () => Date.now();
let ws: Ws, owner: Actor, lead: Actor;
const items = new Map<string, string>();
const slugs = new Map<string, string>();
const OCT = "2026-10-01", NOV = "2026-11-01";
const savedKey = process.env.ZIFFR_SECRETS_KEY;

beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
  ws = await workspace("ask-transcripts");
  owner = ws.actor(await ws.person("owner"), "owner");
  lead = ws.actor(await ws.person("member"), "member");
  await db().from("workspace_model_keys").insert({ workspace_id: ws.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd" }).throwOnError();
  await setAskMemory(owner, "24h");
  const file = "Item,Parent,Owner email\nNorthwind Group,,\nCentral Europe,Northwind Group,\nAustria,Central Europe,\nGermany,Central Europe,\nNordics,Northwind Group,\nNorway,Nordics,\nSweden,Nordics,\nSouthern Europe,Northwind Group,\nItaly,Southern Europe,\nSpain,Southern Europe,\n";
  const tree = { name: "Sales", from: "2026-01", file };
  const id = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, id)).items) items.set(i.name, i.id);
  const revenue = (await attachNumber(owner, { hierarchyId: id, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Northwind Group"), personId: owner.personId });
  await giveItemAccess(owner, { itemId: items.get("Nordics"), personId: lead.personId });
  await db().from("metrics").update({ created_at: "2026-01-02T00:00:00Z" }).eq("hierarchy_number_id", revenue).throwOnError();
  const cells = (await db().from("metrics").select("id, slug, hierarchy_item_id").eq("hierarchy_number_id", revenue).throwOnError()).data!;
  for (const [name, itemId] of items) slugs.set(name, cells.find((c) => c.hierarchy_item_id === itemId)!.slug as string);
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  // Spain has not delivered November.
  const codes = new Map<string, string>();
  for (const [item, period, n] of [["Austria", OCT, 100], ["Germany", OCT, 400], ["Italy", OCT, 200], ["Spain", OCT, 120], ["Norway", OCT, 90], ["Sweden", OCT, 150], ["Austria", NOV, 110], ["Germany", NOV, 440], ["Italy", NOV, 210], ["Norway", NOV, 95], ["Sweden", NOV, 160]] as const) {
    const code = codes.get(item) ?? (await ws.token(cells.find((c) => c.hierarchy_item_id === items.get(item))!.id as number, owner.personId!));
    codes.set(item, code);
    await submitValue({ source: "api", sender: code, text: String(n), value: { value: n }, period }, quiet);
  }
  await runHierarchySums();
});
afterAll(async () => {
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
  await ws.cleanup();
});

const use = (name: string, input: Record<string, unknown>): ChatBlock => ({ type: "tool_use", id: `tu_${name}_${Math.random()}`, name, input });
const turn = (...blocks: ChatBlock[]): ChatTurn => ({ result: "ok", blocks, stop: "tool_use", inputTokens: 100, outputTokens: 50 });
const say = (text: string): ChatTurn => ({ result: "ok", blocks: [{ type: "text", text }], stop: "end_turn", inputTokens: 100, outputTokens: 50 });
const list = () => turn(use("list_hierarchies", {}));
const read = (...names: string[]) => turn(...names.map((n) => use("get_hierarchy_item", { item_id: items.get(n), period: NOV })));
const wrongId = () => turn(use("get_hierarchy_item", { item_id: "northwind-group", period: NOV }));
const takeaways = (...refs: string[]) => turn(use("give_answer", { items: refs.map((ref) => ({ type: "takeaway", ref })) }));

async function ask(who: Actor, question: string, steps: (ChatTurn | (() => ChatTurn))[]) {
  _resetRunning();
  const deps: LoopDeps = {
    ...realDeps,
    openKey: async () => ({ kind: "ready", provider: "anthropic", key: "sk-test", capPerson: 300, capWorkspace: 3000 }),
    claim: async () => ({ ok: true }),
    record: async () => {},
    quality: async () => "fast",
    now: () => realNow(),
    chat: async () => { const s = steps.shift(); return s === undefined ? { result: "unavailable" } : typeof s === "function" ? s() : s; },
  };
  return ((await runAsk(deps, who, question, "slack")) as { text: string }).text;
}

const TOTAL = "Northwind Group, Revenue, November 2026: 1,015 so far, 5 of 6 in, not the total";
const CENTRAL = "Central Europe, Revenue, November 2026: 550 added up, 2 of 2 in";
const NORDICS = "Nordics, Revenue, November 2026: 255 added up, 2 of 2 in";
const SOUTH = "Southern Europe, Revenue, November 2026: 210 so far, 1 of 2 in, not the total";
const value = (n: string, v: number) => `${n}, Revenue, November 2026: ${v}`;
const REGIONS = [TOTAL, `• ${CENTRAL}`, `• ${NORDICS}`, `• ${SOUTH}`].join("\n");
const HIGHEST = "Highest directly below Northwind Group, Revenue, November 2026 so far (not every figure is in): Central Europe, 550";
const HIGHEST_NORDICS = "Highest directly below Nordics, Revenue, November 2026: Sweden, 160";
const COUNTRIES = [CENTRAL, `• ${value("Austria", 110)}`, `• ${value("Germany", 440)}`].join("\n");
const NORDIC_LINES = [NORDICS, `• ${value("Norway", 95)}`, `• ${value("Sweden", 160)}`].join("\n");
const TREE = [
  TOTAL, `• ${CENTRAL}`, `  • ${value("Austria", 110)}`, `  • ${value("Germany", 440)}`,
  `• ${NORDICS}`, `  • ${value("Norway", 95)}`, `  • ${value("Sweden", 160)}`,
  `• ${SOUTH}`, `  • ${value("Italy", 210)}`, `  • Spain, Revenue, November 2026: no value recorded`,
].join("\n");
const MISSING = /^Missing below Northwind Group, Revenue, November 2026: Southern Europe \/ Spain: asked owner[^\n]*$/;

describe("the owner's run, as the model sent it", () => {
  it("Q1: a figure marker inside a sentence with typed counts is the total's line, not a warning", async () => {
    const q = "What is the total revenue at the top of the Sales hierarchy for the latest period?";
    const said = () => say(`The total revenue at the top of the Sales hierarchy (Northwind Group) for {{period:${NOV}}} is {{figure:${slugs.get("Northwind Group")}:${NOV}}}, but this is not yet the complete total — 5 of 6 regions have reported so far.`);
    expect(await ask(owner, q, [list(), read("Northwind Group"), said()])).toBe(TOTAL);
  });

  it("Q2: regions and biggest, one line each, no warning; a marker list on one line too", async () => {
    const q = "Which regions make up the Northwind Group revenue in November, and which is the biggest?";
    const answer = `${REGIONS}\n${HIGHEST}`;
    expect(await ask(owner, q, [list(), read("Northwind Group"), say(`{{takeaway:t1}}\n\nThe Northwind Group revenue in {{period:${NOV}}} is made up of four regions:\n\n- {{takeaway:t2}}\n- {{takeaway:t3}}\n- {{takeaway:t4}}\n\n{{takeaway:t10}}`)])).toBe(answer);
    expect(await ask(owner, q, [read("Northwind Group"), say("{{takeaway:t1}} {{takeaway:t2}} {{takeaway:t3}} {{takeaway:t4}}")])).toBe(answer);
  });

  it("Q3: who has not delivered", async () => {
    const q = "Who has not delivered their Sales revenue for November yet?";
    for (const said of [say("{{takeaway:t9}}"), say("Spain has not delivered."), say("{{takeaway:t99}}"), takeaways("missing")]) {
      expect(await ask(owner, q, [wrongId(), list(), read("Northwind Group"), said])).toMatch(MISSING);
    }
  });

  it("Q4: a drill-down run together on one line comes as one line per item, from the top", async () => {
    const q = "Drill down from Northwind Group two levels for November: each region and the countries below it.";
    const reads = () => [list(), read("Northwind Group"), read("Central Europe", "Nordics", "Southern Europe")];
    for (const said of [say("{{takeaway:t11}} {{takeaway:t12}} {{takeaway:t13}}"), say("Here is the drill-down.")]) {
      expect(await ask(owner, q, [...reads(), said])).toBe(TREE);
    }
  });

  it("Q4: guessed ids, then only the regions read: Ziffr reads the countries itself", async () => {
    const q = "Drill down from Northwind Group two levels for November: each region and the countries below it.";
    const guesses = () => turn(...["northwind-group", "central-europe", "nordics", "southern-europe"].map((id) => use("get_hierarchy_item", { item_id: id, period: NOV })));
    const cannot = say("I can show the regions under Northwind Group, but I've used all my steps and cannot drill down another level to show the countries below each region. Here is what I found:\n\nThe regions making up Northwind Group are:\n\n- {{takeaway:t2}} Central Europe\n- {{takeaway:t3}} Nordics\n- {{takeaway:t4}} Southern Europe\n\nTo see the countries within each region, you would need to drill down into each region separately in another question.");
    expect(await ask(owner, q, [guesses(), list(), read("Northwind Group"), cannot])).toBe(TREE);
    // Nothing read at all, and more reads wanted than there are steps.
    expect(await ask(owner, q, [guesses(), say("I could not read it.")])).toBe(TREE);
    expect(await ask(owner, q, [list(), read("Northwind Group"), read("Northwind Group", "Northwind Group", "Northwind Group", "Northwind Group", "Northwind Group")])).toBe(TREE);
    // The guesses cost no step: the model's own two levels still fit.
    expect(await ask(owner, q, [guesses(), list(), read("Northwind Group"), read("Central Europe", "Nordics", "Southern Europe"), say("Done.")])).toBe(TREE);
  });

  it("Q4: where the time ran out, it says that not every level is shown", async () => {
    let now = 0;
    realNow = () => now;
    const q = "Drill down from Northwind Group two levels for November: each region and the countries below it.";
    const text = await ask(owner, q, [read("Northwind Group"), () => { now = 29_500; return say("{{takeaway:t2}}"); }]);
    realNow = () => Date.now();
    expect(text).toBe(`${REGIONS}\nNot every level asked for below is shown here; open the Hierarchy in Ziffr.`);
  });

  it("Q5: the change, with none of the model's filler", async () => {
    const q = "How did Northwind Group revenue change in November compared with October?";
    const change = "Northwind Group, Revenue, November 2026 against October 2026: no change can be told, November 2026 has no complete figure";
    const filler = "Perfect. The data includes the changes compared to the period before. Here's the answer:";
    for (const said of [say(`${filler}\n\n{{takeaway:t5}}`), say(filler), say(""), takeaways("t50")]) {
      expect(await ask(owner, q, [wrongId(), list(), read("Northwind Group"), said])).toBe(change);
    }
  });

  it("Q6: German, with translated country names, and a give_answer with a reading", async () => {
    const q = "Wie hoch war der Umsatz von Central Europe im November, und welche Länder gehören dazu?";
    const german = ["Central Europe, Revenue, November 2026: 550 zusammen, 2 von 2 da", `• ${value("Austria", 110)}`, `• ${value("Germany", 440)}`].join("\n");
    const reading = turn(use("give_answer", { items: [{ type: "takeaway", ref: "t1" }, { type: "takeaway", ref: "t2" }, { type: "takeaway", ref: "t3" }], reading: "Central Europe hatte im November einen Umsatz von 550 und besteht aus zwei Ländern." }));
    expect(await ask(owner, q, [read("Central Europe"), reading])).toBe(german);
    const prose = say(`Perfekt! Der Umsatz von Central Europe im {{period:${NOV}}} betrug {{figure:${slugs.get("Central Europe")}:${NOV}}}.\n\nZu Central Europe gehören folgende Länder:\n- **Österreich**: {{figure:${slugs.get("Austria")}:${NOV}}}\n- **Deutschland**: {{figure:${slugs.get("Germany")}:${NOV}}}`);
    expect(await ask(owner, q, [read("Northwind Group"), read("Central Europe"), prose])).toBe(german);
  });

  it("Q7: 'there' after a question about Central Europe is read again, whatever the model sends", async () => {
    await ask(owner, "What was the revenue of Central Europe in November?", [read("Central Europe"), say("{{takeaway:t1}}")]);
    const q = "And which country is the biggest there?";
    const answer = `${COUNTRIES}\nHighest directly below Central Europe, Revenue, November 2026: Germany, 440`;
    const invalid = turn(use("give_answer", { items: [{ type: "takeaway", ref: "highest" }], reading: "Germany is the largest country within Central Europe." }));
    expect(await ask(owner, q, [invalid])).toBe(answer);
    expect(await ask(owner, q, [say("Could you say which region you mean?")])).toBe(answer);
    expect(await ask(owner, q, [list(), say("{{takeaway:t1}}")])).toBe(answer);
  });

});

describe("a German question", () => {
  it("has German words and month names, and names as typed", async () => {
    const q = "Wie hoch war der Umsatz von Northwind Group im Oktober, und wie hat er sich verändert?";
    const oct = turn(use("get_hierarchy_item", { item_id: items.get("Northwind Group"), period: OCT }));
    const text = await ask(owner, q, [oct, say("{{takeaway:t1}}")]);
    expect(text).toBe([
      "Northwind Group, Revenue, Oktober 2026: 1,060 zusammen, 6 von 6 da",
      "Northwind Group, Revenue, Oktober 2026 im Vergleich zu September 2026: keine Veränderung möglich, für September 2026 gibt es keine vollständige Zahl",
    ].join("\n"));
  });
});

describe("the lead's run, who may see Nordics only", () => {
  const NOT_SEEN = "I could not find that in the numbers you may see. You can ask me about these and everything below them: Nordics.";
  const hidden = /Central|Europe|Northwind|Austria|Germany|Italy|Spain|550|1,015/;

  it("Q8: Central Europe is not there for them; no warning, nothing above Nordics", async () => {
    const q = "What was the revenue of Central Europe in November, and how is it split by country?";
    const refusal = say("Unfortunately, Central Europe revenue is not available among the Metrics you can see, and it is also not among the hierarchy items in your view.\n\nTo get this information, you would need to either:\n- Request access to Central Europe data in the Sales hierarchy, or\n- Check with your administrator.");
    const text = await ask(lead, q, [list(), turn(use("find", { words: "Central Europe revenue November" })), refusal]);
    expect(text).toBe(NOT_SEEN);
    expect(text).not.toMatch(hidden);
    // The reply names items, so the turn is not remembered: it could not be checked again once access changes.
    expect(await readVisibleDialog(lead, "slack")).toEqual([]);
  });

  it("Q9: no asking back whether it might be a Metric", async () => {
    const q = "What is the total Northwind Group revenue for November?";
    const back = say("I see there is a Sales hierarchy, but it starts with the Nordics region. Could you check if \"Northwind Group\" might be a Metric itself?");
    expect(await ask(lead, q, [list(), back])).toBe(NOT_SEEN);
    expect(await ask(lead, q, [turn(use("find", { words: "Northwind" }), use("list_metrics", {})), say("I found nothing.")])).toBe(NOT_SEEN);
    // Here only Ziffr listed the names: not remembered either.
    expect(await readVisibleDialog(lead, "slack")).toEqual([]);
  });

  it("Q10: our regions, one line each with the biggest, no warning", async () => {
    const q = "Which regions make up our revenue in November and which is the biggest?";
    const answer = `${NORDIC_LINES}\n${HIGHEST_NORDICS}`;
    const sent = `Your revenue in {{period:${NOV}}} is made up of two regions within the Nordics:\n\n{{takeaway:t2}} and {{takeaway:t3}}. \n\n{{takeaway:t7}}`;
    for (const said of [say(sent), say("{{takeaway:t40}}"), say("Norway and Sweden."), takeaways("highest"), turn(use("give_answer", { items: "all" }))]) {
      expect(await ask(lead, q, [list(), read("Nordics"), said])).toBe(answer);
    }
  });
});

describe("an item the asker was not given", () => {
  it("is marked the same whether it is hidden or made up, and a slip that is no id is not", async () => {
    for (const [id, unseen] of [[items.get("Central Europe")!, true], ["00000000-0000-4000-8000-000000000000", true], ["northwind-group", false]] as const) {
      const facts = newFacts();
      await realDeps.tools(lead)("get_hierarchy_item", { item_id: id, period: NOV }, facts);
      expect([!!facts.unseen, !!facts.failed]).toEqual([unseen, false]);
    }
  });
});

describe("the time of a question", () => {
  it("stops a Hierarchy read between its reads", async () => {
    let asked = 0;
    const budget = { remainingMs: () => (asked++ === 0 ? 20_000 : 0) };
    const facts = newFacts();
    await expect(realDeps.tools(owner)("get_hierarchy_item", { item_id: items.get("Northwind Group"), period: NOV }, facts, budget)).rejects.toBeInstanceOf(OutOfTime);
    expect(facts.reads).toEqual([]);
  });

  it("Q4: the lead's drill-down starts where their view starts and shows nothing above or beside it", async () => {
    const q = "Drill down two levels for November.";
    expect(await ask(lead, q, [say("I cannot.")])).toBe(`This is where your view starts.\n${NORDIC_LINES}`);
  });
});
