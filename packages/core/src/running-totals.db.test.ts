// A running total becomes final after its Due Date (spec 0077; GLOSSARY: In-period Aggregation, Due Date): nothing is checked,
// asked, published or locked before; the first Workflow run after it takes the total onward, and Close the period
// finishes an ended one sooner.
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, format, parseISO } from "date-fns";
// Imported first: "./access" imports the engine in a circle, and an engine loaded from inside the mock below would
// hold the real module, so that the hook never ran.
import "./workflow-engine";
import { createAlert } from "./alerts";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects } from "./submissions";
import { periodsToJudgeAgain } from "./undo-recheck";
import { undoValue, UNDO_REFUSALS } from "./undo-value";
import { approve, closePeriod, getState, onValue, runWorkflows } from "./workflow-engine";
import { dueDate } from "./workflow-rules";
import { createWebhook } from "./webhooks";
import { lockPeriod, saveWorkflow, setMetricWorkflow } from "./workflows";
import { opened, workspace } from "./test/db-fixtures";
import type { WorkflowConfig, WorkflowStep } from "./types";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
// A moment inside a Workflow step at which a test may act: it runs once, then the real function does.
const at = vi.hoisted(() => ({ lookingForApprovers: null as null | (() => Promise<unknown>) }));
vi.mock("./access", async (original) => {
  const real = await original<typeof import("./access")>();
  return { ...real, visibleMetricIds: async (...args: Parameters<typeof real.visibleMetricIds>) => { const act = at.lookingForApprovers; at.lookingForApprovers = null; await act?.(); return real.visibleMetricIds(...args); } };
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { at.lookingForApprovers = null; for (const c of cleanups.splice(0)) await c(); vi.unstubAllEnvs(); });

/** The month running now in these Workspaces (time zone UTC), and the one before it. */
const running = () => periodStart(new Date().toISOString().slice(0, 10), "month", JANUARY);
const ended = () => shiftPeriod(running(), "month", -1);
const nextDay = (day: string) => format(addDays(parseISO(day), 1), "yyyy-MM-dd");

const publish: WorkflowStep = { type: "publish", lock: true };
const checked = (ben: string): WorkflowStep[] => [{ type: "check", changePct: 50, outsideTarget: false }, { type: "approve", approvers: [ben], values: "unusual" }, publish];

/** Sara owns a Metric that adds up all values, and its Workflow; Ann submits and Ben may approve. */
async function setup(steps: (ben: string) => WorkflowStep[] = () => [publish]) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member"); const ben = await w.person("member");
  const config: WorkflowConfig = { dueWorkingDays: 3, steps: steps(ben), lockSummary: true };
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", config);
  const m = await w.metric(sara, { name: "Orders", submission_rule: "add", workflow_id: workflowId });
  await w.token(m.id, ann);
  const stored = async (period: string) => (await db().from("period_states").select("state, so_far").eq("metric_id", m.id).eq("period_start", period).maybeSingle()).data;
  const summaries = async () => (await opened("deliveries", w.id, (await db().from("deliveries").select("id, kind, subject").eq("workspace_id", w.id).eq("recipient_id", sara).eq("kind", "notice")).data, { dropId: true })).filter((d) => String(d.subject).endsWith("is locked"));
  const tasks = async () => (await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data!.length;
  /** The period's total becomes `total`, as a value arriving on a day. */
  const arrive = async (period: string, total: number, asOf?: string) => {
    const { data } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", period).maybeSingle();
    if (data) await db().from("observations").update({ value: total }).eq("id", data.id);
    else await w.value(m.id, period, total, ann);
    return onValue(m.id, period, ann, asOf ? { asOf } : {});
  };
  return { w, sara, ann, ben, workflowId, m, stored, summaries, tasks, arrive, due: (period: string) => dueDate(period, "month", config) };
}

const soFar = { state: "submitted", so_far: true };
const locked = { state: "locked", so_far: false };
const waiting = { state: "approval", so_far: false };

describe("a running total with a locking Publish step", () => {
  it("is not published or locked by its first value, and takes the next", async () => {
    const { stored, summaries, arrive } = await setup();
    expect(await arrive(running(), 1)).toEqual([expect.stringContaining("added to the total so far")]);
    expect(await stored(running())).toEqual(soFar);
    await arrive(running(), 3);
    expect(await stored(running())).toEqual(soFar);
    expect(await summaries()).toEqual([]);
  });

  it("locks at the first run after its Due Date, not on it", async () => {
    const { w, sara, stored, summaries, arrive, due } = await setup();
    await arrive(running(), 1);
    await runWorkflows(w.id, due(running()), sara);
    expect(await stored(running())).toEqual(soFar);
    await runWorkflows(w.id, nextDay(due(running())), sara);
    expect(await stored(running())).toEqual(locked);
    expect(await summaries()).toHaveLength(1);
  });

  it("cannot be locked by hand before it is final", async () => {
    const { w, sara, m, arrive } = await setup();
    await arrive(ended(), 1, running());
    await expect(lockPeriod(w.actor(sara), m.id, ended(), true)).rejects.toThrow("not final yet");
  });

  it("counts as it is once the Metric has no Workflow", async () => {
    const { w, sara, m, stored, arrive } = await setup();
    await arrive(running(), 1);
    await setMetricWorkflow(w.actor(sara), m.id, null);
    expect(await stored(running())).toEqual({ state: "published", so_far: false });
  });
});

describe("a running total with a check step", () => {
  it("is not compared with the whole period before until it is final", async () => {
    const { w, sara, ann, m, stored, tasks, arrive, due } = await setup(checked);
    await w.value(m.id, ended(), 100, ann);
    await arrive(running(), 1);
    expect(await stored(running())).toEqual(soFar);
    expect(await tasks()).toBe(0);
    await arrive(running(), 900);
    await runWorkflows(w.id, nextDay(due(running())), sara);
    expect(await stored(running())).toEqual(waiting);
    expect(await tasks()).toBe(1);
  });
});

describe("Close the period before the Due Date", () => {
  it("checks the total, publishes and locks it", async () => {
    const { w, sara, ann, m, workflowId, stored, summaries, arrive } = await setup(checked);
    await w.value(m.id, shiftPeriod(ended(), "month", -1), 100, ann);
    await arrive(ended(), 110, running());
    expect(await stored(ended())).toEqual(soFar);
    expect(await closePeriod(w.id, workflowId, running(), sara)).toBe(1);
    expect(await stored(ended())).toEqual(locked);
    expect(await summaries()).toHaveLength(1);
  });

  it("leaves an unusual total waiting for Approval, not locked", async () => {
    const { w, sara, ann, m, workflowId, stored, summaries, tasks, arrive } = await setup(checked);
    await w.value(m.id, shiftPeriod(ended(), "month", -1), 100, ann);
    await arrive(ended(), 900, running());
    expect(await closePeriod(w.id, workflowId, running(), sara)).toBe(0);
    expect(await stored(ended())).toEqual(waiting);
    expect(await tasks()).toBe(1);
    expect(await summaries()).toEqual([]);
  });
});

describe("Undo of a value added to a running total", () => {
  /** Ann adds `values` to one period's total, as values arriving on the day `asOf` (today without it). */
  async function added({ steps, period = running(), values = [5, 2], asOf, asked }: { steps?: (ben: string) => WorkflowStep[]; period?: string; values?: number[]; asOf?: (due: string) => string; asked?: boolean } = {}) {
    const x = await setup(steps);
    await x.w.share(x.m.id, x.ann);
    if (asked) expect((await db().from("period_states").insert({ workspace_id: x.w.id, metric_id: x.m.id, period_start: period, state: "asked" })).error).toBeNull();
    const ann = x.w.actor(x.ann, "member");
    const afterValue: typeof submissionEffects.afterValue = (metricId, p, submitterId, opts) => onValue(metricId, p, submitterId, { ...opts, ...(asOf ? { asOf: asOf(x.due(p)) } : {}) });
    for (const value of values) expect(await submitObservation(ann, x.m.slug, { value, period }, { notifyCorrection: vi.fn(async () => {}), afterValue })).toMatchObject({ ok: true });
    return { ...x, period, undo: () => undoValue(ann, { metric: x.m.slug, period }) };
  }
  const every = (ben: string, lock = true): WorkflowStep[] => [{ type: "approve", approvers: [ben], values: "every" }, { type: "publish", lock }];

  it("leaves the total before it running", async () => {
    const { stored, undo } = await added();
    expect(await undo()).toMatchObject({ empty: false, value: 5 });
    expect(await stored(running())).toEqual(soFar);
  });

  it("has the Workflow look again where the total is no longer running, so it is not left waiting", async () => {
    const { m, stored, undo } = await added();
    // As after a run that took the total onward.
    await db().from("period_states").update({ state: "published", so_far: false }).eq("metric_id", m.id).eq("period_start", running());
    expect(await undo()).toMatchObject({ value: 5 });
    expect((await stored(running()))?.state).toBe("published");
  });

  it("leaves a total whose Due Date is over to the next run, which takes it onward once", async () => {
    // A period whose Due Date is over by today, with values that arrived while it still ran and no run since.
    const { w, sara, m, period, stored, tasks, summaries, due, undo } = await added({ steps: every, period: shiftPeriod(ended(), "month", -1), asOf: (day) => day });
    expect(await undo()).toMatchObject({ empty: false });
    expect(await stored(period)).toEqual(soFar);
    expect(await tasks()).toBe(0);
    expect(await summaries()).toEqual([]);
    // Not one of the periods a run judges again after an Undo, however long ago that was.
    await db().from("period_states").update({ updated_at: new Date(Date.now() - 3600_000).toISOString() }).eq("metric_id", m.id);
    expect(await periodsToJudgeAgain(w.id, [m.id])).toEqual([]);
    await runWorkflows(w.id, nextDay(due(period)), sara);
    expect(await stored(period)).toEqual(waiting);
    expect(await tasks()).toBe(1);
    await runWorkflows(w.id, nextDay(due(period)), sara);
    expect(await tasks()).toBe(1);
  });

  it("asks again for a total the Undo has emptied", async () => {
    const { w, sara, period, stored, tasks, due, undo } = await added({ values: [5] });
    expect(await undo()).toMatchObject({ empty: true });
    expect(await stored(period)).toBeNull();
    await runWorkflows(w.id, nextDay(due(period)), sara);
    expect(await stored(period)).toEqual({ state: "asked", so_far: false });
    expect(await tasks()).toBe(0);
  });

  it("leaves no total behind where it empties a period that was asked for", async () => {
    const { period, stored, undo } = await added({ values: [5], asked: true });
    expect(await stored(period)).toEqual(soFar);
    expect(await undo()).toMatchObject({ empty: true });
    expect(await stored(period)).toEqual({ state: "asked", so_far: false });
  });

  it("is finished by one of two runs at the same moment", async () => {
    const x = await added();
    const { w, sara, m, period, stored, due, tasks } = x;
    // Ann is the only Approver, so who else may approve is looked up before anything is written. With another Approver
    // named, nothing is looked up and the second run would never start.
    await saveWorkflow(w.actor(sara), x.workflowId, "Close", { dueWorkingDays: 3, lockSummary: true, steps: every(x.ann) });
    const day = nextDay(due(period));
    const claim = async () => (await db().from("period_states").select("finishing_since").eq("metric_id", m.id).eq("period_start", period).single()).data!.finishing_since as string | null;
    let held: string | null = null;
    // The second run starts while the first, holding the total, looks up who may approve it.
    const second = async () => {
      held = await claim();
      if (held === null) at.lookingForApprovers = second;
      else await runWorkflows(w.id, day, sara);
    };
    at.lookingForApprovers = second;
    await runWorkflows(w.id, day, sara);
    expect(held).not.toBeNull();
    expect(await stored(period)).toEqual(waiting);
    // Not one Approval asked twice, of which one is closed again.
    expect((await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval")).data).toHaveLength(1);
    expect(await tasks()).toBe(1);
    expect(await claim()).toBeNull();
  });

  it("leaves a claimed total alone until the claim is long over", async () => {
    const { w, sara, m, period, stored, due, tasks } = await added({ steps: every });
    const day = nextDay(due(period));
    const claim = async (minutesAgo: number) => { await db().from("period_states").update({ finishing_since: new Date(Date.now() - minutesAgo * 60_000).toISOString() }).eq("metric_id", m.id).eq("period_start", period); };
    await claim(1);
    await runWorkflows(w.id, day, sara);
    expect(await stored(period)).toEqual(soFar);
    expect(await tasks()).toBe(0);
    // As left by a run that stopped before it was done.
    await claim(10);
    await runWorkflows(w.id, day, sara);
    expect(await stored(period)).toEqual(waiting);
    expect(await tasks()).toBe(1);
  });

  it("writes no task for a total undone while it is being finished", async () => {
    const x = await added();
    // Ann is the only Approver, so who else may approve is looked up before anything is written.
    await saveWorkflow(x.w.actor(x.sara), x.workflowId, "Close", { dueWorkingDays: 3, lockSummary: true, steps: every(x.ann) });
    const day = nextDay(x.due(x.period));
    at.lookingForApprovers = () => x.undo();
    await onValue(x.m.id, x.period, x.ann, { asOf: day });
    expect(at.lookingForApprovers).toBeNull();
    expect(await x.stored(x.period)).toEqual(soFar);
    expect(await x.tasks()).toBe(0);
    await runWorkflows(x.w.id, day, x.sara);
    expect(await x.stored(x.period)).toEqual(waiting);
    expect(await x.tasks()).toBe(1);
  });

  it("is refused once the total is final and locked", async () => {
    const { w, sara, period, stored, due, undo } = await added();
    await runWorkflows(w.id, nextDay(due(period)), sara);
    expect(await stored(period)).toEqual(locked);
    await expect(undo()).rejects.toThrow(UNDO_REFUSALS.locked);
  });

  it("is refused once someone else has approved the final total", async () => {
    const { w, sara, ben, m, period, stored, due, undo } = await added({ steps: (b) => every(b, false) });
    await runWorkflows(w.id, nextDay(due(period)), sara);
    await approve(w.id, (await getState(m.id, period))!.approval_action_id!, ben);
    expect((await stored(period))?.state).toBe("published");
    await expect(undo()).rejects.toThrow(UNDO_REFUSALS.approved);
  });
});

/** A running total of 5 and a Workflow, with Cat and Dan as members who see the Metric and approve nothing. */
async function seenBy(steps?: (ben: string) => WorkflowStep[]) {
  const x = await setup(steps);
  const cat = await x.w.person("member"); const dan = await x.w.person("member");
  for (const person of [x.ben, cat, dan]) await x.w.share(x.m.id, person);
  const told = async (person: string) => (await db().from("deliveries").select("id").eq("workspace_id", x.w.id).eq("recipient_id", person).eq("kind", "alert")).data!.length;
  const alert = (person: string, includeUnapproved = false) => createAlert(x.w.actor(person, person === x.sara ? "owner" : "member"), { metricId: x.m.id, condition: { kind: "at_or_above", value: "1" }, includeUnapproved });
  /** The first run after the running period's Due Date. */
  const finish = () => runWorkflows(x.w.id, nextDay(x.due(running())), x.sara);
  return { ...x, cat, dan, told, alert, finish };
}

describe("a message about a running total", () => {
  it("goes at once, from an Alert, only to who may have a waiting value, where the Workflow still checks it", async () => {
    const { sara, ben, cat, dan, told, alert, arrive, finish, stored } = await seenBy(checked);
    await alert(sara); await alert(ben); await alert(cat); await alert(dan, true);
    await arrive(running(), 5);
    expect([await told(sara), await told(ben), await told(cat), await told(dan)]).toEqual([1, 1, 0, 1]);
    await finish();
    expect(await stored(running())).toEqual(locked);
    expect([await told(sara), await told(ben), await told(cat), await told(dan)]).toEqual([1, 1, 1, 1]);
  });

  it("goes at once, from a Tell step, only where all it reaches may have a waiting value", async () => {
    vi.stubEnv("ZIFFR_SECRETS_KEY", Buffer.alloc(32, 86).toString("base64"));
    vi.stubEnv("ZIFFR_WEBHOOK_PRIVATE_HOSTS", "localhost");
    const { w, sara, ben, cat, workflowId, told, arrive, finish } = await seenBy(checked);
    const hook = await createWebhook(w.actor(sara), { name: "Chat", url: "https://localhost:1/hook", events: ["alert.fired"] });
    const tell = (id: string, people: string[], webhooks: string[] = []): WorkflowStep => ({ type: "tell", id, condition: { kind: "at_or_above", value: "1" }, people, groups: [], webhooks });
    const [check, approve] = checked(ben);
    await saveWorkflow(w.actor(sara), workflowId, "Close", { dueWorkingDays: 3, lockSummary: true, steps: [check, approve, tell("step-peek-aaaa", [sara, ben]), tell("step-mixd-aaaa", [sara, cat]), tell("step-hook-aaaa", [ben], [hook.id]), publish] });
    const queued = async () => (await db().from("webhook_sends").select("id").eq("webhook_id", hook.id)).data!.length;
    await arrive(running(), 5);
    expect([await told(sara), await told(ben), await told(cat), await queued()]).toEqual([1, 1, 0, 0]);
    await finish();
    expect([await told(sara), await told(ben), await told(cat), await queued()]).toEqual([2, 2, 1, 1]);
  });

  it("leaves an Alert armed that comes back after a pause, until the total is final, for who may not have it early", async () => {
    const { w, cat, told, alert, arrive, finish } = await seenBy(checked);
    await alert(cat);
    const row = async () => (await db().from("alerts").select("state, fired_period, paused").eq("workspace_id", w.id).eq("person_id", cat).single()).data;
    // As after the person lost sight of the Metric and has it again.
    await db().from("alerts").update({ paused: "no_access", no_access_since: new Date().toISOString() }).eq("workspace_id", w.id).eq("person_id", cat);
    await arrive(running(), 5);
    expect(await row()).toEqual({ state: "armed", fired_period: null, paused: null });
    expect(await told(cat)).toBe(0);
    // The resume is over by now, so the final total is a crossing like any other: one message.
    await finish();
    expect(await row()).toEqual({ state: "fired", fired_period: running(), paused: null });
    expect(await told(cat)).toBe(1);
    await finish();
    expect(await told(cat)).toBe(1);
  });

  it("goes once a total is final, though the next period has a running total by then", async () => {
    vi.stubEnv("ZIFFR_SECRETS_KEY", Buffer.alloc(32, 86).toString("base64"));
    vi.stubEnv("ZIFFR_WEBHOOK_PRIVATE_HOSTS", "localhost");
    const { w, sara, ben, cat, workflowId, told, alert, arrive, stored, due } = await seenBy(checked);
    const hook = await createWebhook(w.actor(sara), { name: "Chat", url: "https://localhost:1/hook", events: ["alert.fired"] });
    const tell = (id: string, people: string[], webhooks: string[] = []): WorkflowStep => ({ type: "tell", id, condition: { kind: "at_or_above", value: "1" }, people, groups: [], webhooks });
    const [check, approve] = checked(ben);
    await saveWorkflow(w.actor(sara), workflowId, "Close", { dueWorkingDays: 3, lockSummary: true, steps: [check, approve, tell("step-mixd-aaaa", [sara, cat]), tell("step-hook-aaaa", [ben], [hook.id]), publish] });
    const queued = async () => (await db().from("webhook_sends").select("id").eq("webhook_id", hook.id)).data!.length;
    await alert(sara); await alert(cat);
    await arrive(ended(), 5, running());
    await arrive(running(), 2);
    expect([await told(sara), await told(ben), await told(cat), await queued()]).toEqual([1, 0, 0, 0]);
    const finish = () => runWorkflows(w.id, nextDay(due(ended())), sara);
    await finish();
    expect(await stored(ended())).toEqual(locked);
    expect(await stored(running())).toEqual(soFar);
    // Cat's Alert and both steps; Sara's own Alert had fired already.
    expect([await told(sara), await told(ben), await told(cat), await queued()]).toEqual([2, 1, 2, 1]);
    await finish();
    expect([await told(sara), await told(ben), await told(cat), await queued()]).toEqual([2, 1, 2, 1]);
  });

  it("goes at once to anyone who sees the Metric where nothing checks or approves the total", async () => {
    const { cat, told, alert, arrive } = await seenBy();
    await alert(cat);
    await arrive(running(), 5);
    expect(await told(cat)).toBe(1);
  });
});
