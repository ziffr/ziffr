// A value outside the Allowed range waits for Approval with no Workflow (GLOSSARY: Allowed range, Approval; spec 0107,
// ticket 4a, #2579), against the real database: inside is unchanged, outside waits and is left out of every number,
// approving makes it official with a marker, rejecting keeps it out, widening clears the marker, a Guest or a person who
// does not see the Metric never sees the marker, and a Metric without a range behaves as before.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { removeMember } from "./handover";
import { share } from "./sharing";
import { submitValue, type SubmissionEffects } from "./submissions";
import { approve, moveApproval, onValue, sendBack } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { createGroup, setGroupMember } from "./team";
import { undoValue } from "./undo-value";
import { approvedOutsideMarkers, recheckWorkspaceHeld } from "./range-hold";
import { auditLog, recordAudit } from "./audit-log";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations } from "./workspace-data";

const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member"); const gus = await w.person("guest"); const eve = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  const code = await w.token(m.id, ed);
  const send = (text: string) => submitValue({ source: "web_form", sender: code, text }, effects());
  const state = async () => (await db().from("period_states").select("*").eq("metric_id", m.id).maybeSingle()).data;
  const task = async () => (await db().from("actions").select("id, assignee_id, held_recording_id, status").eq("metric_id", m.id).not("held_recording_id", "is", null).eq("status", "open")).data ?? [];
  const counted = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
  return { w, sara, ed, gus, eve, m, send, state, task, counted };
}

describe("a value outside the allowed range", () => {
  it("erasing the person who approved keeps the decision without their name", async () => {
    const { w, sara, ed, m, send, state, task } = await setup();
    const other = await w.person("owner");
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await send("9");
    const [t] = await task();
    await approve(w.id, t.id, sara);
    expect((await state())?.outside_approved_by).toBe(sara);
    await removeMember(w.actor(other), sara, other);
    await erasePerson({ personId: sara });
    // The decision stays (it is history of a published value); the marker names nobody who is gone.
    expect((await state())?.state).toBe("published");
    const text = (await approvedOutsideMarkers(w.id, ed, m.id)).map((x) => x.text).join(" ");
    expect(other).toBeTruthy();
    expect(text).not.toMatch(/Sara/i);
  });
  it("inside the range, or with no range, nothing changes", async () => {
    const { w, sara, m, send, state, counted } = await setup();
    expect((await send("9")).ok).toBe(true);
    expect(await state()).toBeNull();
    expect(await counted()).toBe(1);
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 10 });
    expect((await send("5")).ok).toBe(true);
    expect((await state())?.held_for_range ?? false).toBe(false);
    expect(await counted()).toBe(1);
  });

  it("waits with no Workflow, is left out of every number, and is asked of the Metric Owner, once", async () => {
    const { w, sara, ed, m, send, state, task, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    const r = await send("9");
    expect(r.ok).toBe(true);
    expect(r.detail).toContain("waits for approval");
    expect(r.detail).not.toContain("1 to 5");
    expect((await state())?.state).toBe("approval");
    expect(await counted()).toBe(0);
    const t = await task();
    expect(t.length).toBe(1);
    expect(t[0].assignee_id).toBe(sara);
    // A second value still outside updates the same task.
    await send("8");
    expect((await task()).length).toBe(1);
    // The sender cannot approve their own value; the Owner can.
    await expect(approve(w.id, t[0].id, ed)).rejects.toThrow();
    expect(await counted()).toBe(0);
  });

  it("approving makes it official with a marker only people who see the Metric read; widening the range removes it", async () => {
    const { w, sara, ed, gus, eve, m, send, state, task, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await send("9");
    const [t] = await task();
    expect(await approve(w.id, t.id, sara)).toContain("Approved");
    expect((await state())?.state).toBe("published");
    expect(await counted()).toBe(1);
    const own = await approvedOutsideMarkers(w.id, sara, m.id);
    expect(own[0].text).toMatch(/^approved outside the allowed range \(1 to 5\) by .+, \d+ \w+$/);
    expect((await approvedOutsideMarkers(w.id, ed, m.id)).length).toBe(1);
    expect(await approvedOutsideMarkers(w.id, gus, m.id)).toEqual([]);
    expect(await approvedOutsideMarkers(w.id, eve, m.id)).toEqual([]);
    await setAllowedRange(w.actor(sara), m.id, { max: 10 });
    expect(await approvedOutsideMarkers(w.id, sara, m.id)).toEqual([]);
  });

  it("rejecting keeps it out and marks the period rejected; a new value clears the mark; a fitting value releases a hold", async () => {
    const { w, sara, m, send, state, task, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await send("9");
    const [t] = await task();
    await sendBack(w.id, t.id, sara, "a typo?");
    expect(await state()).toMatchObject({ state: "submitted", rejected: true });
    expect(await counted()).toBe(0);
    await send("9");
    expect((await state())?.rejected).toBe(false);
    expect((await state())?.state).toBe("approval");
    await send("4");
    expect((await state())?.state).toBe("published");
    expect(await counted()).toBe(1);
    expect((await task()).length).toBe(0);
  });

  it("a held period with nobody to ask gets its task when a Share makes someone able to decide", async () => {
    const { w, sara, ed, eve, m, send, task } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    // The Metric Owner is the sender here: nobody else sees the Metric except the Workspace Owner role, so move ownership out of play.
    await db().from("metrics").update({ owner_id: ed }).eq("id", m.id);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", w.id).eq("user_id", sara);
    await send("9");
    expect((await task()).length).toBe(0);
    // A Share makes the Workspace Owner someone who sees the Metric: the held period now gets its task.
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", sara);
    await share(w.actor(ed, "member"), "metric", m.id, sara, "viewer");
    expect((await task())[0].assignee_id).toBe(sara);
    expect(eve).toBeTruthy();
  });

  it("the nightly pass and a new Group member give a held period its task", async () => {
    const { w, sara, ed, m, send, task } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await db().from("metrics").update({ owner_id: ed }).eq("id", m.id);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", w.id).eq("user_id", sara);
    await send("9");
    expect((await task()).length).toBe(0);
    // Sara sees the Metric through a row written outside the sharing code: only the nightly pass can notice.
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", sara);
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, user_id: sara, role: "viewer" });
    expect(await recheckWorkspaceHeld(w.id)).toBe(1);
    expect((await task())[0].assignee_id).toBe(sara);
  });

  it("a person who qualifies only by joining a Group gets the task exactly then", async () => {
    const { w, sara, ed, eve, m, send, task } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await db().from("metrics").update({ owner_id: ed }).eq("id", m.id);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", w.id).eq("user_id", sara);
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", eve);
    const g = await createGroup(w.actor(eve, "owner"), "Reviewers");
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, group_id: g, role: "viewer" });
    await send("9");
    expect((await task()).length).toBe(0);
    await setGroupMember(w.actor(eve, "owner"), g, eve, true);
    const t = await task();
    expect(t.length).toBe(1);
    expect(t[0].assignee_id).toBe(eve);
  });

  it("refuses a changed value, a double approve, a Guest, a bystander and the person who entered the value", async () => {
    const { w, sara, gus, eve, m, send, task, state } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await send("9");
    const [t] = await task();
    await expect(approve(w.id, t.id, gus)).rejects.toThrow();
    await expect(approve(w.id, t.id, eve)).rejects.toThrow();
    await db().from("observations").update({ entered_by: sara }).eq("metric_id", m.id);
    await expect(approve(w.id, t.id, sara)).rejects.toThrow(/entered/);
    await db().from("observations").update({ entered_by: null }).eq("metric_id", m.id);
    await db().from("actions").update({ held_recording_id: 999999 }).eq("id", t.id);
    await expect(approve(w.id, t.id, sara)).rejects.toThrow(/value changed/);
    await db().from("actions").update({ held_recording_id: (await db().from("value_recordings").select("id").eq("metric_id", m.id).order("id", { ascending: false }).limit(1)).data![0].id }).eq("id", t.id);
    await approve(w.id, t.id, sara);
    await expect(approve(w.id, t.id, sara)).rejects.toThrow();
    expect((await state())?.state).toBe("published");
  });

  it("closes the old task when a newer outside value has nobody who qualifies", async () => {
    const { w, sara, m, send, task, state } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await send("9");
    expect((await task()).length).toBe(1);
    // The Metric Owner sends the next value herself: nobody else sees the Metric.
    const code = await w.token(m.id, sara);
    await submitValue({ source: "web_form", sender: code, text: "8" }, effects());
    expect((await task()).length).toBe(0);
    expect((await state())?.state).toBe("approval");
    expect((await state())?.approval_action_id).toBeNull();
  });
});

describe("a Metric with a Workflow", () => {
  const month = () => `${new Date().toISOString().slice(0, 8)}01`;
  async function flow() {
    const t = await setup();
    const { w, sara, ed, m } = t;
    const ada = await w.person("member");
    await share(w.actor(sara), "metric", m.id, ada, "viewer");
    const wfId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(sara), m.id, wfId);
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    const open = async () => (await db().from("actions").select("id, assignee_id, held_recording_id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data ?? [];
    return { ...t, ada, open, ed };
  }

  it("asks the Workflow's Approver first, folds the Workflow's own task into the range task, and ONE yes of that Approver counts for both", async () => {
    const { w, ed, m, ada, send, state, open, counted } = await flow();
    await send("3");
    await onValue(m.id, month(), ed);
    expect((await open()).length).toBe(1);
    expect((await open())[0].held_recording_id).toBeNull();
    await send("9");
    await onValue(m.id, month(), ed);
    // The Workflow's own task is closed, not orphaned: one open task, the range one, for the Workflow's Approver.
    const tasks = await open();
    expect(tasks.length).toBe(1);
    expect(tasks[0].held_recording_id).not.toBeNull();
    expect(tasks[0].assignee_id).toBe(ada);
    // Ada is the Workflow's only Approver: her one yes counts for the range and the Workflow, nobody is asked twice.
    await approve(w.id, tasks[0].id, ada);
    expect((await state())?.state).toBe("published");
    expect(await counted()).toBe(1);
    expect((await open()).length).toBe(0);
  });

  it("a range approver who is the first Approver of two counts once and the second Approver is asked", async () => {
    const { w, sara, ed, m, ada, send, state, open } = await flow();
    const eve = await w.person("member");
    await share(w.actor(sara), "metric", m.id, eve, "viewer");
    const wfId = await saveWorkflow(w.actor(sara), null, "Two", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada, eve], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(sara), m.id, wfId);
    await send("9");
    await onValue(m.id, month(), ed);
    const [t] = await open();
    expect(t.assignee_id).toBe(ada);
    await approve(w.id, t.id, ada);
    const next = await open();
    expect(next.length).toBe(1);
    expect(next[0].assignee_id).toBe(eve);
    expect((await state())?.state).toBe("approval");
    expect((await state())?.approval_step).toBe(1);
  });

  it("a range approver who may not decide the Workflow step is still asked for it", async () => {
    const { w, sara, ed, m, send, state, open, counted } = await flow();
    // Eve is the Workflow's Approver but does not see the Metric, so the range task goes to its Owner (Sara).
    const eve = await w.person("member");
    const wfId = await saveWorkflow(w.actor(sara), null, "Eve", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [eve], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(sara), m.id, wfId);
    await send("9");
    await onValue(m.id, month(), ed);
    const [t] = await open();
    expect(t.assignee_id).toBe(sara);
    await approve(w.id, t.id, sara);
    expect((await state())?.state).toBe("approval");
    expect(await counted()).toBe(0);
    const next = await open();
    expect(next.length).toBe(1);
    expect(next[0].assignee_id).toBe(eve);
  });

  it("a value the Workflow also holds for Unusual-Value reasons is still asked of the Approver after the range yes", async () => {
    const { w, sara, ed, m, ada, send, state, open, counted } = await flow();
    const wfId = await saveWorkflow(w.actor(sara), null, "Check", { dueWorkingDays: 2, steps: [{ type: "check", changePct: 50, outsideTarget: false }, { type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(sara), m.id, wfId);
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
    await w.value(m.id, d.toISOString().slice(0, 10), 3, ed);
    const before = await counted();
    await send("9");
    await onValue(m.id, month(), ed);
    const [t] = await open();
    await approve(w.id, t.id, ada);
    // 9 is up 200 % on 3: the range yes did not show those reasons, so it does not stand for the Workflow step.
    expect((await state())?.state).toBe("approval");
    expect(await counted()).toBe(before);
    expect((await open()).length).toBe(1);
  });

  it("a newer value after the range yes does not count on that yes: nothing is published on it", async () => {
    const { w, ed, m, ada, send, state, open, counted } = await flow();
    await send("9");
    await onValue(m.id, month(), ed);
    const [t] = await open();
    // The newer value arrives right after the range yes was recorded, before the Workflow looks at the value.
    const real = db(); const orig = real.rpc.bind(real);
    let injected = false;
    const spyRpc = vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof orig>) => { const r = await orig(...a); if (a[0] === "decide_range_hold" && !injected) { injected = true; await send("3"); } return r; }) as never);
    await approve(w.id, t.id, ada).catch(() => {});
    spyRpc.mockRestore();
    expect((await state())?.state).not.toBe("published");
    expect(await counted()).toBe(0);
  });

  it("Undo does not release a restored value that lies outside the range", async () => {
    const { w, sara, ed, m, send, state, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 10 });
    await send("8");
    await send("3");
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await undoValue(w.actor(ed, "member"), { metric: m.slug, period: `${new Date().toISOString().slice(0, 8)}01` });
    expect((await state())?.state).toBe("approval");
    expect((await state())?.held_for_range).toBe(true);
    expect(await counted()).toBe(0);
  });

  it("an Away run or a hand-over never turns a range task into a Workflow task that publishes", async () => {
    const { w, ed, ada, send, state, open } = await flow();
    await send("9");
    const [t] = await open();
    await expect(moveApproval(w.id, t.id, ed, { kind: "away" })).rejects.toThrow();
    await expect(moveApproval(w.id, t.id, ed, { kind: "handed_over", by: ada, holder: ada })).rejects.toThrow();
    expect((await state())?.state).toBe("approval");
    expect((await open()).length).toBe(1);
  });

  it("restores the hold and the task when the hand-back to the Workflow fails", async () => {
    const { w, ada, send, state, open, counted } = await flow();
    await send("9");
    const [t] = await open();
    const real = db();
    let after = false;
    const original = real.rpc.bind(real); const from = real.from.bind(real);
    const spyRpc = vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => { const r = await original(...a); if (a[0] === "decide_range_hold") after = true; return r; }) as never);
    const spyFrom = vi.spyOn(real, "from").mockImplementation(((table: string) => { if (after && table === "period_states") { after = false; throw new Error("injected"); } return from(table as never); }) as never);
    await expect(approve(w.id, t.id, ada)).rejects.toThrow(/waits for approval again/);
    spyFrom.mockRestore(); spyRpc.mockRestore();
    expect((await state())?.held_for_range).toBe(true);
    expect((await open()).length).toBe(1);
    expect(await counted()).toBe(0);
  });

  it("rejects through the Workflow's Approver", async () => {
    const { w, ada, send, state, open } = await flow();
    await send("9");
    const [t] = await open();
    await sendBack(w.id, t.id, ada, "no");
    expect((await state())?.state).toBe("submitted");
    expect((await state())?.rejected).toBe(true);
  });

  it("an Undo whose range check fails still holds the restored value", async () => {
    const { w, sara, ed, m, send, state, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 10 });
    await send("8");
    await send("3");
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    const real = db(); const original = real.rpc.bind(real); const from = real.from.bind(real);
    let after = false;
    const spyRpc = vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => { const r = await original(...a); if (a[0] === "undo_value") after = true; return r; }) as never);
    const spyFrom = vi.spyOn(real, "from").mockImplementation(((table: string) => { if (after && table === "metrics") { after = false; throw new Error("injected"); } return from(table as never); }) as never);
    await undoValue(w.actor(ed, "member"), { metric: m.slug, period: `${new Date().toISOString().slice(0, 8)}01` });
    spyFrom.mockRestore(); spyRpc.mockRestore();
    expect((await state())?.held_for_range).toBe(true);
    expect(await counted()).toBe(0);
  });
});

describe("the audit event of an approval outside the range", () => {
  it("shows the range only to a reader who sees the Metric now, also for events stored before", async () => {
    const { w, sara, m } = await setup();
    const admin = await w.person("admin");
    // The admin approved it, then lost sight of the Metric (not shared with them); the event keeps its range in the store.
    await recordAudit(w.id, admin, { kind: "value.approved_outside_range", object: { type: "metric", id: m.id, name: "Satisfaction" }, details: { period: "2027-01-01", range: "1 to 5" } });
    const read = async (who: string, role: "owner" | "admin") => (await auditLog(w.actor(who, role), { kind: "value.approved_outside_range" })).events[0];
    const ownerSees = await read(sara, "owner");
    expect(ownerSees.details.range).toBe("1 to 5");
    const adminSees = await read(admin, "admin");
    expect(adminSees.kind).toBe("value.approved_outside_range");
    expect(adminSees.details.range).toBeUndefined();
    expect(JSON.stringify(adminSees)).not.toContain("1 to 5");
  });
});
