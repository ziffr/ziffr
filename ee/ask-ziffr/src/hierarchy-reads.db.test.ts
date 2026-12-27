// Ask Ziffr's Hierarchy lookups against the database (GLOSSARY: Ask Ziffr, Hierarchy Item, Item Access; spec 0131): the
// asker's own Item Access decides what the model is told, and no sum is given where a part is out of sight.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { db } from "../../../packages/core/src/db";
import { submitValue } from "../../../packages/core/src/submissions";
import { workspace } from "../../../packages/core/src/test/db-fixtures";
import { createHierarchy, getHierarchy, previewHierarchy } from "../../hierarchies/src/hierarchies";
import { attachNumber, giveItemAccess } from "../../hierarchies/src/numbers";
import { runHierarchySums } from "../../hierarchies/src/sums";
import { toolsAs } from "./reads";
import { newFacts } from "./tools";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, lead: Actor, outsider: Actor, sales: string;
const items = new Map<string, string>();
const MARCH = "2026-03-01";

const cellOf = async (item: string) => (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", sales).single().throwOnError()).data!.id as number;

beforeAll(async () => {
  ws = await workspace("ask-hierarchy");
  owner = ws.actor(await ws.person("owner"), "owner");
  lead = ws.actor(await ws.person("member"), "member");
  outsider = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\n" };
  const id = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, id)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: id, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
  await giveItemAccess(owner, { itemId: items.get("DACH"), personId: lead.personId });
  await db().from("metrics").update({ created_at: "2026-01-02T00:00:00Z" }).eq("hierarchy_number_id", sales).throwOnError();
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  for (const [item, n] of [["DACH", 111], ["Nordics", 222]] as const) {
    const code = await ws.token(await cellOf(item), owner.personId!);
    await submitValue({ source: "api", sender: code, text: String(n), value: { value: n }, period: MARCH }, quiet);
  }
  await runHierarchySums();
});
afterAll(async () => ws.cleanup());

const call = async (who: Actor, name: string, input: Record<string, unknown>) => {
  const facts = newFacts();
  return { out: await toolsAs(who)(name, input, facts), facts };
};

describe("the Hierarchy lookups of Ask Ziffr", () => {
  it("give an Owner the sum and the parts, as lines Ziffr wrote, and the turn may be remembered", async () => {
    const list = await call(owner, "list_hierarchies", {});
    expect(list.out).toContain("Group");
    // The Hierarchy's own name blocks remembering too: it may be all a list names.
    expect([...list.facts.listed]).toContain("Sales");
    const { out, facts } = await call(owner, "get_hierarchy_item", { item_id: items.get("Group"), period: MARCH });
    const lines = [...facts.takeaways.values()].map((t) => t.text);
    expect(lines[0]).toContain("333 added up, 2 of 2 in");
    expect(out).toContain("DACH");
    expect(out).toContain("Nordics");
    // Every row has a Metric to check it by later.
    expect(facts.unknown).toBe(false);
  });
  it("give a lead their own branch only, and nothing above or beside it", async () => {
    const list = await call(lead, "list_hierarchies", {});
    expect(list.out).toContain("DACH");
    expect(list.out).not.toContain("Nordics");
    expect((await call(lead, "get_hierarchy_item", { item_id: items.get("Group"), period: MARCH })).out).toContain("not found");
    const own = await call(lead, "get_hierarchy_item", { item_id: items.get("DACH"), period: MARCH });
    // The random ids and slug endings in the answer can hold "222" by chance, so they are taken out before looking for figures.
    const said = own.out.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|-[0-9a-f]{8}\b/g, "");
    expect(said).toContain("111");
    expect(said).not.toContain("222");
    expect(said).not.toContain("333");
    expect(said).not.toContain("Nordics");
  });
  it("tell a person without any access nothing, and a bad id the same", async () => {
    expect((await call(outsider, "list_hierarchies", {})).out).not.toContain("DACH");
    const no = (await call(outsider, "get_hierarchy_item", { item_id: items.get("DACH") })).out;
    expect(no).toContain("That was not found.");
    // A made-up word is not read at all, so it gets its own words; they say nothing about what exists.
    expect((await call(outsider, "get_hierarchy_item", { item_id: "x' or 1=1" })).out).toContain("That is not an item_id");
  });
});
