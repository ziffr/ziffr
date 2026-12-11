// Every way a number gets in meets the Allowed range, not only the first one (GLOSSARY: Allowed range, Correction, Undo,
// Import; spec 0107, ticket #2581 and the follow-ups #2618), against the real database. For each way: a value outside the
// range waits for approval and is left out of every number, a value inside is recorded as before. The exception is stated:
// a Workspace restore writes back what that Workspace exported (workspace-import.ts) and is not checked.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { recordPastedValues } from "./paste-values";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { decideRangeTask, recheckWorkspaceHeld, restoreHold } from "./range-hold";
import { sealRow } from "./sealed-columns";
import { submitObservations } from "./api-submissions";
import { decideCorrection, submitValue, submissionEffects, type SubmissionEffects } from "./submissions";
import { undoValue } from "./undo-value";
import { share } from "./sharing";
import { actorForSecret } from "./access-keys";
import type { FeedActor } from "./actor";
import { workspace } from "./test/db-fixtures";
import { getLatestObservations } from "./workspace-data";

const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const c of cleanups.splice(0)) await c(); });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
const ago = (n: number) => shiftPeriod(thisMonth(), "month", -n);

async function setup(range: { min: number; max: number } | null = { min: 1, max: 5 }) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month", sources: ["web_form", "api"] });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  const code = await w.token(m.id, ed);
  if (range) await setAllowedRange(w.actor(sara), m.id, range);
  const send = (text: string) => submitValue({ source: "web_form", sender: code, text }, quiet());
  const state = async () => (await db().from("period_states").select("*").eq("metric_id", m.id).eq("period_start", thisMonth()).maybeSingle()).data;
  const tasks = async () => (await db().from("actions").select("id, held_recording_id, question").eq("metric_id", m.id).not("held_recording_id", "is", null).eq("status", "open")).data ?? [];
  const counted = async () => (await getLatestObservations(w.id, { metricIds: [m.id] })).length;
  return { w, sara, ed, m, code, send, state, tasks, counted };
}

describe("a Correction meets the range", () => {
  async function corrected(first: string, late: string) {
    const t = await setup();
    await t.send(first);
    await t.w.lock(t.m.id, thisMonth());
    const fx = { notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue };
    await submitValue({ source: "web_form", sender: t.code, text: late }, fx);
    const actionId = (fx.notifyCorrection.mock.calls[0] as unknown as [{ actionId: number }])[0].actionId;
    const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", actionId).single();
    await decideCorrection(t.w.actor(t.sara), msg!.id, true, { notifyDecision: async () => {}, afterValue: async () => [] });
    return t;
  }
  it("holds a corrected value outside the range, leaves it out of every number and asks someone", async () => {
    const { state, tasks, counted } = await corrected("3", "9");
    expect((await state())?.state).toBe("approval");
    expect((await state())?.held_for_range).toBe(true);
    expect(await counted()).toBe(0);
    expect((await tasks()).length).toBe(1);
  });
  it("publishes nothing extra for a corrected value inside the range", async () => {
    const { state, tasks, counted } = await corrected("3", "4");
    expect((await state())?.held_for_range ?? false).toBe(false);
    expect((await state())?.state).not.toBe("approval");
    expect(await counted()).toBe(1);
    expect((await tasks()).length).toBe(0);
  });
});

describe("a Correction is held before it is written", () => {
  async function proposed(t: Awaited<ReturnType<typeof setup>>, late: string) {
    const fx = { notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue };
    await submitValue({ source: "web_form", sender: t.code, text: late }, fx);
    const actionId = (fx.notifyCorrection.mock.calls[0] as unknown as [{ actionId: number }])[0].actionId;
    const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", actionId).single();
    return msg!.id as number;
  }
  const decide = (t: Awaited<ReturnType<typeof setup>>, id: number) => decideCorrection(t.w.actor(t.sara), id, true, { notifyDecision: async () => {}, afterValue: async () => [] });
  it("refuses the Correction, and counts nothing new, when the hold cannot be taken", async () => {
    const t = await setup();
    await t.send("3"); await t.w.lock(t.m.id, thisMonth());
    const id = await proposed(t, "9");
    const real = db(); const original = real.rpc.bind(real);
    vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => a[0] === "hold_period_now" ? { data: null, error: { message: "injected" } } : original(...a)) as never);
    await expect(decide(t, id)).rejects.toThrow();
    vi.restoreAllMocks();
    expect((await db().from("thread_messages").select("correction_status").eq("id", id).single()).data?.correction_status).toBe("proposed");
    expect(await t.counted()).toBe(1);
    expect((await t.state())?.held_for_range ?? false).toBe(false);
  });
  it("leaves the period held, counting nothing, when judging the written value fails", async () => {
    const t = await setup();
    await t.send("3"); await t.w.lock(t.m.id, thisMonth());
    const id = await proposed(t, "9");
    const real = db(); const original = real.rpc.bind(real); const from = real.from.bind(real);
    let armed = false;
    const broken: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "injected" } }) : () => broken) });
    vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => { const r = await original(...a); if (a[0] === "hold_period_now") armed = true; return r; }) as never);
    vi.spyOn(real, "from").mockImplementation(((table: string) => (armed && table === "value_recordings" ? broken : from(table as never))) as never);
    await expect(decide(t, id)).rejects.toThrow();
    vi.restoreAllMocks();
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
  });
  it("takes the period away from the old task at once: an approval of the old number is refused", async () => {
    const t = await setup();
    await t.send("3"); await t.w.lock(t.m.id, thisMonth());
    await decide(t, await proposed(t, "9"));
    const [first] = await t.tasks();
    expect((await t.state())?.approval_action_id).toBe(first.id);
    // What the hold before a second Correction does, before anything is written: the task is no longer the one awaited.
    await db().rpc("hold_period_now", { p_metric: t.m.id, p_period: thisMonth(), p_hold: { approval_for: t.ed, note: null } });
    expect((await t.state())?.approval_action_id).toBeNull();
    await expect(decideRangeTask(t.w.id, { id: first.id, metric_id: t.m.id, period_start: thisMonth(), asker_id: t.sara }, t.sara, "approve", "", { sender: t.ed, enteredBy: null })).rejects.toThrow();
    expect((await t.state())?.held_for_range).toBe(true);
    expect(await t.counted()).toBe(0);
  });
  it("changes nothing for a Metric without a range: submitted, counted, no task", async () => {
    const t = await setup(null);
    await t.send("3"); await t.w.lock(t.m.id, thisMonth());
    await decide(t, await proposed(t, "9"));
    expect((await t.state())?.state).toBe("submitted");
    expect((await t.state())?.held_for_range ?? false).toBe(false);
    expect(await t.counted()).toBe(1);
    expect((await t.tasks()).length).toBe(0);
  });
});

describe("Undo meets the range", () => {
  it("publishes a restored value that fits, with no Workflow", async () => {
    const { w, ed, m, send, state, counted } = await setup();
    await send("4"); await send("3");
    await undoValue(w.actor(ed, "member"), { metric: m.slug, period: thisMonth() });
    expect((await state())?.held_for_range ?? false).toBe(false);
    expect((await state())?.state ?? "published").toBe("published");
    expect(await counted()).toBe(1);
  });
  it("fails closed when the recordings cannot be read: it says so and never passes the value on", async () => {
    const { w, sara, ed, m, send, state, counted } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 10 });
    await send("8"); await send("3");
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    const real = db(); const original = real.rpc.bind(real); const from = real.from.bind(real);
    let after = false;
    vi.spyOn(real, "rpc").mockImplementation((async (...a: Parameters<typeof original>) => { const r = await original(...a); if (a[0] === "undo_value") after = true; return r; }) as never);
    vi.spyOn(real, "from").mockImplementation(((table: string) => {
      if (after && table === "value_recordings") { after = false; return { select: () => ({ eq: () => ({ eq: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: "injected" } }) }) }) }) }) }) } as never; }
      return from(table as never);
    }) as never);
    await expect(undoValue(w.actor(ed, "member"), { metric: m.slug, period: thisMonth() })).rejects.toThrow(/could not be checked/);
    vi.restoreAllMocks();
    // The restored value (8) lies outside the range now: it waits and counts in nothing.
    expect((await state())?.held_for_range).toBe(true);
    expect(await counted()).toBe(0);
  });
});

describe("an Import meets the range", () => {
  it("a Feed holds the values outside the range and records the rest, with a status for each", async () => {
    const t = await setup();
    const { id: feedId } = await createFeed(t.w.actor(t.sara), "CRM");
    await addFeedToMetric(t.w.actor(t.sara), t.m.id, feedId);
    const { secret } = await createFeedKey(t.w.actor(t.sara), feedId, { name: "Nightly", expiresOn: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) });
    const feed = (await actorForSecret(secret)) as FeedActor;
    const results = await submitFeedObservations(feed, [{ metric: t.m.slug, period: ago(2), value: 3 }, { metric: t.m.slug, period: ago(3), value: 9 }], quiet());
    expect(results.map((r) => r.status)).toEqual(["recorded", "awaiting_approval"]);
    const held = (await db().from("period_states").select("period_start, held_for_range").eq("metric_id", t.m.id).eq("held_for_range", true)).data!;
    expect(held.map((h) => h.period_start)).toEqual([ago(3)]);
    expect((await t.tasks()).length).toBe(1);
  });
  it("a paste as history holds the value outside the range", async () => {
    const t = await setup(); await t.w.token(t.m.id, t.sara);
    const r = await recordPastedValues(t.w.actor(t.sara), { text: `Satisfaction\t${ago(2).slice(0, 7)}\t9\nSatisfaction\t${ago(3).slice(0, 7)}\t2` }, quiet());
    expect(JSON.stringify(r)).toContain("recorded");
    const held = (await db().from("period_states").select("period_start").eq("metric_id", t.m.id).eq("held_for_range", true)).data!;
    expect(held.map((h) => h.period_start)).toEqual([ago(2)]);
  });
  it("the API batch tells a held value awaiting_approval and a fitting one recorded", async () => {
    const t = await setup(); await t.w.token(t.m.id, t.sara);
    const out = await submitObservations(t.w.actor(t.sara), [{ metric: t.m.slug, value: 9, period: ago(2) }, { metric: t.m.slug, value: 4, period: ago(3) }], quiet());
    expect(out.results.map((r) => r.status)).toEqual(["awaiting_approval", "recorded"]);
  });
});

describe("follow-ups of #2618", () => {
  it("a Workflow that waits with no task, with a note, is not taken for a failed hand-back", async () => {
    const { w, m, send, state } = await setup();
    await send("9");
    const before = await state();
    // As the Workflow writes it when nobody can approve: waiting, not held for the range, a note, no task.
    const note = await sealRow("period_states", w.id, { metric_id: m.id, period_start: thisMonth(), note: "Waits for Approval: add an Approver." });
    await db().from("period_states").update({ held_for_range: false, approval_action_id: null, approval_step: null, note: note.note }).eq("metric_id", m.id).eq("period_start", thisMonth());
    await restoreHold(w.id, m.id, thisMonth(), before?.approval_for ?? null, null, 9);
    expect((await state())?.held_for_range).toBe(false);
    // No second task went out for it.
    expect((await db().from("actions").select("id").eq("metric_id", m.id).not("held_recording_id", "is", null)).data!.length).toBe(1);
  });
  it("the recheck skips a period that has a task and gives the others theirs", async () => {
    const t = await setup();
    await t.send("9");
    expect(await recheckWorkspaceHeld(t.w.id)).toBe(0);
    expect((await t.tasks()).length).toBe(1);
  });
});
