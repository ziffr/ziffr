// The question to the lead of an upper item against the database (GLOSSARY: Hierarchy, Hierarchy cell, Prompt; spec
// 0131): the sum is put only into messages to someone who sees every part, whatever way they go, and is never stored;
// leads are told once when everything below is in.
// Ziffr Business License, see ../../LICENSE.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { deliverPrompt } from "@ziffr/core/deliveries";
import { belowOfCell, unregisterHierarchyLead } from "@ziffr/core/hierarchy-lead-hook";
import { sendDelivery } from "@ziffr/core/mail";
import { openRows } from "@ziffr/core/sealed-columns";
import { submitValue } from "@ziffr/core/submissions";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { runWorkflows } from "@ziffr/core/workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "@ziffr/core/workflows";
import { archivedMetricHolds } from "@ziffr/core/internal/delivery-send";
import { createHierarchy, getHierarchy, previewHierarchy } from "./hierarchies";
import { belowSentence, registerHierarchyLeadQuestion, tellCompleteLeads } from "./lead";
import { attachNumber, giveItemAccess, listNumbers, setTellLeads } from "./numbers";
import { runHierarchySums } from "./sums";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, lead: Actor, outsider: Actor, sales: string, hierarchy: string;
const items = new Map<string, string>();
const MARCH = "2026-03-01";
const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };

const cellOf = async (item: string) => (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", sales).single().throwOnError()).data!.id as number;
const codes = new Map<string, string>();
const give = async (item: string, value: number, period = MARCH) => {
  const code = codes.get(item) ?? (await ws.token(await cellOf(item), owner.personId!));
  codes.set(item, code);
  expect(await submitValue({ source: "api", sender: code, text: String(value), value: { value }, period }, quiet)).toMatchObject({ ok: true });
  await runHierarchySums();
};
const said = async (who: Actor, item = "DACH") => belowSentence({ workspaceId: ws.id, personId: who.personId!, metricId: await cellOf(item), period: MARCH });
/** The queued Delivery of the question to one person, newest first. */
async function question(who: Actor) {
  await deliverPrompt({ metricId: await cellOf("DACH"), submitterId: who.personId!, period: MARCH, queue: true, via: "email" });
  const { data } = await db().from("deliveries").select("*").eq("workspace_id", ws.id).eq("recipient_id", who.personId!).eq("kind", "prompt").order("id", { ascending: false }).limit(1).single().throwOnError();
  return data as Record<string, unknown> & { id: number };
}
/** The words as they would leave by one way; nothing is written back. */
async function leaves(row: { id: number }, connector: string) {
  await db().from("deliveries").update({ connector }).eq("id", row.id).throwOnError();
  const [d] = await openRows("deliveries", ws.id, [row as Record<string, unknown>]);
  const about = d as never as Parameters<typeof archivedMetricHolds>[0] & { body: string };
  expect(await archivedMetricHolds(about)).toBeNull();
  return about.body;
}

beforeAll(async () => {
  registerHierarchyLeadQuestion();
  ws = await workspace("hierarchy-lead");
  owner = ws.actor(await ws.person("owner"), "owner");
  lead = ws.actor(await ws.person("member"), "member");
  outsider = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nGermany,DACH,\nAustria,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
  await giveItemAccess(owner, { itemId: items.get("DACH"), personId: lead.personId });
  await db().from("hierarchy_items").update({ owner_id: lead.personId }).eq("id", items.get("DACH")!).throwOnError();
  await db().from("metrics").update({ owner_id: lead.personId, created_at: "2026-01-02T00:00:00Z" }).eq("id", await cellOf("DACH")).throwOnError();
  await ws.token(await cellOf("DACH"), lead.personId!);
  await ws.token(await cellOf("DACH"), outsider.personId!);
  await give("Germany", 100);
});
afterAll(async () => {
  unregisterHierarchyLead();
  await ws.cleanup();
});

describe("the question to the lead of an upper item", () => {
  it("says what is below only to someone who sees every part", async () => {
    expect(await said(lead)).toMatch(/DACH, .*adds up to .*100.*1 of 2 in, 1 still missing/);
    expect(await said(outsider)).toBeNull();
    expect(await said(lead, "Germany")).toBeNull();
    expect(await belowSentence({ workspaceId: ws.id, personId: "00000000-0000-0000-0000-000000000000", metricId: await cellOf("DACH"), period: MARCH })).toBeNull();
  });

  it("puts it into the message as it leaves, by every way, and never stores it", async () => {
    const mine = await question(lead);
    const theirs = await question(outsider);
    for (const way of ["email", "slack", "teams", "telegram", "whatsapp"]) {
      expect(await leaves(mine, way)).toContain("adds up to");
      expect(await leaves(theirs, way)).not.toContain("adds up to");
    }
    await db().from("deliveries").update({ connector: "email" }).eq("id", mine.id).throwOnError();
    const sent: string[] = [];
    await sendDelivery(mine.id, async (mail) => {
      sent.push(JSON.stringify(mail));
      return { messageId: "m1" };
    });
    for (const text of sent) expect(text).toContain("adds up to");
    const [stored] = await openRows("deliveries", ws.id, [(await db().from("deliveries").select("*").eq("id", mine.id).single().throwOnError()).data as Record<string, unknown>]);
    expect(String(stored.body)).not.toContain("adds up to");
    const prompts = (await db().from("prompts").select("*").eq("workspace_id", ws.id).throwOnError()).data as Record<string, unknown>[];
    for (const p of await openRows("prompts", ws.id, prompts)) expect(String(p.text)).not.toContain("adds up to");
  });

  it("is not gathered into a Combined Prompt", async () => {
    const gathered: unknown[] = [];
    await deliverPrompt({ metricId: await cellOf("DACH"), submitterId: lead.personId!, period: MARCH, queue: true, via: "email", into: (a) => gathered.push(a) });
    expect(gathered).toHaveLength(0);
  });

  it("is not asked by its Workflow before everything below is in, but on the Due Date at the latest", async () => {
    const id = await cellOf("DACH");
    await setMetricWorkflow(lead, id, await saveWorkflow(lead, null, "Monthly", { dueWorkingDays: 5, steps: [{ type: "publish", lock: false }] }));
    const state = async () => (await db().from("period_states").select("state").eq("metric_id", id).eq("period_start", MARCH).maybeSingle().throwOnError()).data?.state;
    await runWorkflows(ws.id, "2026-04-01", owner.personId!, { queue: true });
    expect(await state()).toBeUndefined();
    await runWorkflows(ws.id, "2026-04-10", owner.personId!, { queue: true });
    expect(await state()).toBe("asked");
  });

  it("is asked at once when no later run would ask in time: a sparse Asking Schedule, or a daily number", async () => {
    const state = async (metricId: number, period: string) => (await db().from("period_states").select("state").eq("metric_id", metricId).eq("period_start", period).maybeSingle().throwOnError()).data?.state;
    const id = await cellOf("DACH");
    // A period after the Metrics began following their Workflows, or nobody would be asked for it at all.
    // The next run day is 1 June, after April's Due Date.
    await setMetricWorkflow(lead, id, await saveWorkflow(lead, null, "On the first", { dueWorkingDays: 5, asking: { hour: null, days: { kind: "month_day", day: 1 } }, steps: [{ type: "publish", lock: false }] }));
    await runWorkflows(ws.id, "2031-05-01", owner.personId!, { queue: true });
    expect(await state(id, "2031-04-01")).toBe("asked");

    const daily = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Calls", rule: "added_up", period: "day" })).id;
    const cell = (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get("DACH")!).eq("hierarchy_number_id", daily).single().throwOnError()).data!.id as number;
    await db().from("metrics").update({ owner_id: lead.personId, created_at: "2026-01-02T00:00:00Z" }).eq("id", cell).throwOnError();
    await ws.token(cell, lead.personId!);
    // Due two working days later, but by then the run works on a later day.
    await setMetricWorkflow(lead, cell, await saveWorkflow(lead, null, "Daily", { dueWorkingDays: 2, steps: [{ type: "publish", lock: false }] }));
    await runWorkflows(ws.id, "2031-04-02", owner.personId!, { queue: true });
    expect(await state(cell, "2031-04-01")).toBe("asked");
  });

  it("knows when everything below is in, and tells the lead once, without a figure", async () => {
    const cell = { workspaceId: ws.id, metricId: await cellOf("DACH"), period: MARCH };
    expect(await belowOfCell(cell)).toEqual({ complete: false });
    await expect(setTellLeads(lead, { hierarchyId: hierarchy, numberId: sales, on: true })).rejects.toThrow();
    await setTellLeads(owner, { hierarchyId: hierarchy, numberId: sales, on: true });
    expect((await listNumbers(owner, hierarchy))[0].tellLeads).toBe(true);
    await give("Austria", 50);
    expect(await belowOfCell(cell)).toEqual({ complete: true });
    // The job tells for the running period and the one before it, so the figures are given for the last one.
    const last = new Date();
    last.setUTCDate(1);
    last.setUTCMonth(last.getUTCMonth() - 1);
    const period = last.toISOString().slice(0, 10);
    await give("Germany", 7, period);
    await give("Austria", 8, period);
    const notices = async () => (await db().from("deliveries").select("*").eq("workspace_id", ws.id).eq("recipient_id", lead.personId!).neq("kind", "prompt").throwOnError()).data as Record<string, unknown>[];
    const before = (await notices()).length;
    await tellCompleteLeads();
    await tellCompleteLeads();
    const told = await openRows("deliveries", ws.id, (await notices()).slice(before));
    expect(told).toHaveLength(1);
    expect(String(told[0].body)).toContain("everything below is in");
    // Without the link: its random item id may hold those digits.
    expect(String(told[0].body).split("\nOpen:")[0]).not.toContain("15");
  });
});
