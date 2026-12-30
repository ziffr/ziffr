// Questions, tasks, Deliveries and Workflows through the core, against the real database (ticket #15).
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS, ASKS_PER_KEY_CREATOR_PER_DAY, ASKS_PER_PERSON_PER_DAY } from "./ask-limits";
import { db } from "./db";
import { quickLookTimeline } from "./quick-look-timeline";
import { ask, askForMissingValues, whoCanBeAsked, markTaskDone, reply, sendDueReminders, setActionStatus, setPreference } from "./questions";
import { simulateMessage, simulateReply } from "./demo-channels";
import { approveValue, lockPeriod, saveWorkflow, setAway, setMetricWorkflow, setStandIn, closeWorkflowPeriod } from "./workflows";
import { decideCorrection, submitValue } from "./submissions";
import { SELF_ACTIONS_PER_WAY_PER_WINDOW, SELF_NOT_SENT } from "./test-message-words";
import { rowsOf, workspace } from "./test/db-fixtures";
import { JANUARY, periodStart, shiftPeriod } from "./periods";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const forbidden = expect.any(Forbidden);
const month = periodStart(new Date(), "month", JANUARY);

describe("questions and tasks", () => {
  it("asks only members, about Metrics the asker sees, and tells the assignee", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const cleo = await w.contact({ email: "c@q.test" }); const m = await w.metric(sara); const secret = await w.metric(ben);
    await expect(ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: cleo, text: "?" })).rejects.toEqual(forbidden);
    await expect(ask(w.actor(sara), { metricId: secret.id, period: month, assigneeId: ben, text: "?" })).rejects.toEqual(forbidden);
    const other = await ws("Other"); const zoe = await other.person("owner");
    await expect(ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: zoe, text: "?" })).rejects.toEqual(forbidden);
    await w.share(m.id, ben);
    const id = await ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: ben, text: "Why so high?" });
    const { data: sent } = await db().from("deliveries").select("recipient_id, workspace_id").eq("action_id", id);
    expect(sent).toEqual([{ recipient_id: ben, workspace_id: w.id }]);
  });
  it("refuses a key or assistant call whose assignee cannot see the Metric, in words that name only the person", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const m = await w.metric(sara);
    const viaKey = { ...w.actor(sara), viaKey: true as const };
    const err = await ask(viaKey, { metricId: m.id, period: month, assigneeId: ben, text: "?" }).catch((e) => e);
    expect(err).toBeInstanceOf(Refused);
    expect(err.message).toMatch(/cannot see this Metric; share it with .+ first/);
    expect(err.message).not.toContain(m.slug);
    expect(await rowsOf("actions", { workspace_id: w.id })).toHaveLength(0);
    await w.share(m.id, ben);
    await ask(viaKey, { metricId: m.id, period: month, assigneeId: ben, text: "?" });
    // A key's creator may not ask about a Metric the creator does not see either.
    const secret = await w.metric(ben);
    await expect(ask({ ...w.actor(sara), viaKey: true }, { metricId: secret.id, period: month, assigneeId: ben, text: "?" })).rejects.toEqual(forbidden);
  });
  it("refuses an assignee who cannot see the Metric in the app too", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const m = await w.metric(sara);
    await expect(ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: ben, text: "?" })).rejects.toBeInstanceOf(Refused);
    expect(await rowsOf("actions", { workspace_id: w.id })).toHaveLength(0);
  });
  it("stops a person asking past the day's limit, lower for a key, and one assignee being pestered by keys", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member"); const m = await w.metric(sara);
    await w.share(m.id, ben); await w.share(m.id, ann);
    const rows = (n: number, asker: string, assignee: string) => Array.from({ length: n }, () => ({ workspace_id: w.id, metric_id: m.id, period_start: month, asker_id: asker, assignee_id: assignee, question: "x", kind: "question" }));
    // Under the person's cap the app's path is unchanged.
    await db().from("actions").insert(rows(ASKS_PER_KEY_CREATOR_PER_DAY, sara, ann));
    await ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: ben, text: "still fine" });
    // At the lower cap a key stops, naming the number; the same person in the app does not.
    const viaKey = { ...w.actor(sara), viaKey: true as const };
    await expect(ask(viaKey, { metricId: m.id, period: month, assigneeId: ben, text: "?" })).rejects.toThrow(/You have asked \d+ questions and tasks today; try again tomorrow/);
    // The person's own cap.
    await db().from("actions").insert(rows(ASKS_PER_PERSON_PER_DAY, sara, ann));
    await expect(ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: ben, text: "?" })).rejects.toBeInstanceOf(Refused);
    // One assignee asked by keys: other askers fill Ben's day.
    const cleo = await w.person("owner"); await w.share(m.id, cleo);
    await db().from("actions").insert(rows(ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS, ann, cleo));
    const message = await ask({ ...w.actor(ann, "member"), viaKey: true }, { metricId: m.id, period: month, assigneeId: cleo, text: "?" }).catch((e) => e);
    expect(message).toBeInstanceOf(Refused); expect(message.message).toMatch(/asked a lot today/);
    await ask(w.actor(ann, "member"), { metricId: m.id, period: month, assigneeId: cleo, text: "in the app" });
  });
  it("keeps to the cap when many asks are made at the same moment", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member"); const m = await w.metric(sara);
    await w.share(m.id, ben);
    const rows = Array.from({ length: ASKS_PER_KEY_CREATOR_PER_DAY - 3 }, () => ({ workspace_id: w.id, metric_id: m.id, period_start: month, asker_id: sara, assignee_id: ann, question: "x", kind: "question" }));
    await db().from("actions").insert(rows);
    const viaKey = { ...w.actor(sara), viaKey: true as const };
    const results = await Promise.allSettled(Array.from({ length: 5 }, (_, i) => ask(viaKey, { metricId: m.id, period: month, assigneeId: ben, text: `parallel ${i}` })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(2);
    expect(await rowsOf("actions", { workspace_id: w.id })).toHaveLength(ASKS_PER_KEY_CREATOR_PER_DAY);
  });
  it("saves only the columns ask passes: a row with a status or a time of its own does not set them", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const m = await w.metric(sara);
    await w.share(m.id, ben);
    const row = { workspace_id: w.id, metric_id: m.id, period_start: month, asker_id: sara, assignee_id: ben, question: "x", kind: "question", status: "closed", created_at: "2001-01-01T00:00:00Z" };
    const { data, error } = await db().rpc("ask_within_limits", { p_row: { ...row, id: 987654321 }, p_asker_limit: 5, p_assignee_limit: null });
    expect(error).toBeNull();
    const [saved] = await rowsOf("actions", { id: (data as { id: number }).id });
    expect(saved.status).toBe("open");
    expect(String(saved.created_at).startsWith("2001")).toBe(false);
  });
  it("offers only people who see the Metric, and shows a Guest no one but themselves", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member"); const gus = await w.person("guest"); const m = await w.metric(sara);
    await w.share(m.id, ben); await w.share(m.id, gus);
    expect((await whoCanBeAsked(w.actor(sara), m.id, [ben, ann, ben, gus])).sort()).toEqual([ben, gus].sort());
    expect(await whoCanBeAsked(w.actor(gus, "guest"), m.id, [sara, ben, gus])).toEqual([gus]);
  });
  it("takes a Task about a period far ahead, and no Question about it", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); await w.share(m.id, ben);
    const ask2099 = (kind: "task" | "question") => ask(w.actor(sara), { metricId: m.id, period: "2099-01-01", assigneeId: ben, text: "Plan it", kind });
    expect(await ask2099("task")).toBeGreaterThan(0);
    await expect(ask2099("question")).rejects.toThrow(/has not begun/);
  });
  it("reads a later day of the running period as that period, also for a Correction (no forecasts)", async () => {
    const w = await ws(); const sara = await w.person("member"), ben = await w.person("member"); const m = await w.metric(sara); await w.share(m.id, ben);
    const lastDay = new Date(Date.parse(shiftPeriod(month, "month", 1)) - 86_400_000).toISOString().slice(0, 10);
    const id = await ask(w.actor(ben), { metricId: m.id, period: lastDay, assigneeId: sara, text: "Is this right?" });
    const action = async () => (await db().from("actions").select("period_start").eq("id", id).single()).data?.period_start;
    expect(await action()).toBe(month);
    // An Action saved before this rule keeps its own day.
    await db().from("actions").update({ period_start: lastDay }).eq("id", id);
    await reply(w.actor(ben), id, "I make it this.", 7);
    const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", id).eq("correction_status", "proposed").single();
    await decideCorrection(w.actor(sara), Number(msg!.id), true);
    const { data: values } = await db().from("observations").select("period_start").eq("metric_id", m.id);
    expect(values).toEqual([{ period_start: month }]);
    expect((await db().from("forecasts").select("id").eq("metric_id", m.id)).data).toEqual([]);
  });
  it("lets only the people on a Thread reply, only the asker close, only the assignee finish", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara);
    await w.share(m.id, ben); const id = await ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: ben, text: "Check this", kind: "task" });
    await expect(reply(w.actor(ann, "member"), id, "me too", null)).rejects.toThrow(/people on this thread/);
    await reply(w.actor(ben, "member"), id, "On it", null);
    await expect(setActionStatus(w.actor(ben, "member"), id, "closed")).rejects.toEqual(forbidden);
    await expect(markTaskDone(w.actor(sara), id)).rejects.toThrow(/not yours/);
    const other = await ws("Other"); const zoe = await other.person("owner");
    await expect(reply(other.actor(zoe), id, "x", null)).rejects.toThrow();
    await setActionStatus(w.actor(sara), id, "closed");
  });
  it("lets people set their own preference, and only owners and admins the team's", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    await setPreference(w.actor(ben, "member"), ben, "question", "slack");
    await expect(setPreference(w.actor(ben, "member"), sara, "question", "slack")).rejects.toEqual(forbidden);
    await expect(setPreference(w.actor(ben, "member"), null, "question", "slack")).rejects.toEqual(forbidden);
    await setPreference(w.actor(sara), null, "question", "email");
  });
});

describe("running the schedule by hand", () => {
  it("is for Owners and Admins only, outside the demo", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ada = await w.person("admin"); const ben = await w.person("member");
    await expect(askForMissingValues(w.actor(ben, "member"))).rejects.toEqual(forbidden);
    await expect(sendDueReminders(w.actor(ben, "member"))).rejects.toEqual(forbidden);
    expect(await askForMissingValues(w.actor(sara))).toEqual({ asked: 0, stopped: 0 });
    expect(await sendDueReminders(w.actor(ada, "admin"))).toBe(0);
  });
});

describe("the demo's simulated channels", () => {
  it("refuse outside the demo", async () => {
    const w = await ws(); const sara = await w.person("owner", { slack_handle: "@sara-q" });
    await expect(simulateMessage(w.actor(sara), { source: "slack", sender: "@sara-q", text: "1" })).rejects.toEqual(forbidden);
    await expect(simulateReply(w.actor(sara), 1, "hi")).rejects.toEqual(forbidden);
  });
});

describe("Workflows", () => {
  it("are created by members, not Guests, and changed only by their owner in their workspace", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const gus = await w.person("guest");
    await expect(saveWorkflow(w.actor(gus, "guest"), null, "Mine", { dueWorkingDays: 2, steps: [] })).rejects.toEqual(forbidden);
    const id = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ben, "not-a-member"] }] });
    const { data } = await db().from("workflows").select("config").eq("id", id).single();
    expect((data!.config as { steps: { type: string; approvers?: string[] }[] }).steps[0].approvers).toEqual([ben]);
    await expect(saveWorkflow(w.actor(ben, "member"), id, "Taken", { dueWorkingDays: 1, steps: [] })).rejects.toEqual(forbidden);
    const other = await ws("Other"); const zoe = await other.person("owner"); const mz = await other.metric(zoe);
    await expect(setMetricWorkflow(other.actor(zoe), mz.id, id)).rejects.toEqual(forbidden);
    await expect(closeWorkflowPeriod(other.actor(zoe), id, month)).rejects.toThrow();
  });
  it("ask for Approval of an unusual value, and only the approver approves it", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara, { target_max: 10 }); const code = await w.token(m.id, ann);
    const wf = await saveWorkflow(w.actor(sara), null, "Check", { dueWorkingDays: 2, steps: [{ type: "check", changePct: 50, outsideTarget: true }, { type: "approve", approvers: [ben] }, { type: "publish", lock: true }] });
    await setMetricWorkflow(w.actor(sara), m.id, wf);
    const r = await submitValue({ source: "web_form", sender: code, text: "500" });
    expect(r.detail).toMatch(/approval asked/);
    const { data: task } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").single();
    await expect(approveValue(w.actor(ann, "member"), task!.id)).rejects.toThrow(/not yours/);
    expect(await approveValue(w.actor(ben, "member"), task!.id)).toBe("Approved; published.");
    const { data: state } = await db().from("period_states").select("state, lock_waits").eq("metric_id", m.id).eq("period_start", month).single();
    // The month is still running, so the locking Publish step locks it only after its end (spec 0077).
    expect(state).toEqual({ state: "published", lock_waits: true });
  });
  it("lock only by the Metric owner, stand-ins only from the workspace, away dates for others only by owners and admins", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara); await w.token(m.id, ben);
    await expect(lockPeriod(w.actor(ben, "member"), m.id, month, true)).rejects.toThrow(/Only the metric owner/);
    await lockPeriod(w.actor(sara), m.id, shiftPeriod(month, "month", -1), true);
    const other = await ws("Other"); const zoe = await other.person("owner");
    await expect(setStandIn(w.actor(sara), m.id, ben, zoe)).rejects.toEqual(forbidden);
    await setStandIn(w.actor(sara), m.id, ben, ann);
    await expect(setAway(w.actor(ben, "member"), ann, "2026-12-01", "2026-12-05")).rejects.toEqual(forbidden);
    await setAway(w.actor(sara), ann, "2026-12-01", "2026-12-05");
    await expect(setAway(w.actor(sara), zoe, "2026-12-01", "2026-12-05")).rejects.toEqual(forbidden);
  });
});

describe("questions and tasks to oneself", () => {
  const sentTo = async (id: number) => (await db().from("deliveries").select("recipient_id, last_error").eq("action_id", id).order("id")).data ?? [];
  it("sends them, their reminders, and nothing for a reply to oneself", async () => {
    const w = await ws(); const sara = await w.person("owner"); const m = await w.metric(sara);
    const id = await ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: sara, text: "Check this", kind: "task", due: "2020-01-01" });
    expect(await sentTo(id)).toHaveLength(1);
    expect(await sendDueReminders(w.actor(sara, "admin"))).toBe(1);
    expect(await sentTo(id)).toHaveLength(2);
    await reply(w.actor(sara), id, "on it", null);
    expect(await sentTo(id)).toHaveLength(2);
  });
  it("holds back past the limit and says why", async () => {
    const w = await ws(); const sara = await w.person("owner"); const m = await w.metric(sara);
    let last = 0;
    for (let i = 0; i <= SELF_ACTIONS_PER_WAY_PER_WINDOW; i++) last = await ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: sara, text: `Note ${i}` });
    expect(await sentTo(last)).toEqual([{ recipient_id: sara, last_error: SELF_NOT_SENT.window }]);
  });
});

describe("a Metric with no value yet", () => {
  it("takes a Task and a Question about the running period from who sees it, and says when the period is missing", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara); await w.share(m.id, ben);
    expect((await quickLookTimeline(w.actor(ben, "member"), m.slug)).unvalued?.period).toBe(month);
    for (const kind of ["task", "question"] as const) expect(await ask(w.actor(ben, "member"), { metricId: m.id, period: month, assigneeId: sara, text: "Please", kind })).toBeGreaterThan(0);
    await expect(ask(w.actor(ben, "member"), { metricId: m.id, period: "soon", assigneeId: sara, text: "Please", kind: "task" })).rejects.toThrow(/Choose the period/);
    // The form of such a Metric sends no period: the running one.
    const id = await ask(w.actor(ben, "member"), { metricId: m.id, period: "", assigneeId: sara, text: "Please", kind: "task" });
    expect((await db().from("actions").select("period_start").eq("id", id).single()).data?.period_start).toBe(month);
    // Who does not see the Metric still cannot.
    await expect(ask(w.actor(ann, "member"), { metricId: m.id, period: month, assigneeId: sara, text: "Please", kind: "task" })).rejects.toThrow();
    await w.value(m.id, month, 5, sara);
    expect((await quickLookTimeline(w.actor(ben, "member"), m.slug)).unvalued).toBeNull();
  });
});
