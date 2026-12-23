// Moving an Approval to someone else (spec 0094; GLOSSARY: Approval) against the real database: who may move it, who may
// take it, asked again when it is decided, and that the old task decides nothing on any path.
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { actOnActionLink, makeActionLink, openActionLink } from "./action-links";
import { Forbidden, type KeyActor } from "./actor";
import { decideApprovalWithKey } from "./api-actions";
import { sendApprovalDigests, takeApprovalsReply } from "./approval-digest";
import { approvalTakers, handOverApproval, handOverOffer } from "./approval-hand-over";
import { db } from "./db";
import { createFeed } from "./feeds";
import { periodTimeline } from "./period-timeline";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { auditRowsOf, opened, workspace } from "./test/db-fixtures";
import { postReply } from "./threads";
import { approve, getState, moveApproval, onValue, sendBack } from "./workflow-engine";
import { approveValue, saveWorkflow, setMetricWorkflow } from "./workflows";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.restoreAllMocks(); });
const month = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const VALUE = 987654;

/** Sara owns the Workspace and the Metric, Wim the Workflow, whose Approvers are Ada then Bo. Ann's value waits for
 * Ada. Mia sees the Metric and has no part in it; Noa does not see it. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ada = await w.person("member"); const bo = await w.person("member"); const ann = await w.person("member");
  const mia = await w.person("member"); const noa = await w.person("member"); const adam = await w.person("admin"); const wim = await w.person("member"); const gus = await w.person("guest");
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada, bo], values: "every" }, { type: "publish", lock: false }] });
  await db().from("workflows").update({ owner_id: wim }).eq("id", workflowId);
  const m = await w.metric(sara, { name: "Revenue", sources: ["web_form", "api"] });
  await setMetricWorkflow(w.actor(sara), m.id, workflowId);
  await w.token(m.id, ann);
  for (const p of [ada, mia, adam, wim, gus]) await w.share(m.id, p);
  await w.value(m.id, month(), VALUE, ann);
  await onValue(m.id, month(), ann);
  const task = (await getState(m.id, month()))!.approval_action_id!;
  return { w, sara, ada, bo, ann, mia, noa, adam, wim, gus, m, workflowId, task };
}

const row = async (id: number) => (await db().from("actions").select("status, assignee_id, earlier_approvers, moved_from, moved_by, moved_from_action").eq("id", id).single()).data!;
const waits = async (metricId: number) => { const s = await getState(metricId, month()); return { state: s?.state, task: s?.approval_action_id }; };
const open = async (metricId: number) => ((await db().from("actions").select("id").eq("metric_id", metricId).eq("purpose", "approval").eq("status", "open")).data ?? []).map((a) => a.id);

describe("moving an Approval", () => {
  it("gives the new Approver an ordinary task and closes the old one", async () => {
    const s = await setup();
    const next = await handOverApproval(s.w.actor(s.ada, "member"), s.task, s.mia);
    expect(await row(s.task)).toMatchObject({ status: "closed", assignee_id: s.ada });
    expect(await row(next)).toMatchObject({ status: "open", assignee_id: s.mia, moved_from: s.ada, moved_by: s.ada, moved_from_action: s.task });
    expect(await waits(s.m.id)).toEqual({ state: "approval", task: next });
    await approve(s.w.id, next, s.mia);
    const second = (await waits(s.m.id)).task!;
    expect(await row(second)).toMatchObject({ assignee_id: s.bo, earlier_approvers: [s.mia, s.ada], moved_from: null });
  });

  it("counts a named Approver's yes once after a reorder, so the other is still asked", async () => {
    const s = await setup();
    await db().from("workflows").update({ config: { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [s.bo, s.ada], values: "every" }, { type: "publish", lock: false }] } }).eq("id", s.workflowId);
    const next = await handOverApproval(s.w.actor(s.sara), s.task, s.bo);
    await approve(s.w.id, next, s.bo);
    const second = (await waits(s.m.id)).task!;
    expect(await waits(s.m.id)).toEqual({ state: "approval", task: second });
    expect(await row(second)).toMatchObject({ status: "open", assignee_id: s.ada, earlier_approvers: [s.bo] });
  });

  it("lets the old task decide nothing: in the app, by reply, with a key, by link and from the daily list", async () => {
    const s = await setup();
    await sendApprovalDigests(s.w.id, { queue: true });
    const { data: lists } = await db().from("deliveries").select("id").eq("workspace_id", s.w.id).eq("recipient_id", s.ada).eq("kind", "approvals");
    const link = (await makeActionLink(s.w.id, s.task, s.sara))!;
    const address = `203.0.113.9-${Date.now()}`;
    const page = await openActionLink(link.code, address);
    expect(page).toHaveProperty("token");
    const { secret } = await createAccessKey(s.w.actor(s.ada, "member"), { name: "Program", scopes: ["actions:read", "actions:write", "values:approve", "metrics:read"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const key = (await actorForSecret(secret)) as KeyActor;

    const next = await handOverApproval(s.w.actor(s.sara), s.task, s.mia);

    await expect(approve(s.w.id, s.task, s.ada)).rejects.toThrow(/not yours, or it is done/);
    await expect(sendBack(s.w.id, s.task, s.ada, "Check it")).rejects.toThrow(/not yours, or it is done/);
    await expect(approveValue(s.w.actor(s.ada, "member"), s.task)).rejects.toThrow();
    await expect(decideApprovalWithKey(key, s.task, { decision: "approve" }, { type: "api" })).rejects.toThrow();
    await postReply(s.w.id, s.task, s.ada, "approve", null, { type: "slack" });
    await postReply(s.w.id, s.task, s.ada, "send back: no", null, { type: "email" });
    const answers: string[] = [];
    await takeApprovalsReply({ id: lists![0].id as number, workspace_id: s.w.id, recipient_id: s.ada }, "1 approve", { source: "mail", answer: async (_subject: string, text: string) => { answers.push(text); } } as never);
    expect(await actOnActionLink(link.code, (page as { token: string }).token, { kind: "approve" }, address)).not.toMatchObject({ status: "done" });
    expect(await openActionLink(link.code, address)).not.toHaveProperty("token");

    expect(await waits(s.m.id)).toEqual({ state: "approval", task: next });
    expect(await open(s.m.id)).toEqual([next]);
  });

  it("puts the new task in the new Approver's daily list", async () => {
    const s = await setup();
    const next = await handOverApproval(s.w.actor(s.sara), s.task, s.mia);
    await sendApprovalDigests(s.w.id, { queue: true });
    const { data } = await db().from("delivery_approvals").select("action_id, deliveries!inner(recipient_id)").eq("action_id", next);
    expect(data).toHaveLength(1);
  });

  it("records from whom, to whom and why, and tells the previous Approver, never with the value", async () => {
    const s = await setup();
    await handOverApproval(s.w.actor(s.adam, "admin"), s.task, s.mia);
    const [event] = await auditRowsOf(s.w.id, "approval.moved");
    expect(event.details).toMatchObject({ from_id: s.ada, to_id: s.mia, reason: "handed_over", step: 1 });
    const { data } = await db().from("deliveries").select("*").eq("workspace_id", s.w.id).eq("recipient_id", s.ada).eq("kind", "notice");
    const told = JSON.stringify(await opened("deliveries", s.w.id, data));
    expect(told).toContain("handed your approval of Revenue");
    expect(told).not.toMatch(/987[.,’ ]?654/);
    expect(JSON.stringify(event)).not.toMatch(/987[.,’ ]?654/);
    const line = (await periodTimeline(s.w.actor(s.sara), s.workflowId, month())).events.find((e) => /handed the approval of Revenue/.test(JSON.stringify(e)));
    expect(line).toBeTruthy();
    expect(JSON.stringify(line)).not.toMatch(/987[.,’ ]?654/);
  });

  it("records an Away move as Ziffr's, with no person as the mover", async () => {
    const s = await setup();
    const next = await moveApproval(s.w.id, s.task, s.mia, { kind: "away" }, { type: "workflow" });
    expect(await row(next)).toMatchObject({ moved_from: s.ada, moved_by: null });
    expect((await auditRowsOf(s.w.id, "approval.moved"))[0].details).toMatchObject({ reason: "away" });
  });

  it("is only for the Approver, the Workflow's owner and the Workspace's Owners and Admins", async () => {
    const s = await setup();
    for (const [who, role] of [[s.mia, "member"], [s.ann, "member"], [s.bo, "member"], [s.gus, "guest"]] as const) {
      await expect(handOverApproval(s.w.actor(who, role), s.task, s.mia)).rejects.toThrow(Forbidden);
      await expect(approvalTakers(s.w.actor(who, role), s.task)).rejects.toThrow(Forbidden);
    }
    const other = await workspace(); cleanups.push(other.cleanup);
    const eve = await other.person("owner");
    await expect(handOverApproval(other.actor(eve), s.task, s.mia)).rejects.toThrow(Forbidden);
    expect(await waits(s.m.id)).toEqual({ state: "approval", task: s.task });
    await handOverApproval(s.w.actor(s.wim, "member"), s.task, s.mia);
  });

  it("goes to nobody who may not take it", async () => {
    const s = await setup();
    const sara = s.w.actor(s.sara);
    // The rule says why; the person handing over gets the same words for every one of them.
    const refused = async (to: string, why: RegExp, by = sara) => {
      await expect(moveApproval(s.w.id, s.task, to, { kind: "handed_over", by: by.personId, holder: s.ada })).rejects.toThrow(why);
      await expect(handOverApproval(by, s.task, to)).rejects.toThrow("The approval was not handed over. Reload the page and choose someone from the list.");
    };
    await refused(s.sara, /to themselves/);
    await refused(s.adam, /to themselves/, s.w.actor(s.adam, "admin"));
    await refused(s.ada, /theirs already/);
    await refused(s.ann, /their own value/);
    await refused(s.bo, /different person/);
    await refused(s.gus, /A Guest/);
    await refused(s.noa, /sees the Metric/);
    await refused("nobody-at-all", /member of this Workspace/);
    const { id: feed } = await createFeed(sara, "CRM");
    await refused(feed, /A Feed|member of this Workspace/);
    await db().from("observations").update({ entered_by: s.mia }).eq("metric_id", s.m.id);
    await refused(s.mia, /a value they entered/);
    await db().from("observations").update({ entered_by: null }).eq("metric_id", s.m.id);

    const { data: made, error } = await db().auth.admin.createUser({ email: `mia-${Date.now()}@example.test`, email_confirm: true });
    expect(error).toBeNull();
    await db().from("profiles").update({ auth_user_id: made.user!.id }).eq("id", s.mia);
    cleanups.unshift(async () => { await db().from("profiles").update({ auth_user_id: null }).eq("id", s.mia); await db().auth.admin.deleteUser(made.user!.id); });
    await db().auth.admin.updateUserById(made.user!.id, { ban_duration: "1h" });
    await refused(s.mia, /blocked/);

    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.wim);
    await refused(s.wim, /member of this Workspace/);
    expect(await waits(s.m.id)).toEqual({ state: "approval", task: s.task });
    expect(await open(s.m.id)).toEqual([s.task]);
  });

  it("offers a hand-over only to those who may make one", async () => {
    const s = await setup();
    for (const [who, role] of [[s.sara, "owner"], [s.adam, "admin"], [s.wim, "member"], [s.ada, "member"]] as const)
      expect(await handOverOffer(s.w.actor(who, role), s.m.id, month())).toBe(s.task);
    for (const [who, role] of [[s.mia, "member"], [s.ann, "member"], [s.bo, "member"], [s.gus, "guest"]] as const)
      expect(await handOverOffer(s.w.actor(who, role), s.m.id, month())).toBeNull();
    const other = await workspace(); cleanups.push(other.cleanup);
    expect(await handOverOffer(other.actor(await other.person("owner")), s.m.id, month())).toBeNull();
    await approve(s.w.id, s.task, s.ada);
    await approve(s.w.id, (await waits(s.m.id)).task!, s.bo);
    expect(await handOverOffer(s.w.actor(s.sara), s.m.id, month())).toBeNull();
  });

  it("lists exactly those who may take it", async () => {
    const s = await setup();
    const ids = (await approvalTakers(s.w.actor(s.adam, "admin"), s.task)).map((p) => p.id).sort();
    expect(ids).toEqual([s.mia, s.wim, s.sara].sort());
  });

  it("never gives a later step to someone who approved an earlier one", async () => {
    const s = await setup();
    await approve(s.w.id, s.task, s.ada);
    const second = (await waits(s.m.id)).task!;
    await expect(moveApproval(s.w.id, second, s.ada, { kind: "handed_over", by: s.sara, holder: s.bo })).rejects.toThrow(/different person/);
    // And not by any other way the task could reach them.
    await db().from("actions").update({ assignee_id: s.ada }).eq("id", second);
    await expect(approve(s.w.id, second, s.ada)).rejects.toThrow(/cannot be decided by you/);
  });

  it("gives the Stand-in named in the Approve step no more sight of the Metric than anyone else", async () => {
    const s = await setup();
    await db().from("workflows").update({ config: { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [s.ada, s.bo], values: "every", standIns: { [s.ada]: s.noa } }, { type: "publish", lock: false }] } }).eq("id", s.workflowId);
    await expect(moveApproval(s.w.id, s.task, s.noa, { kind: "away" }, { type: "workflow" })).rejects.toThrow(/sees the Metric/);
    expect((await approvalTakers(s.w.actor(s.sara), s.task)).map((p) => p.id)).not.toContain(s.noa);
    await s.w.share(s.m.id, s.noa);
    const next = await moveApproval(s.w.id, s.task, s.noa, { kind: "away" }, { type: "workflow" });
    // Asked again when it is decided.
    await s.w.unshare(s.m.id, s.noa);
    await expect(approve(s.w.id, next, s.noa)).rejects.toThrow(/sees the Metric/);
    await expect(sendBack(s.w.id, next, s.noa, "Check it")).rejects.toThrow(/sees the Metric/);
    await s.w.share(s.m.id, s.noa);
    await approve(s.w.id, next, s.noa);
    expect((await waits(s.m.id)).task).not.toBe(next);
  });

  it("is not handed on by someone it was moved to, unless their role lets them", async () => {
    const s = await setup();
    const withMia = await handOverApproval(s.w.actor(s.ada, "member"), s.task, s.mia);
    const mia = s.w.actor(s.mia, "member");
    expect(await handOverOffer(mia, s.m.id, month())).toBeNull();
    await expect(approvalTakers(mia, withMia)).rejects.toThrow(Forbidden);
    await expect(handOverApproval(mia, withMia, s.sara)).rejects.toThrow(Forbidden);
    expect(await waits(s.m.id)).toEqual({ state: "approval", task: withMia });

    // The Workflow's owner and an Admin keep the right while they hold it.
    const withWim = await handOverApproval(s.w.actor(s.sara), withMia, s.wim);
    const wim = s.w.actor(s.wim, "member");
    expect(await handOverOffer(wim, s.m.id, month())).toBe(withWim);
    const withAdam = await handOverApproval(wim, withWim, s.adam);
    const adam = s.w.actor(s.adam, "admin");
    expect((await approvalTakers(adam, withAdam)).map((p) => p.id)).toContain(s.mia);

    // Back with the step's own Approver, it is theirs to hand over again.
    const withAda = await handOverApproval(adam, withAdam, s.ada);
    const ada = s.w.actor(s.ada, "member");
    expect(await handOverOffer(ada, s.m.id, month())).toBe(withAda);
    await handOverApproval(ada, withAda, s.mia);
  });

  it("asks the same rules again when a moved task is decided", async () => {
    const s = await setup();
    const next = await handOverApproval(s.w.actor(s.sara), s.task, s.mia);
    await db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.w.id).eq("user_id", s.mia);
    await expect(approve(s.w.id, next, s.mia)).rejects.toThrow(/A Guest/);
    await expect(sendBack(s.w.id, next, s.mia, "Check it")).rejects.toThrow(/A Guest/);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", s.w.id).eq("user_id", s.mia);
    await s.w.unshare(s.m.id, s.mia);
    await expect(approve(s.w.id, next, s.mia)).rejects.toThrow(/sees the Metric/);
    expect(await waits(s.m.id)).toEqual({ state: "approval", task: next });
    expect((await row(next)).status).toBe("open");
  });

  it("lets a decision and a move at the same moment end in only one of them", async () => {
    for (let i = 0; i < 3; i++) {
      const s = await setup();
      const [decided, moved] = await Promise.allSettled([approve(s.w.id, s.task, s.ada), handOverApproval(s.w.actor(s.sara), s.task, s.mia)]);
      expect([decided, moved].filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const now = await open(s.m.id);
      expect(now).toHaveLength(1);
      expect((await waits(s.m.id)).task).toBe(now[0]);
      expect((await row(now[0])).assignee_id).toBe(decided.status === "fulfilled" ? s.bo : s.mia);
    }
  });
});
