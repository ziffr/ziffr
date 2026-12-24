// Ask Ziffr's Hierarchy answers (GLOSSARY: Ask Ziffr, Hierarchy Item, Item Access, Chat Memory): what the real default model sent when it was
// tried (issue #3641), replayed with a scripted model over the real reads, the real Memory and the real database. No model is called.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { readVisibleDialog, rememberTurn, setAskMemory } from "@ziffr/core/ask-dialog";
import { db } from "../../../packages/core/src/db";
import type { ChatBlock, ChatRequest, ChatTurn } from "../../../packages/core/src/model-provider";
import { submitValue } from "../../../packages/core/src/submissions";
import { workspace } from "../../../packages/core/src/test/db-fixtures";
import { createHierarchy, getHierarchy, previewHierarchy } from "../../hierarchies/src/hierarchies";
import { attachNumber, giveItemAccess, removeItemAccess } from "../../hierarchies/src/numbers";
import { runHierarchySums } from "../../hierarchies/src/sums";
import { realDeps } from "./index";
import { _resetRunning, runAsk, type LoopDeps } from "./loop";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, lead: Actor, revenue: string;
const items = new Map<string, string>();
const slugs = new Map<string, string>();
const FEB = "2026-02-01", MARCH = "2026-03-01";
const savedKey = process.env.ZIFFR_SECRETS_KEY;

beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
  ws = await workspace("ask-replay");
  owner = ws.actor(await ws.person("owner"), "owner");
  lead = ws.actor(await ws.person("member"), "member");
  await db().from("workspace_model_keys").insert({ workspace_id: ws.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd" }).throwOnError();
  await setAskMemory(owner, "24h");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nAustria,DACH,\nGermany,DACH,\nNordics,Group,\nNorway,Nordics,\nSweden,Nordics,\n" };
  const id = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, id)).items) items.set(i.name, i.id);
  revenue = (await attachNumber(owner, { hierarchyId: id, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
  await giveItemAccess(owner, { itemId: items.get("Nordics"), personId: lead.personId });
  await db().from("metrics").update({ created_at: "2026-01-02T00:00:00Z" }).eq("hierarchy_number_id", revenue).throwOnError();
  const cells = (await db().from("metrics").select("id, slug, hierarchy_item_id").eq("hierarchy_number_id", revenue).throwOnError()).data!;
  for (const [name, itemId] of items) slugs.set(name, cells.find((c) => c.hierarchy_item_id === itemId)!.slug as string);
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  // Sweden has not delivered March.
  const codes = new Map<string, string>();
  for (const [item, period, n] of [["Austria", FEB, 100], ["Germany", FEB, 200], ["Norway", FEB, 40], ["Sweden", FEB, 60], ["Austria", MARCH, 111], ["Germany", MARCH, 222], ["Norway", MARCH, 55]] as const) {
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
/** The results of the tools, as the scripted model reads them in the request. */
type Read = Record<string, { ref: string; item: string }[] & string>;
const results = (req: ChatRequest): Read[] => req.messages.flatMap((m) => (m.role === "user" && Array.isArray(m.content) ? m.content.map((c) => JSON.parse(c.content.split("\n")[0]!) as Read) : []));
type Step = ChatTurn | ((seen: Read[]) => ChatTurn);
const item = (name: string, period = MARCH) => turn(use("get_hierarchy_item", { item_id: items.get(name), period }));

async function ask(who: Actor, question: string, steps: Step[]) {
  _resetRunning();
  const seen: ChatRequest[] = [];
  const deps: LoopDeps = {
    ...realDeps,
    openKey: async () => ({ kind: "ready", provider: "anthropic", key: "sk-test", capPerson: 30, capWorkspace: 300 }),
    claim: async () => ({ ok: true }),
    record: async () => {},
    quality: async () => "fast",
    chat: async (_p, _k, req) => {
      seen.push(structuredClone(req));
      const s = steps.shift();
      return s === undefined ? { result: "unavailable" } : typeof s === "function" ? s(results(req)) : s;
    },
  };
  const r = await runAsk(deps, who, question, "slack");
  return { text: (r as { text: string }).text, seen };
}
const UNCHECKED = /could not (check|be checked)|not checked|nicht prüfen|nicht geprüft/i;
const uuids = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

describe("what the real model sent about a Hierarchy", () => {
  it("lines with figure markers for the rows keep their figures (countries vanished)", async () => {
    const { text } = await ask(owner, "Which countries are under DACH?", [
      turn(use("list_hierarchies", {})), item("DACH"),
      say(`Perfect! I have the information you need.\n- **Austria**: {{figure:${slugs.get("Austria")}:${MARCH}}}\n- **Germany**: {{figure:${slugs.get("Germany")}}}`),
    ]);
    expect(text).toContain("111");
    expect(text).toContain("222");
    expect(text).not.toContain("Perfect");
    expect(text).not.toMatch(UNCHECKED);
  });

  it("figure items of give_answer for the rows, with a comparing reading, show the rows and no warning", async () => {
    const { text } = await ask(lead, "What is the top total?", [
      turn(use("list_hierarchies", {})), item("Nordics"),
      turn(use("give_answer", { items: [{ type: "figure", metric: slugs.get("Nordics") }, { type: "figure", metric: slugs.get("Norway") }], reading: "Norway is the biggest contributor." })),
    ]);
    expect(text).toContain("Nordics, Revenue, March 2026: 55 so far, 1 of 2 in");
    expect(text).toContain("Norway, Revenue, March 2026: 55");
    expect(text).not.toMatch(UNCHECKED);
  });

  it("nine and more items are shown, not dropped (drill-down two levels)", async () => {
    const all = (seen: Read[]) => seen.flatMap((s) => (s.rows ?? []) as unknown as { ref: string }[]).map((r) => ({ type: "takeaway", ref: r.ref }));
    const { text } = await ask(owner, "Drill down two levels", [
      turn(use("list_hierarchies", {})), item("Group"), item("DACH"), item("Nordics"),
      (seen) => turn(use("give_answer", { items: all(seen), reading: "Here is the drill-down of 2 levels." })),
    ]);
    for (const n of ["Group", "DACH", "Nordics", "Austria", "Germany", "Norway", "Sweden"]) expect(text).toContain(`${n}, Revenue`);
    expect(text).not.toMatch(UNCHECKED);
  });

  it("is told to use the Hierarchy, and a miss elsewhere says so too", async () => {
    const { seen } = await ask(lead, "Who has not delivered their Sales revenue for March?", [turn(use("period_status", {})), turn(use("get_metric", { slug: "revenue" })), turn(use("find", { query: "revenue" })), say("I cannot tell.")]);
    expect(seen[0].system).toContain("who has not delivered");
    expect(seen[0].system).toContain("get_hierarchy_item");
    const hints = results(seen.at(-1)!).map((r) => r.hint as unknown as string);
    expect(hints).toHaveLength(3);
    for (const h of hints) expect(h).toContain("list_hierarchies");
  });

  it("says who has not delivered, the change from the period before and the highest, without giving the model any name", async () => {
    const refs = (seen: Read[]) => {
      const r = seen.at(-1)!;
      return [...(r.missing ?? []), ...(r.changes ?? [])].map((x) => ({ type: "takeaway", ref: x.ref })).concat({ type: "takeaway", ref: r.highest as unknown as string });
    };
    const { text, seen } = await ask(owner, "Who has not delivered, and how did it change?", [item("Group"), (s) => turn(use("give_answer", { items: refs(s) }))]);
    expect(text).toMatch(/Missing below Group, Revenue, March 2026: Nordics \/ Sweden: asked owner/);
    expect(text).toContain("DACH, Revenue, March 2026 against February 2026: 333 against 300, up 33 (11.0%)");
    expect(text).toContain("no change can be told");
    expect(text).toContain("so far (not every figure is in): DACH, 333");
    expect(text).not.toMatch(UNCHECKED);
    const toldModel = JSON.stringify(results(seen.at(-1)!));
    expect(toldModel).not.toContain("@");
    expect(toldModel).not.toContain("asked owner");
  });

  it("gives a Nordics lead nothing above or beside Nordics, in missing, changes and highest too", async () => {
    const { seen } = await ask(lead, "Who has not delivered?", [item("Nordics"), say("See above.")]);
    const told = JSON.stringify(results(seen.at(-1)!)).replace(uuids, "");
    for (const no of ["Group", "DACH", "Austria"]) expect(told).not.toContain(no);
    // Figures as whole words: ids and slugs with random letters can hold the same three digits.
    for (const no of ["111", "222", "333", "388"]) expect(told).not.toMatch(new RegExp(`(?<![\\w-])${no}(?![\\w-])`));
    expect(told).toContain("Sweden");
  });

  it("answers in German without du and without filler", async () => {
    const { text } = await ask(owner, "Welche Länder gehören zu DACH?", [
      item("DACH"),
      say(`Lassen Sie mich dir die Antwort geben. Für {{period:${MARCH}}}:\n- Austria: {{figure:${slugs.get("Austria")}}}\n- Germany: {{figure:${slugs.get("Germany")}}}`),
    ]);
    expect(text).toContain("111");
    expect(text).not.toContain("Lassen Sie");
    expect(text).not.toMatch(/\bdu\b|\bdir\b/i);
    expect(text).not.toMatch(UNCHECKED);
  });
});

describe("a follow-up about a Hierarchy, with Memory on", () => {
  it("knows what 'there' is, keeps no figure or name, and forgets it all once access is taken away", async () => {
    await ask(lead, "Who has not delivered in Nordics?", [
      turn(use("list_hierarchies", {})), item("Nordics"),
      (s) => turn(use("give_answer", { items: [...(s.at(-1)!.rows as unknown as { ref: string }[]), ...s.at(-1)!.missing].map((x) => ({ type: "takeaway", ref: x.ref })) })),
    ]);
    const kept = await readVisibleDialog(lead, "slack");
    expect(kept.at(-1)!.answer).toContain("Nordics, Revenue, March 2026");
    expect(kept.at(-1)!.answer).toContain("Norway, Revenue, March 2026");
    for (const no of ["55", "asked owner", "added up", "so far"]) expect(kept.at(-1)!.answer).not.toContain(no);
    const next = await ask(lead, "And which country is the biggest there?", [say("I read it again.")]);
    expect(JSON.stringify(next.seen[0].messages)).toContain("Nordics, Revenue, March 2026");

    await removeItemAccess(owner, { itemId: items.get("Nordics"), personId: lead.personId });
    expect(await readVisibleDialog(lead, "slack")).toEqual([]);
    const after = await ask(lead, "And which country is the biggest there?", [turn(use("list_hierarchies", {})), say("I cannot tell.")]);
    expect(JSON.stringify(after.seen[0].messages)).not.toContain("Nordics");
    await giveItemAccess(owner, { itemId: items.get("Nordics"), personId: lead.personId });
  });

  it("remembers none of the answer's words: no figure however it is written, and no item deeper than those read", async () => {
    await giveItemAccess(owner, { itemId: items.get("Group"), personId: lead.personId });
    // Above 1,000 and spaced or grouped by the Number Style, a figure must not get through either.
    await ask(lead, "Who has not delivered in Group?", [
      item("Group"),
      (s) => turn(use("give_answer", { items: [...(s.at(-1)!.rows as unknown as { ref: string }[]), ...s.at(-1)!.missing].map((x) => ({ type: "takeaway", ref: x.ref })), reading: "Sweden is still open below {{x}}." })),
    ]);
    const kept = (await readVisibleDialog(lead, "slack")).at(-1)!;
    expect(kept.answer).toMatch(/^I answered about: Group, Revenue, March 2026; DACH, Revenue, March 2026; Nordics, Revenue, March 2026\.$/);
    await ask(lead, "And DACH?", [item("DACH"), say(`Sweden 1 234,5 and Austria: {{figure:${slugs.get("Austria")}:${MARCH}}}`)]);
    expect((await readVisibleDialog(lead, "slack")).at(-1)!.answer).not.toMatch(/Sweden|111|1.234/);

    // Without Group, both turns go: they name items the person no longer sees (Sweden was only ever a missing cell, and is in neither).
    await removeItemAccess(owner, { itemId: items.get("Group"), personId: lead.personId });
    for (const turn of await readVisibleDialog(lead, "slack")) expect(turn.answer).not.toMatch(/Group|DACH|Austria/);
  });

  it("does not keep a turn that names an item it only saw listed", async () => {
    await rememberTurn(lead, "slack", { question: "q", answer: "a", startedAt: new Date() });
    const before = (await readVisibleDialog(lead, "slack")).length;
    await ask(lead, "Which teams are there?", [turn(use("list_hierarchies", {})), say("You can see Nordics.")]);
    expect((await readVisibleDialog(lead, "slack")).length).toBe(before);
  });
});
