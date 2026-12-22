// Numbers and Item Access against the database (GLOSSARY: Hierarchy cell, Item Access; spec 0131): who sees which cells,
// that nothing above or beside the item is seen, that cells are shared no other way and count against no limit.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { getShares, visibleMetricIds } from "@ziffr/core/access";
import { cellValueHidden } from "@ziffr/core/cell-sight";
import { handOverMetric } from "@ziffr/core/metric-owner";
import { submissionForm } from "@ziffr/core/page-data";
import { approve, onValue, resumeCellApprovals, sendBack, valueOutlook } from "@ziffr/core/workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "@ziffr/core/workflows";
import { accessWays } from "@ziffr/core/access-ways";
import { db } from "@ziffr/core/db";
import { combinedForm } from "@ziffr/core/combined-form";
import { withFormLink } from "@ziffr/core/internal/delivery-send";
import { askForMissingValues } from "@ziffr/core/questions";
import { assertOutsidersMayReceive } from "@ziffr/core/derived-offered";
import { share, shareWithGroup } from "@ziffr/core/sharing";
import { decideCorrection, submitValue } from "@ziffr/core/submissions";
import { insertSealed } from "@ziffr/core/sealed-columns";
import { opened, rowsOf, workspace } from "@ziffr/core/test/db-fixtures";
import { visibleMetricIdsFrom } from "@ziffr/core/visibility";
import { getMetrics } from "@ziffr/core/workspace-data";
import { addItem, createHierarchy, getHierarchy, moveItem, previewHierarchy } from "./hierarchies";
import { attachNumber, editNumber, giveItemAccess, listItemAccess, listNumbers, listRemovedNumbers, removeItemAccess, removeNumber, restoreNumber } from "./numbers";

vi.mock("@ziffr/core/combined-switch", () => ({ combinedPromptsOn: () => true }));

const failing = vi.hoisted(() => ({ cells: false }));
vi.mock("@ziffr/core/hierarchy-cells", async (original) => {
  const real = await original<typeof import("@ziffr/core/hierarchy-cells")>();
  return { ...real, createMissingCells: async (...args: Parameters<typeof real.createMissingCells>) => {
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
    expect(await cellValueHidden(ws.id, metric, owner.personId, period)).toBe(false);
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

    // The first named one is blind: the next is asked, at their own step.
    await onValue(cell, period, owner.personId!);
    expect((await task()).assignee_id).toBe(member.personId);
    expect((await state()).approval_step).toBe(1);

    // Sight lost mid-round: neither approve nor send back.
    await access(member.personId!, false);
    const first = (await task()).id;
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
    expect((await onValue(cell, period, owner.personId!, { rangeApprovedBy: member.personId! })).join()).toContain("still waits");
    expect(await state()).toMatchObject({ state: "approval", approval_action_id: null });

    // Nobody named sees it: held, no Self-check and no count.
    await access(member.personId!, false);
    expect((await onValue(cell, period, owner.personId!)).join()).toContain("no Approver can see");
    expect(await state()).toMatchObject({ state: "approval", approval_action_id: null });

    // A sender who may not see what stands there gets no name, no numbers, and asks nothing in a Thread.
    await access(second, true);
    await db().from("metrics").update({ submission_rule: "add" }).eq("id", cell).throwOnError();
    await submitValue({ source: "web_form", sender: code, text: "43" }, quiet);
    const said = (await onValue(cell, period, submitter, { finish: true })).join();
    expect(said).toContain("approval asked");
    expect(said).not.toContain("from ");
    expect((await task()).asker_id).not.toBe(submitter);
    await setMetricWorkflow(owner, cell, null);
  });
});

describe("a value nobody named can see", () => {
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };

  it("starts the round again at the first step when an Approver is given access", async () => {
    const cell = await cellOf("Nordics");
    const [first, second, submitter] = [await ws.person("member"), await ws.person("member"), await ws.person("member")];
    const access = (who: string, on: boolean) => (on ? giveItemAccess : removeItemAccess)(owner, { itemId: items.get("Nordics"), personId: who });
    for (const p of [first, second]) await access(p, true);
    const wf = await saveWorkflow(owner, null, "Two", { steps: [{ type: "approve", id: "approve-step-cccc", approvers: [first, second], values: "every" }, { type: "publish", lock: true }] } as never);
    await setMetricWorkflow(owner, cell, wf);
    await access(second, false);
    const code = await ws.token(cell, submitter);
    await submitValue({ source: "web_form", sender: code, text: "12" }, quiet);
    const form = await submissionForm(code);
    const period = form && "period" in form ? String(form.period) : "";
    await onValue(cell, period, submitter);
    const tasks = async () => (await db().from("actions").select("id, assignee_id").eq("metric_id", cell).eq("purpose", "approval").eq("status", "open").throwOnError()).data!;
    const state = async () => (await db().from("period_states").select("state, approval_step, approval_action_id").eq("metric_id", cell).eq("period_start", period).single().throwOnError()).data!;
    await approve(ws.id, (await tasks())[0]!.id, first);
    expect(await state()).toMatchObject({ state: "approval", approval_action_id: null });
    expect(await tasks()).toEqual([]);

    // Access for someone who is no Approver moves nothing.
    await access(await ws.person("member"), true);
    expect(await tasks()).toEqual([]);

    await access(second, true);
    // Asked from the first step again: the Approval given before does not count.
    expect((await tasks()).map((t) => t.assignee_id)).toEqual([first]);
    expect(await state()).toMatchObject({ state: "approval", approval_step: 0 });
    await approve(ws.id, (await tasks())[0]!.id, first);
    expect((await tasks()).map((t) => t.assignee_id)).toEqual([second]);
    await approve(ws.id, (await tasks())[0]!.id, second);
    expect((await state()).state).not.toBe("approval");
    await setMetricWorkflow(owner, cell, null);
  });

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
    expect(blind).not.toMatch(/4[,. ']?711/);
    await giveItemAccess(owner, { itemId: items.get("Germany"), personId: sender });
    expect(JSON.stringify((await combinedForm(link))!.rows)).toMatch(/4[,. ']?711/);
  });

  /** A cell held after the first of its Approvers said yes, with one more of them still without access. */
  async function heldPartway(name: string) {
    // An item of its own, so that its cell has no value from another test.
    const item = `Item of ${name}`;
    items.set(item, (await addItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", name: item, parentId: items.get("DACH") })).id);
    const cell = await cellOf(item);
    const [first, second, submitter] = [await ws.person("member"), await ws.person("member"), await ws.person("member")];
    const access = (who: string, on: boolean) => (on ? giveItemAccess : removeItemAccess)(owner, { itemId: items.get(item), personId: who });
    for (const p of [first, second]) await access(p, true);
    const config = (approvers: string[]) => ({ steps: [{ type: "approve", id: "approve-step-dddd", approvers, values: "every" }, { type: "publish", lock: true }] }) as never;
    const wf = await saveWorkflow(owner, null, name, config([first, second]));
    await setMetricWorkflow(owner, cell, wf);
    await access(second, false);
    const code = await ws.token(cell, submitter);
    await submitValue({ source: "web_form", sender: code, text: "12" }, quiet);
    const form = await submissionForm(code);
    const period = form && "period" in form ? String(form.period) : "";
    await onValue(cell, period, submitter);
    const tasks = async () => (await db().from("actions").select("id, assignee_id").eq("metric_id", cell).eq("purpose", "approval").eq("status", "open").throwOnError()).data!;
    const state = async () => (await db().from("period_states").select("state, approval_step, approval_action_id, approval_for").eq("metric_id", cell).eq("period_start", period).single().throwOnError()).data!;
    await approve(ws.id, (await tasks())[0]!.id, first);
    return { cell, first, second, submitter, access, code, period, tasks, state, rewrite: (a: string[]) => saveWorkflow(owner, wf, name, config(a)), done: () => setMetricWorkflow(owner, cell, null) };
  }

  it("skips no Approver when the list changed while it waited", async () => {
    const h = await heldPartway("Changed list");
    const newer = await ws.person("member");
    await h.access(newer, true);
    await h.rewrite([newer, h.first]);
    await resumeCellApprovals(ws.id);
    expect((await h.tasks()).map((t) => t.assignee_id)).toEqual([newer]);
    expect(await h.state()).toMatchObject({ approval_step: 0 });
    await h.done();
  });

  it("gives a newer value nothing of the round before it, and judges it under its own sender", async () => {
    const h = await heldPartway("Newer value");
    const other = await ws.person("member");
    // Sent by another person, and not judged yet when access is given.
    await submitValue({ source: "web_form", sender: await ws.token(h.cell, other), text: "99" }, quiet);
    await h.access(h.second, true);
    expect((await h.tasks()).map((t) => t.assignee_id)).toEqual([h.first]);
    expect(await h.state()).toMatchObject({ state: "approval", approval_step: 0, approval_for: other });
    await h.done();
  });

  it("asks someone who sent the value nothing about it, whatever their place in the list", async () => {
    const h = await heldPartway("Own value");
    // The one who approved now sends the value themselves: they may not count as an Approver of it.
    await submitValue({ source: "web_form", sender: await ws.token(h.cell, h.first), text: "13" }, quiet);
    await h.access(h.second, true);
    expect((await h.tasks()).map((t) => t.assignee_id)).toEqual([h.second]);
    expect(await h.state()).toMatchObject({ approval_for: h.first });
    await h.done();
  });

  it("does not let a named Approver approve their own accepted Correction", async () => {
    const item = "Item of Correction";
    items.set(item, (await addItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", name: item, parentId: items.get("DACH") })).id);
    const cell = await cellOf(item);
    const [corrector, second, submitter] = [await ws.person("member"), await ws.person("member"), await ws.person("member")];
    // Both see it while the Workflow is chosen; the second then loses access.
    for (const personId of [corrector, second]) await giveItemAccess(owner, { itemId: items.get(item), personId });
    const wf = await saveWorkflow(owner, null, "Corrected", { steps: [{ type: "approve", id: "approve-step-eeee", approvers: [corrector, second], values: "every" }, { type: "publish", lock: true }] } as never);
    await setMetricWorkflow(owner, cell, wf);
    await removeItemAccess(owner, { itemId: items.get(item), personId: second });
    const code = await ws.token(cell, submitter);
    await submitValue({ source: "web_form", sender: code, text: "12" }, quiet);
    const form = await submissionForm(code);
    const period = form && "period" in form ? String(form.period) : "";
    await onValue(cell, period, submitter);
    const tasks = async () => (await db().from("actions").select("assignee_id").eq("metric_id", cell).eq("purpose", "approval").eq("kind", "task").eq("status", "open").throwOnError()).data!.map((t) => t.assignee_id);
    const state = async () => (await db().from("period_states").select("state, approval_for").eq("metric_id", cell).eq("period_start", period).single().throwOnError()).data!;
    expect(await tasks()).toEqual([corrector]);
    // The Approver proposes another figure, and the Metric Owner accepts it: it is now their own, and nobody else sees it.
    const [action] = await insertSealed("actions", ws.id, [{ metric_id: cell, period_start: period, asker_id: owner.personId, assignee_id: corrector, question: "Is 12 right?", kind: "question" }], "id") as { id: number }[];
    const [message] = await insertSealed("thread_messages", ws.id, [{ action_id: action!.id, author_id: corrector, body: "Correction: 13", correction_value: 13, correction_status: "proposed" }], "id") as { id: number }[];
    await decideCorrection(owner, message!.id, true, { notifyDecision: async () => {}, afterValue: onValue });
    expect(await tasks()).toEqual([]);
    expect(await state()).toMatchObject({ state: "approval", approval_for: corrector });
    await giveItemAccess(owner, { itemId: items.get(item), personId: second });
    expect(await tasks()).toEqual([second]);
    expect(await state()).toMatchObject({ approval_for: corrector });
    await setMetricWorkflow(owner, cell, null);
  });

  it("writes a restarted round only for the recording it was judged on", async () => {
    const h = await heldPartway("Race");
    const recording = (await db().from("value_recordings").select("id").eq("metric_id", h.cell).eq("period_start", h.period).is("undone_at", null).order("id", { ascending: false }).limit(1).single().throwOnError()).data!.id as number;
    const write = async (p: number) => (await db().rpc("set_period_state_if_latest", { p_metric: h.cell, p_period: h.period, p_undos: 0, p_recording: p, p_state: { state: "approval", approval_step: 1 } }).throwOnError()).data;
    expect(await write(recording - 1)).toBe(false);
    expect(await write(recording)).toBe(true);
    // A newer value that needs no Approval takes neither the note nor the step of the held one along.
    await setMetricWorkflow(owner, h.cell, await saveWorkflow(owner, null, "Only publish", { steps: [{ type: "publish", lock: true }] } as never));
    await submitValue({ source: "web_form", sender: h.code, text: "14" }, quiet);
    await onValue(h.cell, h.period, h.submitter);
    const after = (await db().from("period_states").select("state, note, approval_step, approval_for").eq("metric_id", h.cell).eq("period_start", h.period).single().throwOnError()).data!;
    expect(after).toMatchObject({ note: null, approval_step: null, approval_for: null });
    expect(after.state).not.toBe("approval");
    await h.done();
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
});
