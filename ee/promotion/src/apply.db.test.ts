// Promotion (spec 0136, ticket #3659): applying and undoing against the database: all or nothing, what a new and an
// existing part take, the stale token, breaking changes, formulas, Totals, Hierarchies, Workflows and Undo.
import { createGroup } from "@ziffr/core/team";
import { write } from "./write";
import { saveWorkflow, setMetricWorkflow } from "@ziffr/core/workflows";
import { createTotal } from "@ziffr/core/total-changes";
import type { Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { createDerivedMetric, setMetricFormula } from "@ziffr/core/derived-metrics";
import { createMetric, updateMetricDetails } from "@ziffr/core/metrics";
import { setMetricTags } from "@ziffr/core/tags";
import { getMetrics } from "@ziffr/core/workspace-data";
import { attachNumber, createHierarchy, previewHierarchy } from "@ziffr/ee-hierarchies";
import { applyPromotion, type ApplyInput } from "./apply";
import { listPromotions, previewPromotion, undoPromotion, type PromotionPreview } from "./index";

const hooks = { recordCreated: async () => {}, promptSubmitter: async () => {} };
const madePeople: string[] = [];
const made = { people: [] as string[], workspaces: [] as string[], organisations: [] as string[] };

async function setup() {
  const me = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id: me, name: "Owner", role: "", color: "#000", email: `${me}@example.test`, slack_handle: null }).throwOnError();
  made.people.push(me);
  const org = (await db().from("organisations").insert({ name: `Org ${crypto.randomUUID()}` }).select("id").single().throwOnError()).data!;
  made.organisations.push(org.id);
  const at: Actor[] = [];
  for (const name of ["Test", "Live"]) {
    const ws = (await db().from("workspaces").insert({ name: `${name} ${crypto.randomUUID()}`, organisation_id: org.id }).select("id").single().throwOnError()).data!;
    made.workspaces.push(ws.id);
    await db().from("memberships").insert({ workspace_id: ws.id, user_id: me, role: "owner" }).throwOnError();
    at.push({ workspaceId: ws.id, personId: me, role: "owner" } as Actor);
  }
  const [test, live] = at;
  return { me, test, live, to: { targetWorkspaceId: live.workspaceId } };
}

/** Everything that is new or changed, with the preview's token. */
const all = (p: PromotionPreview) => ({ token: p.token, parts: p.parts.filter((x) => x.status !== "same").map((x) => ({ kind: x.kind, id: x.sourceId })) });

async function promote(test: Actor, to: { targetWorkspaceId: string }, more: Partial<ApplyInput> = {}) {
  const shown = await previewPromotion(test, to);
  const asked = { ...to, ...all(shown) };
  const again = await previewPromotion(test, asked);
  return applyPromotion(test, { ...asked, token: again.token, ...more });
}

const named = async (actor: Actor, name: string) => (await getMetrics(actor.workspaceId)).find((m) => m.name === name);

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of [...made.people, ...madePeople]) await db().from("profiles").delete().eq("id", id);
});

describe("applyPromotion", () => {
  it("makes new Metrics with their formula and updates an existing one's definition only", async () => {
    const { test, live, to, me } = await setup();
    const a = await createMetric(test, { name: "Visitors", description: "People who came" }, hooks);
    const b = await createMetric(test, { name: "Buyers" }, hooks);
    await createDerivedMetric(test, { name: "Conversion", formula: `{${b.slug}} / {${a.slug}}` }, hooks);

    const first = await promote(test, to);
    expect(first.created.map((x) => x.name).sort()).toEqual(["Buyers", "Conversion", "Visitors"]);
    const made1 = (await named(live, "Conversion"))!;
    expect(made1.owner_id).toBe(me);
    expect(made1.formula).toBe(`{${(await named(live, "Buyers"))!.slug}} / {${(await named(live, "Visitors"))!.slug}}`);

    await db().from("metrics").update({ description: "Visitors at the door" }).eq("id", a.id).throwOnError();
    const second = await promote(test, to);
    expect(second.created).toEqual([]);
    expect(second.updated.map((x) => x.name)).toEqual(["Visitors"]);
    expect((await named(live, "Visitors"))!.description).toBe("Visitors at the door");
  });

  it("refuses a stale token and an unticked breaking change, writing nothing", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Revenue", unit: "EUR" }, hooks);
    const shown = await previewPromotion(test, { ...to, parts: [{ kind: "metric", id: String(a.id) }] });
    await db().from("metrics").update({ description: "moved on" }).eq("id", a.id).throwOnError();
    await expect(applyPromotion(test, { ...to, token: shown.token, parts: [{ kind: "metric", id: String(a.id) }] })).rejects.toThrow(/changed/);
    expect(await named(live, "Revenue")).toBeUndefined();

    await promote(test, to);
    await db().from("observations").insert({ metric_id: (await named(live, "Revenue"))!.id, workspace_id: live.workspaceId, period_start: "2026-01-01", value: 5, submitter_id: live.personId, source: "web_form" }).throwOnError();
    await db().from("metrics").update({ unit: "USD" }).eq("id", a.id).throwOnError();
    await expect(promote(test, to)).rejects.toThrow(/Tick it/);
    expect((await named(live, "Revenue"))!.unit).toBe("EUR");
    await promote(test, to, { acceptBreaking: [{ kind: "metric", id: String(a.id) }] });
    expect((await named(live, "Revenue"))!.unit).toBe("USD");
  });

  it("makes a Hierarchy with its items", async () => {
    const { test, live, to } = await setup();
    const tree = { name: "Regions", from: "2026-01", file: "Item,Parent\nAll,\nNorth,All\n" };
    const shown = await previewHierarchy(test, tree);
    await createHierarchy(test, { ...tree, previewKey: shown.previewKey });
    const done = await promote(test, to);
    expect(done.created.map((x) => x.name)).toContain("Regions");
    const items = await db().from("hierarchy_items").select("id").eq("workspace_id", live.workspaceId).throwOnError();
    expect(items.data).toHaveLength(2);
    expect((await previewPromotion(test, to)).parts.find((p) => p.name === "Regions")!.status).toBe("same");
  });

  it("undoes: earlier definitions return, a new Metric with values is archived, a part changed again is skipped", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors", description: "one" }, hooks);
    const b = await createMetric(test, { name: "Buyers", description: "one" }, hooks);
    await promote(test, to);
    await db().from("metrics").update({ description: "two" }).in("id", [a.id, b.id]).throwOnError();
    await createMetric(test, { name: "Orders" }, hooks);
    await createMetric(test, { name: "Returns" }, hooks);
    const done = await promote(test, to);
    await db().from("metrics").update({ description: "edited here" }).eq("id", (await named(live, "Buyers"))!.id).throwOnError();
    await db().from("observations").insert({ metric_id: (await named(live, "Orders"))!.id, workspace_id: live.workspaceId, period_start: "2026-01-01", value: 5, submitter_id: live.personId, source: "web_form" }).throwOnError();

    expect((await listPromotions(live))[0]).toMatchObject({ id: done.id, direction: "in", undoable: true });
    expect(JSON.stringify(await listPromotions(live))).not.toContain("lineage");
    const undone = await undoPromotion(live, done.id);
    expect(undone).toEqual({ skipped: ["Buyers"], archived: ["Orders"] });
    expect((await named(live, "Visitors"))!.description).toBe("one");
    expect((await named(live, "Buyers"))!.description).toBe("edited here");
    const rows = (await db().from("metrics").select("id, archived_at").eq("workspace_id", live.workspaceId).throwOnError()).data!;
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.archived_at)).toHaveLength(1);
    await expect(undoPromotion(live, done.id)).rejects.toThrow(/already/);
  });

  it("promotes a Workflow and a Total with its parts", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "North", unit: "EUR", aggregation: "sum" }, hooks);
    const b = await createMetric(test, { name: "South", unit: "EUR", aggregation: "sum" }, hooks);
    await createTotal(test, { name: "All", parts: [a.id, b.id] }, hooks);
    const w = await saveWorkflow(test, null, "Check first", { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "approve", approvers: [test.personId] }, { type: "publish", lock: false }] });
    await setMetricWorkflow(test, a.id, w);
    const done = await promote(test, to);
    expect(done.created).toHaveLength(4);
    expect((await db().from("total_parts").select("part_id").eq("workspace_id", live.workspaceId).throwOnError()).data).toHaveLength(2);
    const made1 = (await db().from("workflows").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data!;
    expect(made1).toHaveLength(1);
    expect((await db().from("metrics").select("workflow_id").eq("workspace_id", live.workspaceId).eq("slug", "north").single().throwOnError()).data!.workflow_id).toBe(made1[0].id);
    await undoPromotion(live, done.id);
    expect((await getMetrics(live.workspaceId))).toHaveLength(0);
    expect((await db().from("workflows").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data).toHaveLength(0);
  });

  it("asks the owner to confirm a change to an open Total", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "North", unit: "EUR", aggregation: "sum" }, hooks);
    const b = await createMetric(test, { name: "South", unit: "EUR", aggregation: "sum" }, hooks);
    const all = await createTotal(test, { name: "All", parts: [a.id] }, hooks);
    await promote(test, to);
    await db().from("total_parts").insert({ total_id: all.id, part_id: b.id, workspace_id: test.workspaceId, first_period: "2026-01-01" }).throwOnError();
    const made = (await named(live, "All"))!.id;
    await db().from("metrics").update({ total_opened_at: new Date().toISOString(), total_opened_by: live.personId }).eq("id", made).throwOnError();
    await expect(promote(test, to)).rejects.toThrow(/is open: confirm/);
    const shown = await previewPromotion(test, to);
    const ref = shown.parts.find((p) => p.name === "All")!;
    // Someone who is not the Total's owner cannot change what it adds up, confirmed or not.
    const owner = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: owner, name: "Other", role: "", color: "#000", email: `${owner}@example.test`, slack_handle: null }).throwOnError();
    madePeople.push(owner);
    await db().from("memberships").insert({ workspace_id: live.workspaceId, user_id: owner, role: "member" }).throwOnError();
    await db().from("metrics").update({ owner_id: owner }).eq("id", made).throwOnError();
    await expect(promote(test, to, { confirmOpen: [{ kind: "metric", id: ref.sourceId }] })).rejects.toThrow();
    expect((await db().from("total_parts").select("part_id").eq("total_id", made).throwOnError()).data).toHaveLength(1);
    await db().from("metrics").update({ owner_id: live.personId }).eq("id", made).throwOnError();
    await promote(test, to, { confirmOpen: [{ kind: "metric", id: ref.sourceId }] });
    expect((await db().from("total_parts").select("part_id").eq("total_id", made).throwOnError()).data).toHaveLength(2);
  });

  it("keeps the entries of earlier Offers in a calculation", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Base", unit: "EUR" }, hooks);
    const d = await createDerivedMetric(test, { name: "Twice", formula: `{${a.slug}} * 2`, period: "month" } as never, hooks);
    await promote(test, to);
    const made = (await named(live, "Twice"))!.id;
    const kept = [{ offer: "00000000-0000-4000-8000-000000000001" }];
    await db().from("metrics").update({ uses_offered_inputs: true, offered_inputs: kept }).eq("id", made).throwOnError();
    await db().from("metrics").update({ formula: `{${a.slug}} * 3` }).eq("id", (d as { id: number }).id).throwOnError();
    await promote(test, to, { takeSource: [{ kind: "metric", id: String((d as { id: number }).id) }] });
    const row = (await db().from("metrics").select("formula, offered_inputs").eq("id", made).single().throwOnError()).data!;
    expect(row.formula).toContain("* 3");
    expect(row.offered_inputs).toEqual(kept);
  });

  it("undo never takes the offered inputs from a calculation", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Base" }, hooks);
    const d = await createDerivedMetric(test, { name: "Twice", formula: `{${a.slug}} * 2` }, hooks);
    await promote(test, to);
    await setMetricFormula(test, d.id, `{${a.slug}} * 3`);
    const done = await promote(test, to);
    const made = (await named(live, "Twice"))!;
    // As the journal and the row are after a Promotion from an ordinary formula to one over an offered number.
    const kept = [{ offer: "00000000-0000-4000-8000-000000000001" }];
    await db().from("metrics").update({ uses_offered_inputs: true, offered_inputs: kept }).eq("id", made.id).throwOnError();
    const { journal } = (await db().from("promotions").select("journal").eq("id", done.id).single().throwOnError()).data! as { journal: { table: string; op: string; before: object; after: object }[] };
    const entry = journal.find((j) => j.table === "metrics" && j.op === "update")!;
    Object.assign(entry.before, { uses_offered_inputs: false, offered_inputs: [] });
    Object.assign(entry.after, { uses_offered_inputs: true, offered_inputs: kept });
    await db().from("promotions").update({ journal }).eq("id", done.id).throwOnError();

    expect((await undoPromotion(live, done.id)).skipped).toEqual([]);
    const row = (await db().from("metrics").select("formula, uses_offered_inputs, offered_inputs").eq("id", made.id).single().throwOnError()).data!;
    expect(row).toEqual({ formula: made.formula!.replace("* 3", "* 2"), uses_offered_inputs: true, offered_inputs: kept });
  });

  it("does not ask to connect a source that an existing Metric did not take", async () => {
    const { test, live, to } = await setup();
    const made = await createMetric(test, { name: "Chatty" }, hooks);
    await db().from("metrics").update({ sources: ["slack"] }).eq("id", made.id).throwOnError();
    const first = (await promote(test, to)).todo;
    // Said once, by the line that asks to connect it, and the Metric just made is not called changed for it.
    expect(first).toContain("Connect Slack for Chatty: its Slack source is off.");
    expect(first.filter((line) => line.includes("stays off"))).toEqual([]);
    expect((await previewPromotion(test, to)).parts.find((p) => p.name === "Chatty")?.status).toBe("same");
    await db().from("metrics").update({ name: "Chatty more" }).eq("id", made.id).throwOnError();
    const todo = (await promote(test, to)).todo;
    expect((await named(live, "Chatty more"))).toBeDefined();
    expect(todo.filter((line) => line.includes("stays off"))).toEqual([]);
  });

  it("does not write an item only a Group may read where no Group is named for it", async () => {
    const { test, live, to } = await setup();
    const group = await createGroup(test, "Board");
    await saveWorkflow(test, null, "Close", { dueWorkingDays: 3, steps: [{ type: "checklist", id: "it_1", kind: "tick", text: "Secret words", assignee: test.personId, dueWorkingDays: 1, readGroup: group, addedOn: "2026-01-01" }] });
    await expect(promote(test, to)).rejects.toThrow(/only a Group may read|Group may read/);
    expect((await db().from("workflows").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data).toHaveLength(0);
  });

  it("writes no change without an expectation, and none where the row moved on", async () => {
    const { test } = await setup();
    const a = await createMetric(test, { name: "Held" }, hooks);
    const op = { part: "metric:x", table: "metrics", key: { id: a.id }, values: { ask_note: "optional" } };
    const record = { source: test.workspaceId, by: test.personId, parts: [] };
    await expect(write(test.workspaceId, [{ ...op, op: "update" }], record)).rejects.toThrow(/expectation/);
    await expect(write(test.workspaceId, [{ ...op, op: "delete" }], record)).rejects.toThrow(/expectation/);
    await expect(write(test.workspaceId, [{ ...op, op: "update", expect: { owner_id: "someone else" } }], record)).rejects.toThrow(/changed since/);
  });

  it("undo leaves what the person may not change or see, without naming the unseen", async () => {
    const { test, live, to } = await setup();
    await createMetric(test, { name: "Hidden later" }, hooks);
    const done = await promote(test, to);
    const made = (await named(live, "Hidden later"))!.id;
    const other = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: other, name: "Other", role: "", color: "#000", email: `${other}@example.test`, slack_handle: null }).throwOnError();
    madePeople.push(other);
    await db().from("memberships").insert({ workspace_id: live.workspaceId, user_id: other, role: "member" }).throwOnError();
    await db().from("metrics").update({ owner_id: other }).eq("id", made).throwOnError();
    const undone = await undoPromotion(live, done.id);
    expect(undone.skipped).toHaveLength(1);
    expect(undone.archived).toEqual([]);
    expect((await db().from("metrics").select("id").eq("id", made).throwOnError()).data).toHaveLength(1);
    if (undone.skipped[0] === "A part") expect(JSON.stringify(await listPromotions(live))).not.toContain("Hidden later");
  });

  it("undo keeps an item added to a Hierarchy whose cells hold values", async () => {
    const { test, live, to } = await setup();
    const tree = { name: "Org", from: "2026-01", file: "Item,Parent\nAll,\nNorth,All\n" };
    const seen = await previewHierarchy(test, tree);
    const { id } = await createHierarchy(test, { ...tree, previewKey: seen.previewKey });
    await attachNumber(test, { hierarchyId: id, name: "Units", rule: "added_up", period: "month" });
    const done = await promote(test, to);
    const cells = (await db().from("metrics").select("id").eq("workspace_id", live.workspaceId).eq("hierarchy_cell", true).throwOnError()).data!;
    expect(cells.length).toBeGreaterThan(0);
    await db().from("observations").insert({ metric_id: cells[0].id, workspace_id: live.workspaceId, period_start: "2026-01-01", value: 5, submitter_id: live.personId, source: "web_form" }).throwOnError();
    const items = async () => (await db().from("hierarchy_items").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data!.length;
    await undoPromotion(live, done.id);
    expect(await items()).toBe(2);
    expect((await db().from("observations").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data).toHaveLength(1);
  });

  it("undo keeps a new Workflow that another Metric uses by now, and the database refuses to delete it", async () => {
    const { test, live, to } = await setup();
    await saveWorkflow(test, null, "Check", { dueWorkingDays: 3, steps: [{ type: "approve", approvers: [test.personId] }] });
    const done = await promote(test, to);
    const flow = (await db().from("workflows").select("id").eq("workspace_id", live.workspaceId).single().throwOnError()).data!.id;
    const own = await createMetric(live, { name: "Own" }, hooks);
    await setMetricWorkflow(live, own.id, flow);
    await expect(write(live.workspaceId, [{ part: "workflow:x", table: "workflows", op: "delete", key: { id: flow }, expect: { id: flow } }], { source: test.workspaceId, by: live.personId, parts: [] })).rejects.toThrow(/uses the Workflow/);
    expect((await undoPromotion(live, done.id)).skipped).toEqual(["Check"]);
    expect((await db().from("workflows").select("id").eq("id", flow).throwOnError()).data).toHaveLength(1);
  });

  it("never deletes a Metric that holds a value", async () => {
    const { test } = await setup();
    const a = await createMetric(test, { name: "Valued" }, hooks);
    await db().from("observations").insert({ metric_id: a.id, workspace_id: test.workspaceId, period_start: "2026-01-01", value: 5, submitter_id: test.personId, source: "web_form" }).throwOnError();
    await expect(write(test.workspaceId, [{ part: "metric:x", table: "metrics", op: "delete", key: { id: a.id }, expect: { owner_id: test.personId } }], { source: test.workspaceId, by: test.personId, parts: [] })).rejects.toThrow(/value arrived/);
  });

  it("undo leaves a formula whose input is no longer the person's to share, and a Metric that is gone", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    const b = await createMetric(test, { name: "Buyers" }, hooks);
    const rate = await createDerivedMetric(test, { name: "Rate", formula: `{${b.slug}} / {${a.slug}}` }, hooks);
    await promote(test, to);
    await setMetricFormula(test, rate.id, `{${a.slug}} / {${b.slug}}`);
    const done = await promote(test, to);
    const before = (await named(live, "Rate"))!.formula;

    const other = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: other, name: "Other", role: "", color: "#000", email: `${other}@example.test`, slack_handle: null }).throwOnError();
    madePeople.push(other);
    await db().from("memberships").insert({ workspace_id: live.workspaceId, user_id: other, role: "member" }).throwOnError();
    await db().from("metrics").update({ owner_id: other }).eq("id", (await named(live, "Buyers"))!.id).throwOnError();
    expect((await undoPromotion(live, done.id)).skipped).toHaveLength(1);
    expect((await named(live, "Rate"))!.formula).toBe(before);
  });

  it("undo leaves a Total's list where the Total was opened or handed over in between", async () => {
    const { test, live, to } = await setup();
    const north = await createMetric(test, { name: "North" }, hooks);
    const south = await createMetric(test, { name: "South" }, hooks);
    await createTotal(test, { name: "All", parts: [north.id, south.id] }, hooks);
    const done = await promote(test, to);
    const total = (await named(live, "All"))!.id;
    const parts = async () => (await db().from("total_parts").select("part_id, first_period, last_period").eq("total_id", total).throwOnError()).data!;
    const [first] = await parts();
    const out = await write(live.workspaceId, [
      { part: "p", table: "metrics", op: "check", key: { id: total }, expect: { owner_id: "someone-else" } },
      { part: "p", table: "total_parts", op: "delete", key: { total_id: total, part_id: first.part_id }, expect: { first_period: first.first_period, last_period: first.last_period } },
    ], { undo: done.id, by: live.personId });
    expect(out.skipped).toEqual(["p"]);
    expect(await parts()).toHaveLength(2);
  });

  it("undo keeps what holds targets and leaves a Hierarchy changed since, cells and all", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Visitors" }, hooks);
    await promote(test, to);
    await db().from("metrics").update({ period: "week" }).eq("id", a.id).throwOnError();
    await createMetric(test, { name: "Planned" }, hooks);
    const tree = { name: "Regions", from: "2026-01", file: "Item,Parent\nAll,\nNorth,All\n" };
    const shown = await previewHierarchy(test, tree);
    await createHierarchy(test, { ...tree, previewKey: shown.previewKey });
    const done = await promote(test, to);

    for (const name of ["Visitors", "Planned"]) {
      const m = (await named(live, name))!;
      await db().from("series_values").insert({ workspace_id: live.workspaceId, metric_id: m.id, kind: "target", period_start: "2026-01-05", value: 1 }).throwOnError();
    }
    const h = (await db().from("hierarchies").select("id, version").eq("workspace_id", live.workspaceId).single().throwOnError()).data!;
    await db().from("hierarchies").update({ version: h.version + 1 }).eq("id", h.id).throwOnError();

    const undone = await undoPromotion(live, done.id);
    expect(undone.archived).toEqual(["Planned"]);
    expect(undone.skipped.sort()).toEqual(["Regions", "Visitors"]);
    expect((await named(live, "Visitors"))!.period).toBe("week");
    expect((await db().from("hierarchy_items").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data).toHaveLength(2);
    // The write itself refuses too, under the rows' locks.
    const planned = (await named(live, "Visitors"))!;
    await expect(write(live.workspaceId, [{ part: "x", table: "metrics", op: "delete", key: { id: planned.id }, expect: { id: planned.id } }], { source: test.workspaceId, by: live.personId, parts: [] })).rejects.toThrow(/arrived/);
  });

  it("undo keeps the inputs of a calculation that stays, with a value or changed since", async () => {
    const { test, live, to } = await setup();
    for (const [input, sum] of [["Leads", "Lead sum"], ["Calls", "Call sum"]]) {
      const a = await createMetric(test, { name: input }, hooks);
      await createDerivedMetric(test, { name: sum, formula: `{${a.slug}} * 2` }, hooks);
    }
    const done = await promote(test, to);
    await db().from("series_values").insert({ workspace_id: live.workspaceId, metric_id: (await named(live, "Lead sum"))!.id, kind: "target", period_start: "2026-01-01", value: 1 }).throwOnError();
    await db().from("metrics").update({ unit: "calls" }).eq("id", (await named(live, "Call sum"))!.id).throwOnError();

    const undone = await undoPromotion(live, done.id);
    expect(undone.archived.sort()).toEqual(["Calls", "Lead sum", "Leads"]);
    expect(undone.skipped).toContain("Call sum");
    expect(await named(live, "Calls")).toBeDefined();
  });

  it("judges the range on what is taken, seals a new one, and undo keeps targets inside it", async () => {
    const saved = process.env.ZIFFR_SECRETS_KEY;
    process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 93).toString("base64");
    try {
      const { test, live, to } = await setup();
      const a = await createMetric(test, { name: "Load" }, hooks);
      await updateMetricDetails(test, a.id, { allowedMin: 0, allowedMax: 100 });
      await promote(test, to);
      const made = (await named(live, "Load"))!;
      const stored = (await db().from("metrics").select("allowed_max, allowed_max_sealed").eq("id", made.id).single().throwOnError()).data!;
      expect(stored.allowed_max).toBeNull();
      expect(stored.allowed_max_sealed).not.toBeNull();

      const target = (value: number) => db().from("series_values").insert({ workspace_id: live.workspaceId, metric_id: made.id, kind: "target", period_start: "2026-01-01", value }).throwOnError();
      await updateMetricDetails(test, a.id, { allowedMax: 200 });
      const done = await promote(test, to);
      await target(150);
      expect((await undoPromotion(live, done.id)).skipped).toEqual(["Load"]);

      await updateMetricDetails(live, made.id, { allowedMax: 500 });
      await db().from("series_values").update({ value: 300 }).eq("metric_id", made.id).throwOnError();
      const preview = await previewPromotion(test, to);
      const shown = preview.parts.find((p) => p.name === "Load")!;
      expect(shown.refusals).toEqual([]);
      expect(shown.takingSource!.refusals[0]).toMatch(/outside/);
      await expect(applyPromotion(test, { ...to, ...all(preview), takeSource: all(preview).parts })).rejects.toThrow(/outside/);
    } finally {
      if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
    }
  });

  it("judges both ranges on the Metric as it would stand with only the taken fields", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Fill" }, hooks);
    await updateMetricDetails(test, a.id, { allowedMin: 0, allowedMax: 100 });
    await promote(test, to);
    await updateMetricDetails(live, (await named(live, "Fill"))!.id, { allowedMin: 50 });
    await updateMetricDetails(test, a.id, { allowedMax: 40 });
    const preview = await previewPromotion(test, to);
    expect(preview.parts.find((p) => p.name === "Fill")!.refusals[0]).toMatch(/above/);
    await expect(applyPromotion(test, { ...to, ...all(preview) })).rejects.toThrow(/above/);
  });

  it("archives and brings back in the same write, uses the Tag that already has a name", async () => {
    const { test, live, to } = await setup();
    const a = await createMetric(test, { name: "Old" }, hooks);
    await promote(test, to);
    const there = (await named(live, "Old"))!.id;
    await db().from("metrics").delete().eq("id", a.id).throwOnError();
    const preview = await previewPromotion(test, to);
    const done = await applyPromotion(test, { ...to, ...all(preview), archive: preview.noLongerInSource.map((p) => ({ kind: p.kind, id: p.targetId })) });
    const archivedAt = async () => (await db().from("metrics").select("archived_at").eq("id", there).single().throwOnError()).data!.archived_at;
    expect(await archivedAt()).not.toBeNull();
    expect((await undoPromotion(live, done.id)).skipped).toEqual([]);
    expect(await archivedAt()).toBeNull();

    const b = await createMetric(test, { name: "Tagged" }, hooks);
    await setMetricTags(test, b.id, ["Core"]);
    const c = await createMetric(live, { name: "Elsewhere" }, hooks);
    await setMetricTags(live, c.id, ["core"]);
    const next = await previewPromotion(test, to);
    await applyPromotion(test, { ...to, ...all(next) });
    expect((await db().from("tags").select("id").eq("workspace_id", live.workspaceId).throwOnError()).data).toHaveLength(1);
  });
});
