// The value file and Feeds against the database (GLOSSARY: Hierarchy cell, Submitter, Feed; spec 0131): a row finds its
// cell, unknown items and cells that take no values are refused by name, and the paste rules decide the rest.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Actor, type FeedActor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { askForMissingValues } from "@ziffr/core/questions";
import { addFeedToMetric, createFeed, submitFeedObservations } from "@ziffr/core/feeds";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { createHierarchy, getHierarchy, previewHierarchy } from "./hierarchies";
import { attachNumber } from "./numbers";
import { previewValueFile, recordValueFile, valueFileTemplate } from "./value-file";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, other: Actor, sales: string, hierarchy: string;
const items = new Map<string, string>();

beforeAll(async () => {
  ws = await workspace("hierarchy-values");
  owner = ws.actor(await ws.person("owner"), "owner");
  other = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nGermany,DACH,\nAustria,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up", period: "month" })).id;
});
afterAll(async () => ws.cleanup());

const cell = async (item: string) => (await db().from("metrics").select("id, slug").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", sales).single().throwOnError()).data as { id: number; slug: string };
const csv = (...rows: string[]) => ["Item,Number,Period,Value", ...rows].join("\n");

describe("the value file", () => {
  it("previews each row, names what it refuses, and records only cells the person submits for", async () => {
    await ws.token((await cell("Germany")).id, owner.personId!);
    const file = csv("Germany,Revenue,2026-03,100", "Austria,Revenue,2026-03,20", "Norway,Revenue,2026-03,1", "Germany,Margin,2026-03,1", "Germany,Revenue,sometime,1", "DACH,Revenue,2026-03,");
    const p = await previewValueFile(owner, { hierarchyId: hierarchy, file });
    expect(p.rows.map((r) => [r.line, r.outcome])).toEqual([[2, "recorded"], [3, "refused"], [4, "refused"], [5, "refused"], [6, "refused"]]);
    expect(p.rows[1].detail).toContain("not named to send");
    expect(p.rows[2].detail).toContain('no item called "Norway"');
    expect(p.rows[3].detail).toContain("not a number");
    expect(p.empty).toBe(1);
    // The period and value the one way; a row that could not be read keeps the file's words.
    expect(p.rows[0]).toMatchObject({ period: "March 2026", value: "100" });
    expect(p.rows[4].period).toBe("sometime");
    const done = await recordValueFile(owner, { hierarchyId: hierarchy, file, expected: p.expected });
    expect(done.rows.filter((r) => r.outcome === "recorded").map((r) => r.item)).toEqual(["Germany"]);
    const { data } = await db().from("observations").select("metric_id").eq("workspace_id", ws.id).throwOnError();
    expect(data).toHaveLength(1);
  });

  it("tells someone not named where to be named for many items, by their role", async () => {
    const hint = async (actor: Actor) => (await previewValueFile(actor, { hierarchyId: hierarchy, file: csv("Group,Revenue,2026-03,20") })).rows[0].detail;
    expect(await hint(owner)).toContain("use Who submits on the Hierarchy's own page");
    const group = (await cell("Group")).id;
    const seller = ws.actor(await ws.person("member"), "member");
    await db().from("metrics").update({ owner_id: seller.personId }).eq("id", group).throwOnError();
    expect(await hint(seller)).toContain("An Owner or Admin can add you on many items at once");
  });

  it("offers a file with the person's own cells, and shows nothing to someone without access", async () => {
    expect(await valueFileTemplate(owner, hierarchy)).toMatch(/^Item,Number,Period,Value\r\n"Germany","Revenue",\d{4}-\d{2},\r\n$/);
    await expect(valueFileTemplate(other, hierarchy)).rejects.toThrow("That Hierarchy was not found.");
    await expect(previewValueFile(other, { hierarchyId: hierarchy, file: csv("Germany,Revenue,2026-03,1") })).rejects.toThrow("That Hierarchy was not found.");
    await expect(previewValueFile(owner, { hierarchyId: hierarchy, file: "a,b\n1,2" })).rejects.toThrow("columns Item, Number");
  });

  it("asks a person who looks after several cells in one request", async () => {
    const lead = await ws.person("member", { email: `lead-${ws.id.slice(0, 8)}@ziffr.invalid` });
    for (const item of ["Germany", "Austria"]) await ws.token((await cell(item)).id, lead);
    expect(await askForMissingValues(owner)).toMatchObject({ stopped: 0 });
    const { data } = await db().from("deliveries").select("combined").eq("workspace_id", ws.id).eq("recipient_id", lead).throwOnError();
    expect(data).toEqual([{ combined: true }]);
  });

  it("takes a Feed's figures for a leaf and an upper item's own figure", async () => {
    const feed = await createFeed(owner, "CRM");
    const slugs = [];
    for (const item of ["Austria", "DACH"]) {
      const c = await cell(item);
      await addFeedToMetric(owner, c.id, feed.id);
      slugs.push(c.slug);
    }
    const actor: FeedActor = { feedId: feed.id, workspaceId: ws.id, feed: true, key: { id: "k", scopes: ["feed:submit"] } };
    const results = await submitFeedObservations(actor, slugs.map((metric) => ({ metric, value: 7, period: "2026-03-01" })));
    expect(results.map((r) => r.status)).toEqual(["recorded", "recorded"]);
  });

  it("answers a number the person sees no cell of like one that does not exist", async () => {
    await attachNumber(owner, { hierarchyId: hierarchy, name: "Margin", rule: "added_up", period: "month" });
    const seller = ws.actor(await ws.person("member"), "member");
    const germany = (await cell("Germany")).id;
    await db().from("metrics").update({ owner_id: seller.personId }).eq("id", germany).throwOnError();
    await ws.token(germany, seller.personId!);
    const file = csv("Germany,Margin,2026-03,1", "Germany,Nonsense,2026-03,1", "Germany,Revenue,2026-03,1");
    const p = await previewValueFile(seller, { hierarchyId: hierarchy, file });
    expect(p.rows.slice(0, 2).map((r) => r.detail)).toEqual(["Margin", "Nonsense"].map((n) => `"${n}" is not a number of this Hierarchy, or you may not see it.`));
    expect(p.rows[2].outcome).not.toBe("refused");
  });
});
