// An Away Approver's Approvals (spec 0094; GLOSSARY: Away, Stand-in, Approval) against the real database: which Stand-ins
// may be saved, who a new and an open Approval goes to, and that nothing moves or is told twice.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as analytics from "./analytics";
import { db } from "./db";
import { createFeed } from "./feeds";
import { removeMember } from "./handover";
import { createMetric } from "./metrics";
import { periodTimeline } from "./period-timeline";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { workspace } from "./test/db-fixtures";
import type { WorkflowStep } from "./types";
import { approve, getState, onValue, runWorkflows } from "./workflow-engine";
import { createWorkflowFromTemplate } from "./workflow-templates";
import { saveWorkflow, setMetricWorkflow, standInChoices } from "./workflows";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.restoreAllMocks(); });
const month = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const today = () => new Date().toISOString().slice(0, 10);
type Approve = Extract<WorkflowStep, { type: "approve" }>;

/** Sara owns the Workspace and the Metric, Wim the Workflow, whose Approvers are Ada then Bo. Noa is Ada's Stand-in and
 * sees the Metric. Ann submits. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ada = await w.person("member"); const bo = await w.person("member"); const ann = await w.person("member");
  const noa = await w.person("member"); const wim = await w.person("member"); const gus = await w.person("guest");
  const config = (standIns?: Record<string, string>) => ({ dueWorkingDays: 2, steps: [{ type: "approve" as const, approvers: [ada, bo], values: "every" as const, ...(standIns ? { standIns } : {}) }, { type: "publish" as const, lock: false }] });
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", config({ [ada]: noa }));
  await db().from("workflows").update({ owner_id: wim }).eq("id", workflowId);
  const m = await w.metric(sara, { name: "Revenue" });
  await w.token(m.id, ann);
  // Shared before it is attached: a Stand-in who does not see the Metric then is left out.
  for (const p of [ada, noa, wim]) await w.share(m.id, p);
  await setMetricWorkflow(w.actor(sara), m.id, workflowId);
  const away = async (...people: string[]) => { for (const p of people) expect((await db().from("away").upsert({ user_id: p, starts: today(), ends: today(), set_by: p })).error).toBeNull(); };
  const back = async (p: string) => { await db().from("away").delete().eq("user_id", p); };
  const submit = async () => { await w.value(m.id, month(), 987654, ann); return onValue(m.id, month(), ann); };
  const run = () => runWorkflows(w.id, today(), sara, { queue: true });
  const task = async () => {
    const state = await getState(m.id, month());
    const { data } = await db().from("actions").select("id, assignee_id, purpose, status, moved_from, moved_by").eq("id", state!.approval_action_id!).single();
    return data!;
  };
  const standIns = async (id = workflowId) => ((await db().from("workflows").select("config").eq("id", id).single()).data!.config.steps as WorkflowStep[]).find((s): s is Approve => s.type === "approve")!.standIns;
  const toldTo = async (p: string) => ((await db().from("deliveries").select("id").eq("workspace_id", w.id).eq("recipient_id", p)).data ?? []).length;
  return { w, sara, ada, bo, ann, noa, wim, gus, m, workflowId, config, away, back, submit, run, task, standIns, toldTo };
}

describe("an Approver's Stand-in", () => {
  it("is saved only for a member who may be one", async () => {
    const s = await setup();
    const owner = s.w.actor(s.wim, "member");
    expect(await s.standIns()).toEqual({ [s.ada]: s.noa });
    const other = await workspace(); cleanups.push(other.cleanup);
    const eve = await other.person("member");
    const { id: feed } = await createFeed(s.w.actor(s.sara), "CRM");
    for (const bad of [s.gus, eve, feed, s.ada, s.bo, "nobody-at-all"]) {
      await saveWorkflow(owner, s.workflowId, "Close", s.config({ [s.ada]: bad }));
      expect(await s.standIns()).toBeUndefined();
    }
    // Nobody who may not change the Workflow names one.
    await expect(saveWorkflow(s.w.actor(s.ann, "member"), s.workflowId, "Close", s.config({ [s.ada]: s.ann }))).rejects.toThrow();
    // A program saves without naming Stand-ins: those stored stay.
    await saveWorkflow(owner, s.workflowId, "Close", s.config({ [s.ada]: s.noa }));
    await saveWorkflow(owner, s.workflowId, "Close", s.config(), { keepWebhooks: true, keepPeople: true });
    expect(await s.standIns()).toEqual({ [s.ada]: s.noa });
    // The editor sends none: it is gone.
    await saveWorkflow(owner, s.workflowId, "Close", s.config({ [s.ada]: "" }));
    expect(await s.standIns()).toBeUndefined();
  });

  it("can be picked for a Workflow made from a template", async () => {
    const s = await setup();
    const body = { dueWorkingDays: 2, steps: [{ type: "approve", approvers: 1, values: "every" }, { type: "publish", lock: false }] };
    const { data: t, error } = await db().from("team_templates").insert({ workspace_id: s.w.id, owner_id: s.sara, kind: "workflow", name: "Monthly", description: "", view: {}, body }).select("id").single();
    expect(error).toBeNull();
    const id = await createWorkflowFromTemplate(s.w.actor(s.sara), { template: t!.id, name: "From it", approvers: [s.ada], standIns: [s.noa] });
    expect(await s.standIns(id)).toEqual({ [s.ada]: s.noa });
  });

  it("is left out when a Metric they do not see is attached to the Workflow", async () => {
    const s = await setup();
    const bare = await saveWorkflow(s.w.actor(s.sara), null, "No Metric yet", s.config({ [s.ada]: s.noa, [s.bo]: s.wim }));
    expect(await s.standIns(bare)).toEqual({ [s.ada]: s.noa, [s.bo]: s.wim });
    const costs = await s.w.metric(s.sara, { name: "Costs" });
    await s.w.share(costs.id, s.wim);
    await setMetricWorkflow(s.w.actor(s.sara), costs.id, bare);
    expect(await s.standIns(bare)).toEqual({ [s.bo]: s.wim });
    const { data } = await db().from("versions").select("message").eq("object_type", "workflow").eq("object_id", bare).order("version", { ascending: false }).limit(1).single();
    expect(data!.message).toContain("Left out Stand-ins");
    // A Metric created straight onto the Workflow is attached too.
    await createMetric(s.w.actor(s.sara), { name: "Margin", workflowId: s.workflowId });
    expect(await s.standIns()).toBeUndefined();
  });

  it("is offered and kept only while they see every Metric the Workflow is on", async () => {
    const s = await setup();
    const owner = s.w.actor(s.wim, "member");
    const offered = await standInChoices(owner, s.workflowId);
    expect(offered).toContain(s.noa);
    expect(offered).not.toContain(s.gus);
    // Only the Workflow's owner is told who that is.
    expect(await standInChoices(s.w.actor(s.sara), s.workflowId)).toEqual([]);
    // A second Metric on the Workflow that Noa does not see: neither offered nor kept.
    const other = await s.w.metric(s.sara, { name: "Margin" });
    await setMetricWorkflow(s.w.actor(s.sara), other.id, s.workflowId);
    expect(await standInChoices(owner, s.workflowId)).not.toContain(s.noa);
    await saveWorkflow(owner, s.workflowId, "Close", s.config({ [s.ada]: s.noa }));
    expect(await s.standIns()).toBeUndefined();
    // With no Metric yet, anyone who may be one is.
    const empty = await saveWorkflow(owner, null, "Empty", s.config({ [s.ada]: s.noa }));
    expect(await standInChoices(owner, empty)).toBeNull();
    expect(await s.standIns(empty)).toEqual({ [s.ada]: s.noa });
  });

  it("goes when either person leaves", async () => {
    const s = await setup();
    await removeMember(s.w.actor(s.sara), s.noa, s.sara);
    expect(await s.standIns()).toEqual({});
  });
});

describe("an Away Approver", () => {
  it("never gets a new Approval: their Stand-in does, and is not told twice", async () => {
    const s = await setup();
    await s.away(s.ada);
    await s.submit();
    const now = await s.task();
    expect(now).toMatchObject({ assignee_id: s.noa, moved_from: s.ada, moved_by: null, purpose: "approval", status: "open" });
    // The first run sends the day's list of waiting Approvals; after it nothing more.
    await s.run();
    const told = [await s.toldTo(s.noa), await s.toldTo(s.ada)];
    await s.run();
    await s.back(s.ada);
    await s.run();
    expect((await s.task()).id).toBe(now.id);
    expect([await s.toldTo(s.noa), await s.toldTo(s.ada)]).toEqual(told);
    await approve(s.w.id, now.id, s.noa);
    expect((await s.task()).assignee_id).toBe(s.bo);
  });

  it("has a Stand-in who does not see the Metric passed over, and shown nothing", async () => {
    const s = await setup();
    await s.w.unshare(s.m.id, s.noa);
    await s.away(s.ada);
    await s.submit();
    expect((await s.task()).assignee_id).toBe(s.sara);
    expect(await s.toldTo(s.noa)).toBe(0);
    expect((await db().from("actions").select("id").eq("workspace_id", s.w.id).eq("assignee_id", s.noa)).data).toEqual([]);
  });

  it("loses an open one on the next run, closed by the Workflow and not by a person", async () => {
    const s = await setup();
    await s.submit();
    const first = await s.task();
    expect(first.assignee_id).toBe(s.ada);
    await s.away(s.ada);
    const track = vi.spyOn(analytics, "track");
    const log = await s.run();
    expect(log.join()).toContain("approval moved");
    expect(track.mock.calls.map((c) => c[1])).not.toContain("action_resolved");
    expect((await s.task()).assignee_id).toBe(s.noa);
  });

  it("is passed over for the Metric's owner, then the Workflow's owner, skipping who is Away too", async () => {
    const s = await setup();
    await s.away(s.ada, s.noa);
    await s.submit();
    expect((await s.task()).assignee_id).toBe(s.sara);
    await s.away(s.sara);
    await s.run();
    expect((await s.task()).assignee_id).toBe(s.wim);
  });

  it("never has Stand-ins chain: one who is Away passes it to the owners only", async () => {
    const s = await setup();
    const mia = await s.w.person("member");
    await s.w.share(s.m.id, mia);
    // Everything that could name a Stand-in of Noa's: the step itself, and the one for filling in (spec 0046).
    await s.w.token(s.m.id, s.noa);
    await db().from("tokens").update({ stand_in_id: mia }).eq("metric_id", s.m.id).eq("submitter_id", s.noa);
    await s.away(s.ada);
    await s.submit();
    expect((await s.task()).assignee_id).toBe(s.noa);
    await db().from("workflows").update({ config: s.config({ [s.ada]: mia, [s.noa]: mia }) }).eq("id", s.workflowId);
    await s.away(s.noa, s.sara, s.wim);
    await s.run();
    expect((await s.task()).assignee_id).toBe(s.noa);
    await s.back(s.wim);
    await s.run();
    expect((await s.task()).assignee_id).toBe(s.wim);
  });

  it("keeps it when nobody may take it, and the timeline says why", async () => {
    const s = await setup();
    await s.away(s.ada, s.noa, s.sara, s.wim);
    await s.submit();
    const now = await s.task();
    expect(now).toMatchObject({ assignee_id: s.ada, moved_from: null, purpose: "approval", status: "open" });
    expect((await getState(s.m.id, month()))!.state).toBe("approval");
    const told = await s.toldTo(s.ada);
    expect(told).toBeGreaterThan(0);
    await s.run();
    expect((await s.task()).id).toBe(now.id);
    expect(await s.toldTo(s.ada)).toBe(told);
    const lines = (await periodTimeline(s.w.actor(s.sara), s.workflowId, month())).events.map((e) => e.text);
    expect(lines.join("\n")).toMatch(/is Away and nobody else may take the approval of Revenue/);
    expect(lines.find((l) => l.includes("Away"))).not.toContain("987");
  });

  it("counts only when set by themselves or by an Owner or Admin of this Workspace", async () => {
    const s = await setup();
    const other = await workspace(); cleanups.push(other.cleanup);
    const elsewhere = await other.person("owner");
    const here = await s.w.person("admin");
    const setBy = async (by: string, ...people: string[]) => { for (const p of people) expect((await db().from("away").upsert({ user_id: p, starts: today(), ends: today(), set_by: by })).error).toBeNull(); };
    // Neither a new Approval nor an open one moves, and the timeline says nothing of Away.
    await setBy(elsewhere, s.ada);
    await s.submit();
    const first = await s.task();
    expect(first).toMatchObject({ assignee_id: s.ada, moved_from: null });
    await s.run();
    expect((await s.task()).id).toBe(first.id);
    const lines = (await periodTimeline(s.w.actor(s.sara), s.workflowId, month())).events.map((e) => e.text);
    expect(lines.join("\n")).not.toContain("Away");
    // Set by this Workspace's Admin it moves, and the same rule holds for who may take it: the Stand-in is not skipped.
    await setBy(here, s.ada);
    await setBy(elsewhere, s.noa);
    await s.run();
    expect(await s.task()).toMatchObject({ assignee_id: s.noa, moved_from: s.ada });
  });

  it("is passed over at a later step too", async () => {
    const s = await setup();
    await s.submit();
    await s.away(s.bo);
    await approve(s.w.id, (await s.task()).id, s.ada);
    expect(await s.task()).toMatchObject({ assignee_id: s.sara, moved_from: s.bo });
  });
});
