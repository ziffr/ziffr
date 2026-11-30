// A running total becomes final after its Due Date (spec 0077; GLOSSARY: Submission Rule, Due Date): nothing is checked,
// asked, published or locked before; the first Workflow run after it takes the total onward, and Close the period
// finishes an ended one sooner.
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, format, parseISO } from "date-fns";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { closePeriod, onValue, runWorkflows } from "./workflow-engine";
import { dueDate } from "./workflow-rules";
import { lockPeriod, saveWorkflow, setMetricWorkflow } from "./workflows";
import { opened, workspace } from "./test/db-fixtures";
import type { WorkflowConfig, WorkflowStep } from "./types";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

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
