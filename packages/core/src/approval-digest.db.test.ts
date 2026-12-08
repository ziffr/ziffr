// The one message per Approver per run, answered by reply, against the real database (spec 0080 ticket 16, #1684;
// GLOSSARY: Approval, Delivery): who is listed what, that a reply decides only the lines it names and never a value that
// changed since, that an unreadable reply changes nothing, and that the message is not sent when a line stopped standing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { approvalsStand, sendApprovalDigests, takeApprovalsReply } from "./approval-digest";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { workspace } from "./test/db-fixtures";
import { getState, onValue } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.restoreAllMocks(); });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
const lastMonth = () => shiftPeriod(thisMonth(), "month", -1);

/** A Workspace where two Metrics wait for Ada's approval (Every value), with Bo as the second Approver. */
async function setup(opts: { share?: boolean } = {}) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ada = await w.person("admin"); const bo = await w.person("member"); const ann = await w.person("member");
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada, bo], values: "every" }, { type: "publish", lock: false }] });
  const metrics: { id: number }[] = [];
  for (const name of ["Revenue", "Costs"]) {
    const m = await w.metric(sara, { name, sources: ["web_form", "api"] });
    await setMetricWorkflow(w.actor(sara), m.id, workflowId);
    await w.token(m.id, ann);
    if (opts.share !== false) await w.share(m.id, ada);
    await w.value(m.id, lastMonth(), 100, ann);
    await onValue(m.id, lastMonth(), ann);
    metrics.push(m);
  }
  return { w, sara, ada, bo, ann, metrics };
}

const taskOf = async (metricId: number) => (await db().from("actions").select("id, status, assignee_id").eq("metric_id", metricId).eq("purpose", "approval").order("id")).data ?? [];
const messageTo = async (ws: string, personId: string) => (await db().from("deliveries").select("id, mail_state, kind").eq("workspace_id", ws).eq("recipient_id", personId).eq("kind", "approvals").order("id")).data ?? [];
const channel = () => { const answers: string[] = []; return { answers, via: { source: "mail" as const, sender: "x@example.test", answer: vi.fn(async (_s: string, t: string) => { answers.push(t); }) } }; };

describe("one message per Approver per run", () => {
  it("lists what waits for each Approver, once a day, and only for the person whose turn it is", async () => {
    const { w, ada, bo, metrics } = await setup();
    await sendApprovalDigests(w.id, { queue: true });
    const [msg] = await messageTo(w.id, ada);
    expect(msg).toBeTruthy();
    const { data: lines } = await db().from("delivery_approvals").select("position, action_id").eq("delivery_id", msg.id).order("position");
    expect(lines).toHaveLength(metrics.length);
    // Bo is the second Approver: nothing waits for Bo yet, so Bo gets no message.
    expect(await messageTo(w.id, bo)).toHaveLength(0);
    // A second run on the same day sends no second message.
    await sendApprovalDigests(w.id, { queue: true });
    expect(await messageTo(w.id, ada)).toHaveLength(1);
  });

  it("lists only the Metrics the Approver sees: a named Approver without a Share is left to the task message", async () => {
    const { w, ada } = await setup({ share: false });
    await sendApprovalDigests(w.id, { queue: true });
    expect(await messageTo(w.id, ada)).toHaveLength(0);
  });

  it("lists nothing a person may not decide: an Away Approver and a value they entered are left out", async () => {
    const { w, ada } = await setup();
    const today = new Date().toISOString().slice(0, 10);
    await db().from("away").insert({ user_id: ada, starts: today, ends: today, set_by: ada });
    await sendApprovalDigests(w.id, { queue: true });
    expect(await messageTo(w.id, ada)).toHaveLength(0);
  });

  it("still reaches an Approver whose Away does not count here, as the Approval stays with them", async () => {
    const { w, ada } = await setup();
    const other = await workspace(); cleanups.push(other.cleanup);
    const today = new Date().toISOString().slice(0, 10);
    await db().from("away").insert({ user_id: ada, starts: today, ends: today, set_by: await other.person("owner") });
    await sendApprovalDigests(w.id, { queue: true });
    expect(await messageTo(w.id, ada)).toHaveLength(1);
  });
});

describe("answering by reply", () => {
  it("decides only the lines it names", async () => {
    const { w, ada, metrics } = await setup();
    await sendApprovalDigests(w.id, { queue: true });
    const [msg] = await messageTo(w.id, ada);
    const c = channel();
    expect(await takeApprovalsReply({ id: msg.id, workspace_id: w.id, recipient_id: ada }, "1 approve", c.via)).toBe("recorded");
    const statuses = await Promise.all(metrics.map(async (m) => (await taskOf(m.id))[0].status));
    expect(statuses.filter((s) => s === "open")).toHaveLength(1);
    expect(c.answers.join(" ")).toMatch(/Approved:/);
  });

  it("reads a reply by the highest position listed, and does not send a message with a missing line", async () => {
    const { w, ada, metrics } = await setup();
    await sendApprovalDigests(w.id, { queue: true });
    const [msg] = await messageTo(w.id, ada);
    // Line 1 is gone from the message (its task was deleted): "2 approve" still reads, "1 approve" says it no longer waits.
    await db().from("delivery_approvals").delete().eq("delivery_id", msg.id).eq("position", 1);
    expect(await approvalsStand(w.id, msg.id, ada)).toBe(false);
    const c = channel();
    expect(await takeApprovalsReply({ id: msg.id, workspace_id: w.id, recipient_id: ada }, "1 approve\n2 approve", c.via)).toBe("recorded");
    expect(c.answers.join(" ")).toMatch(/Approved:/);
    expect(c.answers.join(" ")).toMatch(/no longer waits for you/);
    expect((await taskOf(metrics[0].id))[0].status).toBe("open");
    expect((await taskOf(metrics[1].id))[0].status).not.toBe("open");
  });

  it("sends one message when two runs go at the same time", async () => {
    const { w, ada } = await setup();
    await Promise.all([sendApprovalDigests(w.id, { queue: true }), sendApprovalDigests(w.id, { queue: true })]);
    expect(await messageTo(w.id, ada)).toHaveLength(1);
  });

  it("approves every listed line for 'approve all', and sends one back with its note", async () => {
    const { w, ada, metrics } = await setup();
    await sendApprovalDigests(w.id, { queue: true });
    const [msg] = await messageTo(w.id, ada);
    const c = channel();
    expect(await takeApprovalsReply({ id: msg.id, workspace_id: w.id, recipient_id: ada }, "approve all", c.via)).toBe("recorded");
    for (const m of metrics) expect((await taskOf(m.id))[0].status).not.toBe("open");
    // A second reply to the same message has nothing left to decide.
    const c2 = channel();
    expect(await takeApprovalsReply({ id: msg.id, workspace_id: w.id, recipient_id: ada }, "approve all", c2.via)).toBe("refused");
    const { w: w2, ada: ada2 } = await setup();
    await sendApprovalDigests(w2.id, { queue: true });
    const [m2] = await messageTo(w2.id, ada2);
    const c3 = channel();
    expect(await takeApprovalsReply({ id: m2.id, workspace_id: w2.id, recipient_id: ada2 }, "2 send back: please check the refund", c3.via)).toBe("recorded");
    expect(c3.answers.join(" ")).toMatch(/Sent back:/);
  });

  it("never decides a value that changed since the message", async () => {
    const { w, ada, ann, metrics } = await setup();
    await sendApprovalDigests(w.id, { queue: true });
    const [msg] = await messageTo(w.id, ada);
    // A new value for the first Metric's period arrives after the message went.
    await w.value(metrics[0].id, lastMonth(), 999, ann);
    const c = channel();
    await takeApprovalsReply({ id: msg.id, workspace_id: w.id, recipient_id: ada }, "approve all", c.via);
    const state = await getState(metrics[0].id, lastMonth());
    expect(state?.state).not.toBe("published");
    expect(c.answers.join(" ")).toMatch(/changed since|no longer waits/);
    expect(await approvalsStand(w.id, msg.id, ada)).toBe(false);
  });

  it("changes nothing when the reply cannot be read, or is about a line that was not listed", async () => {
    const { w, ada, metrics } = await setup();
    await sendApprovalDigests(w.id, { queue: true });
    const [msg] = await messageTo(w.id, ada);
    for (const reply of ["sure, looks good", "1 approve but check it", "7 approve", "1 approve\n1 send back: no", "yes", "2 send back", ""]) {
      const c = channel();
      expect(await takeApprovalsReply({ id: msg.id, workspace_id: w.id, recipient_id: ada }, reply, c.via)).toBe("refused");
    }
    for (const m of metrics) expect((await taskOf(m.id))[0].status).toBe("open");
  });

  it("is answered by nobody else: a reply from another person's message id decides nothing", async () => {
    const { w, ada, bo } = await setup();
    await sendApprovalDigests(w.id, { queue: true });
    const [msg] = await messageTo(w.id, ada);
    // The message is Bo's as far as the caller says: Bo does not hold the tasks, so every line is gone.
    const c = channel();
    expect(await takeApprovalsReply({ id: msg.id, workspace_id: w.id, recipient_id: bo }, "approve all", c.via)).toBe("refused");
  });
});
