// No period locks before it has ended (spec 0077; GLOSSARY: Lock, Workflow, Approval, Self-check): a locking Publish
// step, an Approval, a Self-check and a lock by hand leave a running period open; the first Workflow run after its end
// locks what waited, and what follows a Lock happens then, once.
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, format, parseISO } from "date-fns";
import { db } from "./db";
import { JANUARY, periodEnd, periodStart, shiftPeriod } from "./periods";
import { approve, closePeriod, confirmSelfCheck, getState, onValue, runWorkflows, setLock } from "./workflow-engine";
import { deleteWorkflow, lockPeriod, saveWorkflow, setMetricWorkflow } from "./workflows";
import { archiveMetric, restoreMetric } from "./archived-metrics";
import { opened, workspace } from "./test/db-fixtures";
import type { WorkflowConfig, WorkflowStep } from "./types";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

/** The day it is in these Workspaces, whose time zone is the default, UTC. */
const today = () => new Date().toISOString().slice(0, 10);
/** The month running now, the one before it and the one after it. */
const running = () => periodStart(today(), "month", JANUARY);
const ended = () => shiftPeriod(running(), "month", -1);
const future = () => shiftPeriod(running(), "month", 1);
/** The last day of the running month, and the first day after it: the earliest run that may lock it. */
const lastDay = () => periodEnd(running(), "month");
const dayAfter = () => format(addDays(parseISO(lastDay()), 1), "yyyy-MM-dd");

const publish: WorkflowStep = { type: "publish", lock: true };

/** Sara owns the Metric and the Workflow, which tells her when a period locks; Ann submits and Ben may approve. */
async function setup(steps: (p: { sara: string; ben: string }) => WorkflowStep[] = () => [publish]) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member"); const ben = await w.person("member");
  const config: WorkflowConfig = { dueWorkingDays: 3, steps: steps({ sara, ben }), lockSummary: true };
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", config);
  const m = await w.metric(sara, { name: "Orders", workflow_id: workflowId });
  await w.token(m.id, ann);
  const stored = async (period: string) => (await db().from("period_states").select("state, lock_waits").eq("metric_id", m.id).eq("period_start", period).maybeSingle()).data;
  /** The owner's lock summaries so far. */
  const summaries = async () => (await opened("deliveries", w.id, (await db().from("deliveries").select("id, kind, subject").eq("workspace_id", w.id).eq("recipient_id", sara).eq("kind", "notice")).data, { dropId: true })).filter((d) => String(d.subject).endsWith("is locked"));
  const task = async (purpose: "approval" | "self_check") => Number((await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", purpose).eq("status", "open").single()).data!.id);
  const arrive = async (period: string, from = ann) => { await w.value(m.id, period, 100, from); return onValue(m.id, period, from); };
  return { w, sara, ann, ben, workflowId, m, stored, summaries, task, arrive };
}

const waits = { state: "published", lock_waits: true };
const locked = { state: "locked", lock_waits: false };
const released = { state: "published", lock_waits: false };

describe("a locking Publish step", () => {
  it("publishes the value of a running period without locking it", async () => {
    const { stored, summaries, arrive } = await setup();
    expect(await arrive(running())).toEqual(["published"]);
    expect(await stored(running())).toEqual(waits);
    expect(await summaries()).toEqual([]);
  });

  it("locks an ended period at once", async () => {
    const { stored, summaries, arrive } = await setup();
    expect(await arrive(ended())).toEqual(["published and locked"]);
    expect(await stored(ended())).toEqual(locked);
    expect(await summaries()).toHaveLength(1);
  });

  it("locks what waited at the first run after the period's end, and tells the owner then, once", async () => {
    const { w, sara, stored, summaries, arrive } = await setup();
    await arrive(running());
    await runWorkflows(w.id, lastDay(), sara);
    expect(await stored(running())).toEqual(waits);
    expect(await summaries()).toEqual([]);

    expect(await runWorkflows(w.id, dayAfter(), sara)).toContainEqual(expect.stringMatching(/^Orders, .*: locked, the period has ended$/));
    expect(await stored(running())).toEqual(locked);
    expect(await summaries()).toHaveLength(1);

    expect(await runWorkflows(w.id, dayAfter(), sara)).not.toContainEqual(expect.stringMatching(/locked/));
    expect(await summaries()).toHaveLength(1);
  });

  it("locks it at a later run too, when the period is no longer the one the Workflow works on", async () => {
    const { w, sara, stored, arrive } = await setup();
    await arrive(running());
    await runWorkflows(w.id, shiftPeriod(running(), "month", 3), sara);
    expect(await stored(running())).toEqual(locked);
  });

  it("judges the end by the run's own day for a value no step has looked at yet, as the demo's pretended days do", async () => {
    const { w, sara, ann, m, stored, summaries } = await setup();
    await w.value(m.id, running(), 100, ann);
    await runWorkflows(w.id, dayAfter(), sara);
    expect(await stored(running())).toEqual(locked);
    expect(await summaries()).toHaveLength(1);
  });

  it("leaves a waiting period open when the Publish step no longer locks, also once it locks again", async () => {
    const { w, sara, workflowId, stored, summaries, arrive } = await setup();
    await arrive(running());
    await saveWorkflow(w.actor(sara), workflowId, "Close", { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }], lockSummary: true });
    await runWorkflows(w.id, dayAfter(), sara);
    expect(await stored(running())).toEqual(released);
    await saveWorkflow(w.actor(sara), workflowId, "Close", { dueWorkingDays: 3, steps: [publish], lockSummary: true });
    await runWorkflows(w.id, dayAfter(), sara);
    expect(await stored(running())).toEqual(released);
    expect(await summaries()).toEqual([]);
  });

  it("does not lock a period again that somebody unlocked", async () => {
    const { w, sara, m, stored, arrive } = await setup();
    await arrive(ended());
    await setLock(w.id, m.id, ended(), false, sara, "A late invoice");
    await runWorkflows(w.id, today(), sara);
    await runWorkflows(w.id, dayAfter(), sara);
    expect(await stored(ended())).toEqual({ state: "published", lock_waits: false });
  });
});

describe("what asked for the Lock is gone", () => {
  /** A Workflow of Sara's that locks, besides the Metric's own. */
  const other = ({ w, sara }: Awaited<ReturnType<typeof setup>>) => saveWorkflow(w.actor(sara), null, "Other close", { dueWorkingDays: 3, steps: [publish] });
  const ways: [string, (s: Awaited<ReturnType<typeof setup>>) => Promise<unknown>][] = [
    ["the Metric changes its Workflow", async (s) => setMetricWorkflow(s.w.actor(s.sara), s.m.id, await other(s))],
    ["the Metric leaves its Workflow and follows it again", async ({ w, sara, m, workflowId }) => {
      await setMetricWorkflow(w.actor(sara), m.id, null);
      await setMetricWorkflow(w.actor(sara), m.id, workflowId);
    }],
    ["the Workflow is deleted and the Metric gets another", async (s) => {
      await deleteWorkflow(s.w.actor(s.sara), s.workflowId);
      await setMetricWorkflow(s.w.actor(s.sara), s.m.id, await other(s));
    }],
    ["the Metric is archived and brought back", async ({ w, sara, m }) => {
      await archiveMetric(w.actor(sara), m.id);
      await restoreMetric(w.actor(sara), m.id);
    }],
  ];

  it.each(ways)("no later run locks the period once %s", async (_, change) => {
    const s = await setup();
    await s.arrive(running());
    await change(s);
    expect(await s.stored(running())).toEqual(released);
    await runWorkflows(s.w.id, dayAfter(), s.sara);
    expect(await s.stored(running())).toEqual(released);
    expect(await s.summaries()).toEqual([]);
  });

  it("a new value on a Metric with no Workflow ends the wait", async () => {
    const { m, stored, arrive } = await setup();
    await arrive(running());
    // A mark that outlived its Workflow.
    await db().from("metrics").update({ workflow_id: null }).eq("id", m.id);
    await arrive(running());
    expect(await stored(running())).toEqual(released);
  });
});

describe("an Approval or Self-check before the period ends", () => {
  const approval = (who: "ben" | "count" = "ben") => ({ sara, ben }: { sara: string; ben: string }): WorkflowStep[] => [
    { type: "approve", approvers: [who === "ben" ? ben : sara], values: "every", ...(who === "count" ? { nobodyElse: "count" as const } : {}) }, publish,
  ];

  it("publishes on Approval without locking, and the run after the end locks", async () => {
    const { w, sara, ben, stored, summaries, task, arrive } = await setup(approval());
    await arrive(running());
    expect(await approve(w.id, await task("approval"), ben)).toBe("Approved; published.");
    expect(await stored(running())).toEqual(waits);
    expect(await summaries()).toEqual([]);
    await runWorkflows(w.id, dayAfter(), sara);
    expect(await stored(running())).toEqual(locked);
    expect(await summaries()).toHaveLength(1);
  });

  it("locks on an Approval given for an ended period", async () => {
    const { w, ben, stored, task, arrive } = await setup(approval());
    await arrive(ended());
    expect(await approve(w.id, await task("approval"), ben)).toBe("Approved; published and locked.");
    expect(await stored(ended())).toEqual(locked);
  });

  it("is not stood in for by a run: a value still waiting stays waiting", async () => {
    const { w, sara, m, arrive } = await setup(approval());
    await arrive(running());
    await runWorkflows(w.id, dayAfter(), sara);
    expect((await getState(m.id, running()))?.state).toBe("approval");
  });

  it("publishes a confirmed Self-check without locking", async () => {
    // Sara is the only Approver and the sender, so she checks her own value.
    const { w, sara, stored, task, arrive } = await setup(({ sara }) => [{ type: "approve", approvers: [sara], values: "every" }, publish]);
    await arrive(running(), sara);
    expect(await confirmSelfCheck(w.id, await task("self_check"), sara)).toBe("Confirmed by you; published.");
    expect(await stored(running())).toEqual(waits);
  });

  it("counts a value nobody else can approve without locking", async () => {
    const { sara, stored, arrive } = await setup(approval("count"));
    expect(await arrive(running(), sara)).toEqual(["counted without approval: nobody else could approve it; published"]);
    expect(await stored(running())).toEqual(waits);
  });
});

describe("a lock by hand", () => {
  it("refuses a running or a future period", async () => {
    const { w, sara, m, stored, summaries, arrive } = await setup(() => [{ type: "publish", lock: false }]);
    await arrive(running());
    for (const period of [running(), future()]) {
      await expect(setLock(w.id, m.id, period, true, sara)).rejects.toThrow(/once it has ended/);
      await expect(lockPeriod(w.actor(sara), m.id, period, true)).rejects.toThrow(/once it has ended/);
    }
    expect((await stored(running()))?.state).toBe("published");
    expect(await stored(future())).toBeNull();
    expect(await summaries()).toEqual([]);
  });

  it("refuses a day that is not the first of one of the Metric's periods", async () => {
    const { w, sara, m } = await setup();
    const within = format(addDays(parseISO(ended()), 1), "yyyy-MM-dd");
    for (const day of [within, "2026-13-01"]) await expect(lockPeriod(w.actor(sara), m.id, day, true)).rejects.toThrow(/first day/);
    for (const text of ["last month", ""]) await expect(lockPeriod(w.actor(sara), m.id, text, true)).rejects.toThrow(/Pick a day/);
    const week = await w.metric(sara, { name: "Visits", period: "week" });
    // A Tuesday: a week begins on its Monday.
    await expect(lockPeriod(w.actor(sara), week.id, "2026-03-03", true)).rejects.toThrow(/first day/);
    await lockPeriod(w.actor(sara), week.id, "2026-03-02", true);
    expect((await getState(week.id, "2026-03-02"))?.state).toBe("locked");
    expect((await db().from("period_states").select("period_start").eq("metric_id", m.id)).data).toEqual([]);
  });

  it("locks the last ended period, and Close the period leaves the running one alone", async () => {
    const { w, sara, m, workflowId, stored, arrive } = await setup(() => [{ type: "publish", lock: false }]);
    await lockPeriod(w.actor(sara), m.id, ended(), true);
    expect(await stored(ended())).toEqual(locked);
    await lockPeriod(w.actor(sara), m.id, ended(), false, "A late invoice");
    await arrive(running());
    await arrive(ended());
    expect(await closePeriod(w.id, workflowId, today(), sara)).toBe(1);
    expect(await stored(ended())).toEqual(locked);
    expect((await stored(running()))?.state).toBe("published");
  });
});
