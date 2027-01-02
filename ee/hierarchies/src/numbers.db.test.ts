// Numbers and Item Access against the database (GLOSSARY: Hierarchy cell, Item Access; spec 0131): who sees which cells,
// that nothing above or beside the item is seen, that cells are shared no other way and count against no limit.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { getShares, visibleMetricIds } from "@ziffr/core/access";
import { captureValue } from "@ziffr/core/capture";
import { cellValueHidden } from "@ziffr/core/cell-sight";
import { postReply } from "@ziffr/core/threads";
import { readableActions } from "@ziffr/core/access";
import { restoreMetric } from "@ziffr/core/archived-metrics";
import { deleteMetric } from "@ziffr/core/metrics";
import { handOverMetric } from "@ziffr/core/metric-owner";
import { actionThread, submissionForm } from "@ziffr/core/page-data";
import { approve, onValue, sendBack, valueOutlook } from "@ziffr/core/workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "@ziffr/core/workflows";
import { accessWays } from "@ziffr/core/access-ways";
import { db } from "@ziffr/core/db";
import { combinedForm } from "@ziffr/core/combined-form";
import { withFormLink } from "@ziffr/core/internal/delivery-send";
import { askForMissingValues } from "@ziffr/core/questions";
import { assertOutsidersMayReceive } from "@ziffr/core/derived-offered";
import { share, shareWithGroup } from "@ziffr/core/sharing";
import { submitValue } from "@ziffr/core/submissions";
import { JANUARY, periodStart, shiftPeriod } from "@ziffr/core/periods";
import { opened, rowsOf, workspace } from "@ziffr/core/test/db-fixtures";
import { visibleMetricIdsFrom } from "@ziffr/core/visibility";
import { getMetrics } from "@ziffr/core/workspace-data";
import { addItem, createHierarchy, getHierarchy, moveItem, previewHierarchy } from "./hierarchies";
import { attachNumber, editNumber, giveItemAccess, listItemAccess, listNumbers, listRemovedNumbers, removeItemAccess, removeNumber, restoreNumber, setTellLeads } from "./numbers";

vi.mock("@ziffr/core/combined-switch", () => ({ combinedPromptsOn: () => true }));

const failing = vi.hoisted(() => ({ cells: false, restore: false }));
vi.mock("@ziffr/core/hierarchy-cells", async (original) => {
  const real = await original<typeof import("@ziffr/core/hierarchy-cells")>();
  return { ...real, restoreCells: async (...args: Parameters<typeof real.restoreCells>) => {
    await real.restoreCells(...args);
    if (failing.restore) throw new Error("stopped halfway");
  }, createMissingCells: async (...args: Parameters<typeof real.createMissingCells>) => {
    if (failing.cells) throw new Error("no cells today");
    return real.createMissingCells(...args);
  } };
});

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, other: Ws, owner: Actor, member: Actor, guest: Actor, hierarchy: string, sales: string;
const items = new Map<string, string>();

beforeAll(async () => {
  ws = await workspace("item-access");
  other = await workspace("item-access-other");
  owner = ws.actor(await ws.person("owner"), "owner");
  member = ws.actor(await ws.person("member"), "member");
  guest = ws.actor(await ws.person("guest"), "guest");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up" })).id;
});
afterAll(async () => {
  await ws.cleanup();
  await other.cleanup();
});

/** The names of the items whose cells this person sees. */
async function sees(who: Actor): Promise<string[]> {
  const metrics = await getMetrics(ws.id);
  const seen = await visibleMetricIds(ws.id, who.personId!, metrics);
  const byId = new Map([...items].map(([name, id]) => [id, name]));
  return metrics.filter((m) => m.hierarchy_item_id && seen.has(m.id)).map((m) => byId.get(m.hierarchy_item_id!)!).sort();
}
const cellOf = async (item: string) => (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).limit(1).single().throwOnError()).data!.id as number;

/** A written answer with its escaped line breaks as spaces, so a figure is looked for on its own and never inside a
 * random id, whose digits can spell it by chance. */
const standing = (text: string) => text.replace(/\\[nrt]/g, " ");

describe("numbers on a Hierarchy", () => {
  it("make one cell per item, also for an item added later, and count against no limit", async () => {
    await ws.limit(1);
    const { id } = await addItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", name: "Austria", parentId: items.get("DACH") });
    items.set("Austria", id);
    const { data } = await db().from("metrics").select("hierarchy_item_id, hierarchy_cell").eq("workspace_id", ws.id).throwOnError();
    expect(data!.filter((m) => m.hierarchy_cell)).toHaveLength(5);
    await ws.metric(owner.personId!);
  });

  it("refuse what cannot be added up, a second number of a name, and anyone but an Owner or Admin", async () => {
    await expect(attachNumber(owner, { hierarchyId: hierarchy, name: "Price", rule: "added_up", aggregation: "none" })).rejects.toThrow("cannot be added up");
    await expect(attachNumber(owner, { hierarchyId: hierarchy, name: "Mood", rule: "added_up", kind: "rating" })).rejects.toThrow("cannot be added up");
    await expect(attachNumber(owner, { hierarchyId: hierarchy, name: "revenue", rule: "own" })).rejects.toThrow("already");
    await expect(attachNumber(member, { hierarchyId: hierarchy, name: "Costs", rule: "own" })).rejects.toThrow(Forbidden);
    await expect(listNumbers(member, hierarchy)).rejects.toThrow(Forbidden);
    await expect(giveItemAccess(member, { itemId: items.get("Group"), personId: member.personId })).rejects.toThrow(Forbidden);
    await expect(giveItemAccess(owner, { itemId: items.get("Group"), personId: (await other.person("member")) })).rejects.toThrow("of this Workspace");
    expect((await listNumbers(owner, hierarchy)).map((n) => n.id)).toEqual([sales]);
  });
});

describe("Item Access", () => {
  it("shows the item and below, nothing above or beside, and follows a move", async () => {
    expect(await sees(member)).toEqual([]);
    await giveItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    expect(await sees(member)).toEqual(["Austria", "DACH", "Germany"]);
    expect(await listItemAccess(owner, hierarchy)).toHaveLength(1);
    const ways = await accessWays(owner, "metric", await cellOf("Germany"));
    expect(ways.find((w) => w.personId === member.personId)?.ways).toEqual([{ kind: "item" }]);

    await moveItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", itemId: items.get("Germany"), parentId: items.get("Nordics") });
    expect(await sees(member)).toEqual(["Austria", "DACH"]);

    await removeItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    expect(await sees(member)).toEqual([]);
  });

  it("gives a Guest only what was given, also through a Group", async () => {
    const group = (await db().from("groups").insert({ workspace_id: ws.id, name: `Partners ${ws.id}` }).select("id").single().throwOnError()).data!.id as number;
    await db().from("group_members").insert({ workspace_id: ws.id, group_id: group, user_id: guest.personId }).throwOnError();
    await giveItemAccess(owner, { itemId: items.get("Nordics"), groupId: group });
    expect(await sees(guest)).toEqual(["Germany", "Nordics"]);
    expect(await sees(member)).toEqual([]);
  });

  it("is the only way a cell is shared", async () => {
    const cell = await cellOf("Group");
    await expect(share(owner, "metric", cell, member.personId!, "viewer")).rejects.toThrow("only through the Hierarchy");
    const group = (await db().from("groups").select("id").eq("workspace_id", ws.id).limit(1).single().throwOnError()).data!.id as number;
    await expect(shareWithGroup(owner, "metric", cell, group, "viewer")).rejects.toThrow("only through the Hierarchy");
    const { error } = await db().from("shares").insert({ workspace_id: ws.id, object_type: "metric", object_id: cell, user_id: member.personId, role: "viewer" });
    expect(error?.code).toBe("ZF4H6");
    await expect(assertOutsidersMayReceive(ws.id, [cell], "link")).rejects.toThrow("only through the Hierarchy");
    // A dashboard of their own that names a cell gives no sight of it.
    const metrics = await getMetrics(ws.id);
    const facts = { metrics: metrics.map((m) => ({ ...m, workspace_id: ws.id })), tokens: [], shares: [], deckDocuments: [], dashboardWidgets: [{ workspace_id: ws.id, metric_ids: [cell], settings: {} }] };
    expect(visibleMetricIdsFrom(ws.id, member.personId!, facts as Parameters<typeof visibleMetricIdsFrom>[2]).has(cell)).toBe(false);
  });

  it("is not got round by naming a Submitter, who may still send the value by their link", async () => {
    const cell = await cellOf("Austria");
    const submitter = ws.actor(await ws.person("member"), "member");
    const code = await ws.token(cell, submitter.personId!);
    expect(await sees(submitter)).toEqual([]);
    expect((await accessWays(owner, "metric", cell)).some((w) => w.personId === submitter.personId)).toBe(false);
    expect(await submitValue({ source: "web_form", sender: code, text: "7" }, { notifyCorrection: async () => {}, afterValue: async () => [] })).toMatchObject({ ok: true });
  });

  it("keeps cells out of Release Lists", async () => {
    const cell = await cellOf("Austria");
    const list = (await db().from("release_lists").insert({ workspace_id: ws.id, owner_id: owner.personId, name: "Investors" }).select("id").single().throwOnError()).data!.id as string;
    const item = await db().from("release_list_items").insert({ workspace_id: ws.id, list_id: list, metric_id: cell, position: 1 });
    expect(item.error?.code).toBe("ZF4H6");
    const release = await db().from("releases").insert({ workspace_id: ws.id, list_id: list, metric_id: cell, version: 1, metric_name: "Revenue", format: "number", period_start: "2026-01-01", value: 1, reason: "test" });
    expect(release.error?.code).toBe("ZF4H6");
  });
});

describe("what a cell gives away", () => {
  it("tells the holder of a form link only that another's value is there", async () => {
    const cell = await cellOf("Nordics");
    const submitter = ws.actor(await ws.person("member"), "member");
    const code = await ws.token(cell, submitter.personId!);
    const ownerCode = await ws.token(cell, owner.personId!);
    await submitValue({ source: "web_form", sender: ownerCode, text: "41" }, { notifyCorrection: async () => {}, afterValue: async () => [] });
    const form = await submissionForm(code);
    expect(form && "currentHidden" in form && { current: form.current, hidden: form.currentHidden }).toEqual({ current: null, hidden: true });
    const answer = await submitValue({ source: "web_form", sender: code, text: "43" }, { notifyCorrection: async () => {}, afterValue: async () => [] });
    expect((answer as { detail: string }).detail).not.toContain("41");
    const metric = (await getMetrics(ws.id)).find((m) => m.id === cell)!;
    const period = form && "period" in form ? String(form.period) : "";
    expect(await cellValueHidden(ws.id, metric, owner.personId)).toBe(false);
  });

  it("does not tell a blind sender another's forecast either", async () => {
    const cell = await cellOf("DACH");
    await db().from("metrics").update({ accepts_future: true }).eq("id", cell).throwOnError();
    const submitter = ws.actor(await ws.person("member"), "member");
    const code = await ws.token(cell, submitter.personId!);
    const ownerCode = await ws.token(cell, owner.personId!);
    const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
    const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 1);
    expect(await submitValue({ source: "api", sender: ownerCode, text: "", value: { value: 41 }, period }, quiet)).toMatchObject({ ok: true });
    const answer = await submitValue({ source: "api", sender: code, text: "", value: { value: 43 }, period }, quiet);
    expect(answer).toMatchObject({ ok: true });
    const { detail } = answer as { detail: string };
    expect(detail).toContain("(a forecast)");
    expect(detail).not.toContain("41");
  });
  it("answers for one person's access the same as for everyone's", async () => {
    await giveItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    const mine = (await getShares(ws.id, false, member.personId!)).filter((s) => s.user_id === member.personId).map((s) => s.object_id).sort();
    const all = (await getShares(ws.id)).filter((s) => s.user_id === member.personId).map((s) => s.object_id).sort();
    expect(mine.length).toBeGreaterThan(0);
    expect(mine).toEqual(all);
    await removeItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
  });

  it("takes no Workflow whose named Approver cannot see the number, and no hand-over", async () => {
    const cell = await cellOf("Austria");
    const wf = await saveWorkflow(owner, null, "Check", { steps: [{ type: "approve", id: "approve-step-aaaa", approvers: [member.personId], values: "every" }, { type: "publish", lock: true }] } as never);
    await expect(setMetricWorkflow(owner, cell, wf)).rejects.toThrow("cannot see a number");
    await expect(handOverMetric(owner, cell, member.personId!)).rejects.toThrow("not handed over");
    // Named while they saw it, passed over once they no longer do.
    await giveItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    await setMetricWorkflow(owner, cell, wf);
    expect((await valueOutlook(cell, owner.personId!))?.approver).toBe(member.personId);
    await removeItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    expect((await valueOutlook(cell, owner.personId!))?.approver).not.toBe(member.personId);
    await setMetricWorkflow(owner, cell, null);
  });
  it("asks only Approvers who see the number, holds it when none does, and tells a blind sender nothing", async () => {
    const cell = await cellOf("Austria");
    const [second, third] = [await ws.person("member"), await ws.person("member")];
    const people = [third, member.personId!, second];
    const access = (who: string, on: boolean) => (on ? giveItemAccess : removeItemAccess)(owner, { itemId: items.get("DACH"), personId: who });
    for (const p of people) await access(p, true);
    const config = { steps: [{ type: "approve", id: "approve-step-bbbb", approvers: people, values: "every" }, { type: "publish", lock: true }] } as never;
    const wf = await saveWorkflow(owner, null, "Three", config);
    await setMetricWorkflow(owner, cell, wf);
    await access(third, false);
    await expect(saveWorkflow(owner, wf, "Three", config)).rejects.toThrow("cannot see a number");

    const submitter = await ws.person("member");
    const [code, ownerCode] = [await ws.token(cell, submitter), await ws.token(cell, owner.personId!)];
    const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
    await submitValue({ source: "web_form", sender: ownerCode, text: "41" }, quiet);
    const form = await submissionForm(ownerCode);
    const period = form && "period" in form ? String(form.period) : "";
    const task = async () => (await db().from("actions").select("id, assignee_id, asker_id").eq("metric_id", cell).eq("purpose", "approval").eq("status", "open").single().throwOnError()).data!;
    const state = async () => (await db().from("period_states").select("state, approval_step, approval_action_id").eq("metric_id", cell).eq("period_start", period).single().throwOnError()).data!;

    // One named Approver is blind: held, rather than counted with an Approval fewer.
    expect((await onValue(cell, period, owner.personId!)).join()).toContain("cannot see");
    expect(await state()).toMatchObject({ state: "approval", approval_action_id: null });
    await access(third, true);
    await onValue(cell, period, owner.personId!);
    expect((await task()).assignee_id).toBe(third);
    await approve(ws.id, (await task()).id, third);
    expect((await task()).assignee_id).toBe(member.personId);
    expect((await state()).approval_step).toBe(1);

    // Sight lost mid-round: neither approve nor send back, and no figure in the question, a Correction or its message.
    const first = (await task()).id;
    await postReply(ws.id, first, owner.personId!, "Should be 1234", 1234);
    await access(member.personId!, false);
    const shown = (await actionThread(ws.actor(member.personId!, "member"), first))!;
    expect(shown.action.question).toBe("A value to approve.");
    expect(shown.observation).toBeNull();
    expect(JSON.stringify(shown.messages)).not.toContain("1234");
    expect((await readableActions(ws.id, member.personId!)).find((a) => a.id === first)!.question).toBe("A value to approve.");
    await postReply(ws.id, first, owner.personId!, "Rather 5678", 5678);
    const sent = await opened("deliveries", ws.id, await rowsOf("deliveries", { workspace_id: ws.id, recipient_id: member.personId!, action_id: first, kind: "reply" }));
    expect(sent.length).toBe(2);
    expect(String(sent.at(-1)!.body)).not.toMatch(/5[,. ']?678|(^|\D)41(\D|$)/);
    await expect(approve(ws.id, first, member.personId!)).rejects.toThrow("do not see");
    await expect(sendBack(ws.id, first, member.personId!, "check")).rejects.toThrow("do not see");

    // The one still to come loses sight: the period waits, it is not counted with one Approval.
    await access(member.personId!, true);
    await access(second, false);
    expect(await approve(ws.id, first, member.personId!)).toContain("still waits");
    expect(await state()).toMatchObject({ state: "approval", approval_action_id: null });

    // The same with a yes already given for the range: it is the first step's, not the whole round's.
    const recording = (await db().from("value_recordings").select("id").eq("metric_id", cell).eq("period_start", period).is("undone_at", null).order("id", { ascending: false }).limit(1).single().throwOnError()).data!.id;
    await db().from("period_states").update({ state: "submitted", outside_approved_recording_id: recording, outside_approved_by: member.personId }).eq("metric_id", cell).eq("period_start", period).throwOnError();
    expect((await onValue(cell, period, owner.personId!, { rangeApprovedBy: member.personId! })).join()).toContain("cannot see");
    expect(await state()).toMatchObject({ state: "approval", approval_action_id: null });

    // Nobody named sees it: held, no Self-check and no count.
    await access(member.personId!, false);
    expect((await onValue(cell, period, owner.personId!)).join()).toContain("cannot see");
    expect(await state()).toMatchObject({ state: "approval", approval_action_id: null });

    // Reordered mid-round: whoever has not approved is still asked before the value counts.
    await access(member.personId!, true);
    await access(second, true);
    await onValue(cell, period, owner.personId!);
    expect((await task()).assignee_id).toBe(third);
    await saveWorkflow(owner, wf, "Three", { steps: [{ type: "approve", id: "approve-step-bbbb", approvers: [member.personId!, second, third], values: "every" }, { type: "publish", lock: true }] } as never);
    await approve(ws.id, (await task()).id, third);
    expect(await state()).toMatchObject({ state: "approval", approval_step: 0 });
    expect((await task()).assignee_id).toBe(member.personId);
    await approve(ws.id, (await task()).id, member.personId!);
    expect((await task()).assignee_id).toBe(second);

    // A sender who may not see what stands there gets no name, no numbers, and asks nothing in a Thread.
    await access(member.personId!, true);
    await db().from("metrics").update({ submission_rule: "add" }).eq("id", cell).throwOnError();
    await submitValue({ source: "web_form", sender: code, text: "43" }, quiet);
    const said = (await onValue(cell, period, submitter, { finish: true })).join();
    expect(said).toContain("approval asked");
    expect(said).not.toContain("from ");
    expect((await task()).asker_id).not.toBe(submitter);
    // A waiting value keeps its Workflow; decide it before taking the Workflow off.
    await expect(setMetricWorkflow(owner, cell, null)).rejects.toThrow("waiting for approval");
    const waiting = await task();
    await sendBack(ws.id, waiting.id, waiting.assignee_id!, "check");
    await setMetricWorkflow(owner, cell, null);
  });
});

describe("a number others have a part in", () => {
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };

  it("is not said to a sender without access, by chat or after their own value", async () => {
    const cell = await cellOf("Nordics");
    const sender = await ws.person("member");
    await db().from("metrics").update({ submission_rule: "add", sources: ["slack", "web_form"] }).eq("id", cell).throwOnError();
    const [code, ownerCode] = [await ws.token(cell, sender), await ws.token(cell, await ws.person("member"))];
    await submitValue({ source: "web_form", sender: ownerCode, text: "4711" }, quiet);
    const slug = (await getMetrics(ws.id)).find((m) => m.id === cell)!.slug;
    const said = await captureValue(ws.actor(sender, "member"), { message: "2", source: "slack", sender: "U9", pick: { metric: slug } }, quiet);
    expect(said.parts).toMatchObject([{ kind: "recorded", status: "recorded", total: null, detail: "Recorded." }]);
    expect(standing(JSON.stringify(said))).not.toMatch(/(?<![\w-])4[,. ']?71[13](?![\w-])/);
    // Having sent what stands there opens nothing: not the latest sender of an added total, not after a change of rule, not
    // in a period nothing stands in yet.
    const form = await submissionForm(code);
    const period = form && "period" in form ? String(form.period) : "";
    const row = (await getMetrics(ws.id)).find((m) => m.id === cell)!;
    for (const submission_rule of ["add", "overwrite"] as const) expect(await cellValueHidden(ws.id, { ...row, submission_rule }, sender)).toBe(true);
    await db().from("metrics").update({ submission_rule: "overwrite" }).eq("id", cell).throwOnError();

    // A late value on the locked period opens a Thread: it names their own figure, never what stands in the cell.
    await db().from("period_states").upsert({ workspace_id: ws.id, metric_id: cell, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" }).throwOnError();
    expect(await submitValue({ source: "web_form", sender: code, text: "7" }, quiet)).toMatchObject({ outcome: "proposed_locked" });
    const late = (await db().from("actions").select("id").eq("metric_id", cell).eq("asker_id", sender).single().throwOnError()).data!.id as number;
    const thread = (await actionThread(ws.actor(sender, "member"), late))!;
    expect(thread.observation).toBeNull();
    expect(thread.messages.map((m) => Number((m as { correction_value: unknown }).correction_value))).toEqual([7]);
  });
});

describe("the combined form", () => {
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };

  it("does not show a sender without access what stands in the combined form", async () => {
    const sender = await ws.person("member", { email: `blind-${Math.random().toString(36).slice(2, 10)}@example.test` });
    const [cell, beside] = [await cellOf("Germany"), await cellOf("Group")];
    for (const c of [cell, beside]) await ws.token(c, sender);
    await askForMissingValues(owner);
    const [delivery] = await opened("deliveries", ws.id, await rowsOf("deliveries", { workspace_id: ws.id, recipient_id: sender }));
    const text = await withFormLink(String(delivery!.body), { id: Number(delivery!.id), workspace_id: ws.id, form_token_id: null, combined: true }, "https://ziffr.example.test");
    const link = /\/submit\/all\/([A-Za-z0-9_-]{43})/.exec(text)![1]!;
    await submitValue({ source: "web_form", sender: await ws.token(cell, owner.personId!), text: "4711" }, quiet);
    const blind = JSON.stringify((await combinedForm(link))!.rows);
    expect(blind).toContain("a value");
    expect(standing(blind)).not.toMatch(/(?<![\w-])4[,. ']?711(?![\w-])/);
    await giveItemAccess(owner, { itemId: items.get("Germany"), personId: sender });
    expect(JSON.stringify((await combinedForm(link))!.rows)).toMatch(/4[,. ']?711/);
  });
});

describe("adding an item when its numbers cannot be made", () => {
  it("says so and still records that the item was added", async () => {
    const added0 = async () => (await db().from("audit_events").select("kind").eq("workspace_id", ws.id).eq("kind", "hierarchy.item_added").throwOnError()).data!.length;
    const before = await added0();
    failing.cells = true;
    try {
      await expect(addItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", name: "Poland", parentId: items.get("Nordics") })).rejects.toThrow("not every number");
    } finally {
      failing.cells = false;
    }
    const added = (await getHierarchy(owner, hierarchy)).items.find((i) => i.name === "Poland")!;
    expect(await added0()).toBe(before + 1);
    items.set("Poland", added.id);
  });
});

describe("changing and removing a number", () => {
  it("renames every cell, holds the period once a value is there, and keeps values on removal", async () => {
    const input = { hierarchyId: hierarchy, numberId: sales, name: "Turnover", rule: "own", unit: "EUR", period: "month" };
    await expect(editNumber(member, input)).rejects.toThrow(Forbidden);
    await expect(removeNumber(member, input)).rejects.toThrow(Forbidden);
    await editNumber(owner, input);
    const cells = (await getMetrics(ws.id)).filter((m) => m.hierarchy_item_id);
    expect(cells.every((m) => m.name.startsWith("Turnover, ") && m.unit === "EUR")).toBe(true);
    await expect(editNumber(owner, { ...input, period: "week" })).rejects.toThrow("already recorded");

    const before = (await db().from("observations").select("id").eq("workspace_id", ws.id).throwOnError()).data!.length;
    await removeNumber(owner, input);
    expect(await listNumbers(owner, hierarchy)).toEqual([]);
    expect((await db().from("observations").select("id").eq("workspace_id", ws.id).throwOnError()).data).toHaveLength(before);
    expect((await getMetrics(ws.id)).filter((m) => m.hierarchy_item_id).every((m) => m.archived_at)).toBe(true);
    // Brought back: the same cells with their values, and one for an item added meanwhile.
    expect((await listRemovedNumbers(owner, hierarchy)).map((n) => n.name)).toEqual(["Turnover"]);
    await expect(restoreNumber(member, input)).rejects.toThrow(Forbidden);
    // One cell of a removed number is neither brought back nor deleted on its own.
    const one = (await getMetrics(ws.id)).find((m) => m.id === cells.find((c) => c.owner_id === owner.personId)!.id)!;
    await expect(restoreMetric(owner, one.id)).rejects.toThrow("number removed");
    await expect(deleteMetric(owner, one.id, one.name)).rejects.toThrow("number removed");
    // A bring back that fails halfway leaves no live cell under the removed number.
    failing.restore = true;
    try {
      await expect(restoreNumber(owner, input)).rejects.toThrow("halfway");
    } finally {
      failing.restore = false;
    }
    expect((await listRemovedNumbers(owner, hierarchy)).map((n) => n.id)).toEqual([sales]);
    expect((await getMetrics(ws.id)).filter((m) => m.hierarchy_item_id).every((m) => m.archived_at)).toBe(true);
    await restoreNumber(owner, input);
    expect((await listNumbers(owner, hierarchy)).map((n) => n.id)).toEqual([sales]);
    expect(await listRemovedNumbers(owner, hierarchy)).toEqual([]);
    const back = (await getMetrics(ws.id)).filter((m) => m.hierarchy_item_id);
    expect(back.some((m) => m.archived_at)).toBe(false);
    expect(back.map((m) => m.id)).toEqual(expect.arrayContaining(cells.map((m) => m.id)));
    await expect(restoreNumber(owner, input)).rejects.toThrow("not found");

    // Its name may be taken while it is away; then it stays away.
    await removeNumber(owner, input);
    await attachNumber(owner, { hierarchyId: hierarchy, name: "Turnover", rule: "own" });
    await expect(restoreNumber(owner, input)).rejects.toThrow("already a number");
  });

  it("leaves the message to leads off after a removal, a restore and a change to or from an own figure", async () => {
    const { id: numberId } = await attachNumber(owner, { hierarchyId: hierarchy, name: "Leads message", rule: "added_up" });
    const at = { hierarchyId: hierarchy, numberId };
    const row = async () => (await db().from("hierarchy_numbers").select("tell_leads").eq("id", numberId).single().throwOnError()).data!.tell_leads;
    const on = () => db().from("hierarchy_numbers").update({ tell_leads: true }).eq("id", numberId).throwOnError();
    const edit = (rule: string) => editNumber(owner, { ...at, name: "Leads message", rule, unit: "", period: "month" });

    await setTellLeads(owner, { ...at, on: true });
    await edit("added_up");
    expect(await row()).toBe(true);
    await edit("own");
    expect(await row()).toBe(false);
    // A number stored with it on while its figure is its own stays off when added up again.
    await on();
    await edit("added_up");
    expect(await row()).toBe(false);
    await on();
    await removeNumber(owner, at);
    expect(await row()).toBe(false);
    await on();
    await restoreNumber(owner, at);
    expect(await row()).toBe(false);
    await removeNumber(owner, at);
  });
});
