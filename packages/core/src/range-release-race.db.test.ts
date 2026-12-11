// Allowed range, spec 0107 (ticket #2640): the release race, Undo held inside its own step, and a refused lift giving the
// period its task back. Each test fails without the gate it names. DB test: needs the local database.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { addCorrectedValue } from "./replace-value";
import { periodStart, JANUARY } from "./periods";
import { decideRangeTask, holdBeforeCorrection, judgeCorrected, releaseAfterRefusedCorrection, settleRangeTask } from "./range-hold";
import { insertSealed, openRows, sealRow } from "./sealed-columns";
import { decideCorrection, submitValue, submissionEffects, type SubmissionEffects } from "./submissions";
import { undoValue } from "./undo-value";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations } from "./workspace-data";

const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const c of cleanups.splice(0)) await c(); });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
/** Overwrites the period's value as a writer would. CI runs with a secrets key, where the number lives sealed beside the plain
 * column: a plain update would leave the sealed one (the one the core reads) unchanged, so it is sealed here like the core does. */
async function setValue(metricId: number, workspaceId: string, value: number) {
  const { data: row } = await db().from("observations").select("id").eq("metric_id", metricId).eq("period_start", thisMonth()).single();
  const patch = await sealRow("observations", workspaceId, { id: row!.id, value });
  delete patch.id;
  const { error } = await db().from("observations").update(patch).eq("id", row!.id);
  if (error) throw error;
}

async function setup(range: { min: number; max: number } | null = { min: 1, max: 5 }) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month", sources: ["web_form", "api"] });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  const code = await w.token(m.id, ed);
  if (range) await setAllowedRange(w.actor(sara), m.id, range);
  const send = (text: string) => submitValue({ source: "web_form", sender: code, text }, quiet());
  const state = async () => (await db().from("period_states").select("*").eq("metric_id", m.id).eq("period_start", thisMonth()).maybeSingle()).data;
  const counted = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
  const hold = async () => (await db().rpc("hold_period_now", { p_metric: m.id, p_period: thisMonth(), p_hold: { approval_for: ed, note: null } })).data as number;
  return { w, sara, ed, m, code, send, state, counted, hold };
}
type T = Awaited<ReturnType<typeof setup>>;

async function proposed(t: T, late: string) {
  const fx = { notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue };
  await submitValue({ source: "web_form", sender: t.code, text: late }, fx);
  const actionId = (fx.notifyCorrection.mock.calls[0] as unknown as [{ actionId: number }])[0].actionId;
  const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", actionId).single();
  return msg!.id as number;
}
const decide = (t: T, id: number) => decideCorrection(t.w.actor(t.sara), id, true, { notifyDecision: async () => {}, afterValue: async () => [] });

describe("the release race: a writer's judge cannot release another writer's hold", () => {
  const latest = async (t: T) => Number((await db().from("value_recordings").select("id").eq("metric_id", t.m.id).order("id", { ascending: false }).limit(1).single()).data!.id);
  const release = async (t: T, gen: number, give: "was" | "after" = "after") => (await db().rpc("release_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_recording: await latest(t), p_generation: gen, p_give: give })).data;
  it("opposite order: B holds, A holds, A's judge releases first and B's outside value stays held", async () => {
    const t = await setup();
    await t.send("3");
    const g = await t.hold(); const g2 = await t.hold();
    expect(g2).toBe(g);
    // B writes an outside value into the same recording, A's judge (which read a fitting value) releases.
    await setValue(t.m.id, t.w.id, 9);
    expect(await release(t, g)).toBe(false);
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
    // B's judge finds it outside: settles, and the period stays held with no writer in flight.
    await db().rpc("settle_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_generation: g });
    expect((await t.state())?.held_for_range).toBe(true);
    expect((await t.state())?.hold_holders).toBe(0);
  });
  it("a stale judge (an older hold that has ended) releases nothing", async () => {
    const t = await setup();
    await t.send("3");
    const a = await t.hold();
    expect(await release(t, a)).toBe(true);
    const b = await t.hold();
    expect(b).toBeGreaterThan(a);
    expect(await release(t, a)).toBe(false);
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await release(t, b)).toBe(true);
    expect((await t.state())?.held_for_range ?? false).toBe(false);
  });
  it("a second writer who holds between the first one's judge and release keeps the period held (through the core)", async () => {
    const t = await setup();
    await t.send("3"); await t.w.lock(t.m.id, thisMonth());
    const id = await proposed(t, "4");
    const real = db(); const original = real.rpc.bind(real);
    vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => {
      if (a[0] === "release_range_hold") await original("hold_period_now", { p_metric: t.m.id, p_period: thisMonth(), p_hold: { approval_for: t.ed, note: null } });
      return original(...a);
    }) as never);
    await decide(t, id);
    vi.restoreAllMocks();
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
  });
  it("a period already held by another writer is given back as the first hold found it, not as submitted", async () => {
    const t = await setup();
    await t.send("3");
    const [task] = (await insertSealed("actions", t.w.id, [{ metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara, assignee_id: t.sara, question: "Approve?", kind: "task", purpose: "approval" }], "id")) as { id: number }[];
    await db().from("period_states").upsert({ metric_id: t.m.id, period_start: thisMonth(), state: "approval", approval_step: 1, approval_action_id: task.id, approval_for: t.ed });
    const g = await t.hold(); await t.hold();
    // The second writer's lift is refused: another writer still holds, so nothing is given back yet and nothing counts.
    expect(await release(t, g, "was")).toBe(false);
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
    expect(await release(t, g, "was")).toBe(true);
    const after = await t.state();
    expect({ state: after?.state, step: after?.approval_step, action: after?.approval_action_id, held: after?.held_for_range }).toEqual({ state: "approval", step: 1, action: task.id, held: false });
  });
  it("a task that was closed meanwhile is not given back, and the rejected mark is kept", async () => {
    const t = await setup();
    await t.send("3");
    const [task] = (await insertSealed("actions", t.w.id, [{ metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara, assignee_id: t.sara, question: "Approve?", kind: "task", purpose: "approval" }], "id")) as { id: number }[];
    await db().from("period_states").upsert({ metric_id: t.m.id, period_start: thisMonth(), state: "approval", approval_step: 1, approval_action_id: task.id , approval_for: t.ed });
    const g = await t.hold();
    const { error: shut } = await db().rpc("change_action_status", { p_workspace: t.w.id, p_id: task.id, p_from: "open", p_to: "closed", p_asker: t.sara, p_assignee: t.sara });
    expect(shut).toBeNull();
    expect(await release(t, g, "was")).toBe(true);
    const after = await t.state();
    expect(after?.approval_action_id).toBeNull();
  });
  it("the rejected mark is kept when the hold is lifted", async () => {
    const t = await setup();
    await t.send("3");
    await db().from("period_states").upsert({ metric_id: t.m.id, period_start: thisMonth(), state: "submitted", rejected: true });
    const g = await t.hold();
    expect((await t.state())?.rejected).toBe(false);
    expect(await release(t, g, "was")).toBe(true);
    expect((await t.state())?.rejected).toBe(true);
  });
  it("every hold path takes a generation and every end clears it", async () => {
    const t = await setup();
    await t.send("3");
    const { data: rec } = await db().from("value_recordings").select("id").eq("metric_id", t.m.id).order("id", { ascending: false }).limit(1).single();
    // A hold made by the write step of a new value (no judge) carries a generation too.
    await db().from("period_states").upsert({ metric_id: t.m.id, period_start: thisMonth(), state: "approval", approval_step: 0, held_for_range: true });
    const held = await t.state();
    expect(held?.hold_generation).not.toBeNull();
    // Another state ends it, and the generation goes with it.
    await db().from("period_states").update({ state: "published" }).eq("metric_id", t.m.id).eq("period_start", thisMonth());
    const ended = await t.state();
    expect(ended?.held_for_range).toBe(false);
    expect(ended?.hold_generation).toBeNull();
    expect(ended?.hold_holders).toBeNull();
    expect(rec).toBeTruthy();
  });
});

describe("review fixes of #2640 (the release race)", () => {
  const latestRec = async (t: T) => Number((await db().from("value_recordings").select("id").eq("metric_id", t.m.id).order("id", { ascending: false }).limit(1).single()).data!.id);
  const taskFor = async (t: T) => {
    const [task] = (await insertSealed("actions", t.w.id, [{ metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara, assignee_id: t.sara, question: "Approve?", kind: "task", purpose: "approval", held_recording_id: await latestRec(t), held_value_mark: (await db().rpc("range_value_mark", { p_metric: t.m.id, p_period: thisMonth() })).data }], "id")) as { id: number }[];
    await db().from("period_states").update({ approval_action_id: task.id }).eq("metric_id", t.m.id).eq("period_start", thisMonth());
    return task.id;
  };
  it("a held outside value that is corrected to a fitting one is released and counts", async () => {
    const t = await setup();
    await t.send("9");
    const held = await t.state();
    expect(held?.held_for_range).toBe(true);
    // Held by the write itself, with no writer in flight.
    expect(held?.hold_holders).toBe(0);
    const first = await holdBeforeCorrection(t.w.id, t.m.id, thisMonth(), t.ed);
    await setValue(t.m.id, t.w.id, 4);
    expect(await judgeCorrected(t.w.id, t.m.id, thisMonth(), t.ed, first)).toBe(false);
    expect((await t.state())?.held_for_range ?? false).toBe(false);
    expect(await t.counted()).toBe(1);
  });
  it("a hold ended by another value's approval is taken again by the writer whose own value is outside", async () => {
    const t = await setup();
    await t.send("3");
    const gA = await t.hold(); await t.hold();
    // B's value is outside: B settles, a task is made, and the Approver approves it (published, hold cleared).
    await setValue(t.m.id, t.w.id, 9);
    await db().rpc("settle_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_generation: gA });
    const task = await taskFor(t);
    const { data: answer } = await db().rpc("decide_range_hold", { p_action: task, p_by: t.sara, p_decision: "approve" });
    expect(answer).toBe("approved");
    expect((await t.state())?.held_for_range ?? false).toBe(false);
    // A writes an outside value that still passes its own check, then settles: the period must be held again.
    await setValue(t.m.id, t.w.id, 8);
    await db().rpc("settle_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_generation: gA, p_hold: { approval_for: t.ed, note: null } });
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
  });
  it("two Corrections that race: the one refused as last holder does not publish the other's value without the Workflow", async () => {
    const t = await setup();
    await t.send("3");
    await db().from("period_states").upsert({ metric_id: t.m.id, period_start: thisMonth(), state: "published" });
    const g = await t.hold(); await t.hold();
    const rec = await latestRec(t);
    // A wrote and its judge found it fitting: not the last holder, so the hold stays.
    expect((await db().rpc("release_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_recording: rec, p_generation: g, p_give: "after" })).data).toBe(false);
    // B was refused (the value changed) and is the last holder: it gives back "was".
    expect((await db().rpc("release_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_recording: rec, p_generation: g, p_give: "was" })).data).toBe(true);
    const after = await t.state();
    expect(after?.held_for_range).toBe(false);
    expect(after?.state).toBe("submitted");
  });
});

describe("Undo holds a restored value outside the range in its own step", () => {
  it("nothing counts when the hold afterwards fails", async () => {
    const t = await setup();
    await setAllowedRange(t.w.actor(t.sara), t.m.id, { min: 1, max: 10 });
    await t.send("8"); await t.send("3");
    await setAllowedRange(t.w.actor(t.sara), t.m.id, { min: 1, max: 5 });
    const real = db(); const original = real.rpc.bind(real);
    vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => a[0] === "hold_period_now" ? { data: null, error: { message: "injected" } } : original(...a)) as never);
    await expect(undoValue(t.w.actor(t.ed, "member"), { metric: t.m.slug, period: thisMonth() })).rejects.toThrow();
    vi.restoreAllMocks();
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
  });
  it("a restored value that fits is still released as before", async () => {
    const t = await setup();
    await t.send("4"); await t.send("3");
    await undoValue(t.w.actor(t.ed, "member"), { metric: t.m.slug, period: thisMonth() });
    expect((await t.state())?.held_for_range ?? false).toBe(false);
    expect(await t.counted()).toBe(1);
  });
});

describe("a refused lift gives the task and the step back", () => {
  it("puts the period back in its Approval, with its step, task and Approver", async () => {
    const t = await setup();
    await t.send("3");
    const [task] = (await insertSealed("actions", t.w.id, [{ metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara, assignee_id: t.sara, question: "Approve?", kind: "task", purpose: "approval" }], "id")) as { id: number }[];
    await db().from("period_states").upsert({ metric_id: t.m.id, period_start: thisMonth(), state: "approval", approval_step: 1, approval_action_id: task.id, approval_for: t.ed });
    const before = await t.state();
    const first = await holdBeforeCorrection(t.w.id, t.m.id, thisMonth(), t.ed);
    expect((await t.state())?.approval_action_id).toBeNull();
    await releaseAfterRefusedCorrection(t.w.id, t.m.id, thisMonth(), t.ed, first);
    const after = await t.state();
    expect(after?.held_for_range).toBe(false);
    expect({ state: after?.state, step: after?.approval_step, action: after?.approval_action_id, for: after?.approval_for }).toEqual({ state: "approval", step: 1, action: task.id, for: before?.approval_for });
  });
});

describe("a Metric without a range is untouched", () => {
  it("holds nothing, takes no generation, and an Undo and a Correction behave as before", async () => {
    const t = await setup(null);
    await t.send("4"); await t.send("3");
    const before = await t.state();
    expect(await holdBeforeCorrection(t.w.id, t.m.id, thisMonth(), t.ed)).toBeNull();
    expect(await t.state()).toEqual(before);
    await undoValue(t.w.actor(t.ed, "member"), { metric: t.m.slug, period: thisMonth() });
    const after = await t.state();
    expect(after?.held_for_range ?? false).toBe(false);
    expect(after?.hold_generation ?? null).toBeNull();
    expect(await t.counted()).toBe(1);
  });
});

describe("an approval is tied to the value, and a Lock is never overwritten (#2642)", () => {
  const openTask = async (t: T) => Number((await db().from("actions").select("id").eq("metric_id", t.m.id).eq("status", "open").not("held_recording_id", "is", null).single()).data!.id);
  it("A holds, B writes 9 and settles, B's task is made, A writes 8: approving '9' publishes nothing", async () => {
    const t = await setup();
    await t.send("3");
    const g = await t.hold();
    await setValue(t.m.id, t.w.id, 9);
    await db().rpc("settle_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_generation: g, p_hold: { approval_for: t.ed, note: null } });
    expect(await settleRangeTask(t.w.id, t.m.id, thisMonth(), 9, t.ed, null)).not.toBeNull();
    const id = await openTask(t);
    // A writes 8 into the same recording and never settles (it failed, or the process died).
    await setValue(t.m.id, t.w.id, 8);
    const { data: answer } = await db().rpc("decide_range_hold", { p_action: id, p_by: t.sara, p_decision: "approve" });
    expect(answer).toBe("changed");
    const a = { id, metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara };
    await expect(decideRangeTask(t.w.id, a, t.sara, "approve", "", { sender: t.ed, enteredBy: null })).rejects.toThrow(/value changed/);
    const after = await t.state();
    expect(after?.state).toBe("approval");
    expect(after?.held_for_range).toBe(true);
    expect(after?.outside_approved_by).toBeNull();
    expect(await t.counted()).toBe(0);
  });
  it("a task with no mark can never be decided, and one made for the value now there can", async () => {
    const t = await setup();
    await t.send("9");
    const id = await openTask(t);
    await db().from("actions").update({ held_value_mark: null }).eq("id", id);
    expect((await db().rpc("decide_range_hold", { p_action: id, p_by: t.sara, p_decision: "approve" })).data).toBe("changed");
    await db().from("actions").update({ held_value_mark: (await db().rpc("range_value_mark", { p_metric: t.m.id, p_period: thisMonth() })).data }).eq("id", id);
    expect((await db().rpc("decide_range_hold", { p_action: id, p_by: t.sara, p_decision: "approve" })).data).toBe("approved");
  });
  it("a new task is made for the new value when the old one was made at another mark", async () => {
    const t = await setup();
    await t.send("9");
    const first = await openTask(t);
    await setValue(t.m.id, t.w.id, 8);
    const made = await settleRangeTask(t.w.id, t.m.id, thisMonth(), 9, t.ed, null);
    expect(made).not.toBe(first);
    expect((await db().from("actions").select("status").eq("id", first).single()).data!.status).not.toBe("open");
    expect((await db().rpc("decide_range_hold", { p_action: made, p_by: t.sara, p_decision: "approve" })).data).toBe("approved");
  });
  const mark = async (t: T) => (await db().rpc("range_value_mark", { p_metric: t.m.id, p_period: thisMonth() })).data as string;
  const decideOld = async (t: T, id: number) => (await db().rpc("decide_range_hold", { p_action: id, p_by: t.sara, p_decision: "approve" })).data;
  it("9, then 8, then 9 again: the mark moved, so the old approval is not reused", async () => {
    const t = await setup();
    await t.send("9");
    const id = await openTask(t);
    const first = await mark(t);
    await setValue(t.m.id, t.w.id, 8);
    await setValue(t.m.id, t.w.id, 9);
    expect(await mark(t)).not.toBe(first);
    expect(await decideOld(t, id)).toBe("changed");
  });
  it("a value only added beside the others (keep every value, a Correction beside) moves the mark", async () => {
    const t = await setup();
    await t.send("9");
    const id = await openTask(t);
    const before = await mark(t);
    await addCorrectedValue({ workspaceId: t.w.id, metricId: t.m.id, period: thisMonth() }, 8, t.ed, false);
    expect(await mark(t)).not.toBe(before);
    expect(await decideOld(t, id)).toBe("changed");
    // The mark of the history alone did not move here: it is the added row that moved it.
    expect((await mark(t)).split(":")[0]).toBe(before.split(":")[0]);
  });
  it("settling after the period was released by a fitting value, or Locked, makes no task and sends no message", async () => {
    const t = await setup();
    await t.send("9");
    const id = await openTask(t);
    // Any settle that went on would close this task for the new number and make another: it must stay the only one, untouched.
    const tasks = async () => (await db().from("actions").select("id, held_value_mark").eq("metric_id", t.m.id).eq("status", "open").not("held_recording_id", "is", null)).data!.map((r) => `${r.id}:${r.held_value_mark}`).join();
    const untouched = await tasks();
    // A fitting value releases the period between "changed" and the settle.
    await setValue(t.m.id, t.w.id, 3);
    await db().from("period_states").update({ state: "published", held_for_range: false, approval_action_id: null }).eq("metric_id", t.m.id).eq("period_start", thisMonth());
    expect(await settleRangeTask(t.w.id, t.m.id, thisMonth(), 3, t.ed, null)).toBeNull();
    expect(await tasks()).toBe(untouched);
    // An Owner's Lock between them: the same.
    await setValue(t.m.id, t.w.id, 9);
    await db().from("period_states").update({ state: "locked", held_for_range: false }).eq("metric_id", t.m.id).eq("period_start", thisMonth());
    expect(await settleRangeTask(t.w.id, t.m.id, thisMonth(), 9, t.ed, null)).toBeNull();
    expect(await tasks()).toBe(untouched);
  });
  it("deciding a changed task makes it again for the new number; a task with no mark is made again too", async () => {
    const t = await setup();
    await t.send("9");
    const first = await openTask(t);
    await addCorrectedValue({ workspaceId: t.w.id, metricId: t.m.id, period: thisMonth() }, 8, t.ed, false);
    const a = { id: first, metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara };
    await expect(decideRangeTask(t.w.id, a, t.sara, "approve", "", { sender: t.ed, enteredBy: null })).rejects.toThrow(/value changed/);
    const second = await openTask(t);
    expect(second).not.toBe(first);
    const [row] = (await openRows("actions", t.w.id, [(await db().from("actions").select("*").eq("id", second).single()).data!])) as { question: string }[];
    expect(row.question).toMatch(/: 8,|: 8 /);
    // An old task from before the marks (none stored) is made again the same way.
    await db().from("actions").update({ held_value_mark: null }).eq("id", second);
    const b = { id: second, metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara };
    await expect(decideRangeTask(t.w.id, b, t.sara, "approve", "", { sender: t.ed, enteredBy: null })).rejects.toThrow(/value changed/);
    const third = await openTask(t);
    expect(third).not.toBe(second);
    expect(await decideOld(t, third)).toBe("approved");
  });
  it("a Lock that lands between a Correction's write and its settle is kept by the stale judge's re-hold", async () => {
    const t = await setup();
    await t.send("3");
    const g = await t.hold();
    await setValue(t.m.id, t.w.id, 9);
    // The Lock lands after the hold (setLock checks the state and sets it in two steps).
    await db().from("period_states").update({ state: "locked" }).eq("metric_id", t.m.id).eq("period_start", thisMonth());
    expect((await t.state())?.state).toBe("locked");
    const { error } = await db().rpc("settle_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_generation: g, p_hold: { approval_for: t.ed, note: null } });
    expect(error).toBeNull();
    const after = await t.state();
    expect(after?.state).toBe("locked");
    expect(after?.held_for_range).toBe(false);
  });
});
