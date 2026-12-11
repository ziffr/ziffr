// Allowed range, spec 0107 (ticket #2640): the release race, Undo held inside its own step, and a refused lift giving the
// period its task back. Each test fails without the gate it names. DB test: needs the local database.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { periodStart, JANUARY } from "./periods";
import { holdBeforeCorrection, releaseAfterRefusedCorrection } from "./range-hold";
import { insertSealed } from "./sealed-columns";
import { decideCorrection, submitValue, submissionEffects, type SubmissionEffects } from "./submissions";
import { undoValue } from "./undo-value";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations } from "./workspace-data";

const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const c of cleanups.splice(0)) await c(); });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);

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

describe("the release race: an older judgement cannot release a newer hold", () => {
  it("the database releases only the hold it was given", async () => {
    const t = await setup();
    await t.send("3");
    const { data: rec } = await db().from("value_recordings").select("id").eq("metric_id", t.m.id).order("id", { ascending: false }).limit(1).single();
    const a = await t.hold(); const b = await t.hold();
    expect(b).toBeGreaterThan(a);
    const release = (gen: number) => db().rpc("release_range_hold", { p_metric: t.m.id, p_period: thisMonth(), p_recording: rec!.id, p_generation: gen, p_state: "submitted", p_so_far: false, p_rejected: false });
    expect((await release(a)).data).toBe(false);
    expect((await t.state())?.held_for_range).toBe(true);
    expect((await release(b)).data).toBe(true);
    expect((await t.state())?.held_for_range).toBe(false);
  });
  it("a second writer who holds between the first one's judge and release keeps the period held", async () => {
    const t = await setup();
    await t.send("3"); await t.w.lock(t.m.id, thisMonth());
    const id = await proposed(t, "4");
    const real = db(); const original = real.rpc.bind(real);
    // Writer B takes the hold at the very moment writer A is about to release (A's value fits; B's will not).
    vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => {
      if (a[0] === "release_range_hold") await original("hold_period_now", { p_metric: t.m.id, p_period: thisMonth(), p_hold: { approval_for: t.ed, note: null } });
      return original(...a);
    }) as never);
    await decide(t, id);
    vi.restoreAllMocks();
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
  });
  it("a value outside the range holds the period again before its task is settled", async () => {
    const t = await setup();
    await t.send("3"); await t.w.lock(t.m.id, thisMonth());
    const id = await proposed(t, "9");
    const real = db(); const original = real.rpc.bind(real);
    const generations: unknown[] = [];
    vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => { const r = await original(...a); if (a[0] === "hold_period_now") generations.push(r.data); return r; }) as never);
    await decide(t, id);
    vi.restoreAllMocks();
    expect(generations.length).toBe(2);
    expect((await t.state())?.hold_generation).toBe(generations[1]);
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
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
