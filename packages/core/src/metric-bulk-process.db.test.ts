// The process kinds of a bulk change (spec 0138) against the real database: Workflow, Period and the collecting fields,
// their reasons in the preview, and what Undo and Redo leave alone.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { applyChange, describeSelection, previewChange, redoChange, undoChange } from "./metric-bulk";
import { PROCESS_KINDS } from "./metric-bulk-process";
import { updateMetricDetails } from "./metrics";
import type { Metric } from "./types";
import { workspace } from "./test/db-fixtures";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 71).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function team() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const id = (m: unknown) => (typeof m === "number" ? m : (m as { id: number }).id);
  const a = id(await w.metric(sara)); const b = id(await w.metric(sara)); const hidden = id(await w.metric(ben));
  const as = w.actor(sara, "owner");
  const row = async (metric: number) => (await db().from("metrics").select("workflow_id, period, submission_rule, ask_note, accepts_future").eq("id", metric).single()).data!;
  return { w, a, b, hidden, as, row };
}

describe("changing how many Metrics are processed", () => {
  it("assigns a Workflow, reads Mixed, and undoes only what was not changed since", async () => {
    const t = await team();
    const flow = await saveWorkflow(t.as, null, "Close", { dueWorkingDays: 2, steps: [] });
    const other = await saveWorkflow(t.as, null, "Other", { dueWorkingDays: 2, steps: [] });
    await setMetricWorkflow(t.as, t.a, flow);
    expect(await describeSelection(t.as, "workflow", [t.a, t.b])).toMatchObject({ now: "mixed" });

    const input = { workflowId: flow };
    const preview = await previewChange(t.as, "workflow", [t.a, t.b, t.hidden], input);
    expect(preview.map((r) => r.outcome)).toEqual(["already", "change", "cannot"]);
    expect(preview[2].name).toBeNull();
    const done = await applyChange(t.as, "workflow", [t.a, t.b, t.hidden], input);
    expect(done).toMatchObject({ changed: 1, already: 1 });
    expect((await t.row(t.b)).workflow_id).toBe(flow);
    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 1 });
    expect((await t.row(t.b)).workflow_id).toBeNull();
    expect(await redoChange(t.as, done.batch)).toMatchObject({ changed: 1 });
    const again = await applyChange(t.as, "workflow", [t.b], { workflowId: other });
    await setMetricWorkflow(t.as, t.b, null);
    expect(await undoChange(t.as, again.batch)).toMatchObject({ changed: 0 });
    expect((await t.row(t.b)).workflow_id).toBeNull();
    await setMetricWorkflow(t.as, t.b, other);

    const removed = await applyChange(t.as, "workflow", [t.a, t.b], { workflowId: null });
    expect(removed.changed).toBe(2);
    expect(await undoChange(t.as, removed.batch)).toMatchObject({ changed: 2 });
  });

  it("sets the Period, gives the page's reason where values are in the way, and does not undo over values", async () => {
    const t = await team();
    const value = async (metric: number, start: string) => {
      const { error } = await db().from("observations").insert({ metric_id: metric, period_start: start, value: 1, source: "api", workspace_id: t.w.id });
      if (error) throw new Error(error.message);
    };
    await value(t.a, "2026-10-01");
    const preview = await previewChange(t.as, "period", [t.a, t.b], { period: "quarter" });
    expect(preview.map((r) => r.outcome)).toEqual(["cannot", "change"]);
    expect((preview[0] as { reason: string }).reason).toContain("The period cannot change once the Metric has values");
    const done = await applyChange(t.as, "period", [t.a, t.b], { period: "quarter" });
    expect(done.changed).toBe(1);
    await value(t.b, "2026-10-01");
    const undone = await undoChange(t.as, done.batch);
    expect(undone.changed).toBe(0);
    expect(undone.skipped[0].reason).toContain("values");
    expect((await t.row(t.b)).period).toBe("quarter");
  });

  it("writes only the collecting fields that were set", async () => {
    const t = await team();
    await updateMetricDetails(t.as, t.a, { askNote: "never" });
    await updateMetricDetails(t.as, t.b, { askNote: "always" });
    expect(await describeSelection(t.as, "collecting", [t.a, t.b])).toMatchObject({ askNote: "mixed", acceptsFuture: false });
    const before = (await t.row(t.a)).submission_rule;
    const done = await applyChange(t.as, "collecting", [t.a, t.b], { acceptsFuture: true });
    expect(done.changed).toBe(2);
    expect(await t.row(t.a)).toMatchObject({ accepts_future: true, ask_note: "never", submission_rule: before });
    expect((await t.row(t.b)).ask_note).toBe("always");
    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 2 });
    expect((await t.row(t.a)).accepts_future).toBe(false);
    expect(await redoChange(t.as, done.batch)).toMatchObject({ changed: 2 });
    await expect(applyChange(t.as, "collecting", [t.a], {})).rejects.toThrow("Set at least one");
  });

  it("reads, overwrites and undoes an Average Metric, and reads Ratings' refusal", async () => {
    const t = await team();
    const how = async (metric: number) => (await db().from("metrics").select("submission_rule, in_period_aggregation").eq("id", metric).single()).data!;
    await updateMetricDetails(t.as, t.a, { submissionRule: "average" });
    await updateMetricDetails(t.as, t.b, { submissionRule: "overwrite" });
    expect(await describeSelection(t.as, "collecting", [t.a, t.b])).toMatchObject({ submissionRule: "mixed" });

    const input = { submissionRule: "overwrite" };
    expect((await previewChange(t.as, "collecting", [t.a, t.b], input)).map((r) => r.outcome)).toEqual(["change", "already"]);
    const done = await applyChange(t.as, "collecting", [t.a, t.b], input);
    expect(done).toMatchObject({ changed: 1, already: 1 });
    expect(await how(t.a)).toEqual({ submission_rule: "overwrite", in_period_aggregation: "last" });
    expect(await undoChange(t.as, done.batch)).toMatchObject({ changed: 1 });
    expect(await how(t.a)).toEqual({ submission_rule: "overwrite", in_period_aggregation: "average" });
  });

  it("notices a change of the period choice that leaves the Submission Rule as it was", async () => {
    const t = await team();
    const stale = (await db().from("metrics").select("*").eq("id", t.a).single()).data as Metric;
    await updateMetricDetails(t.as, t.a, { submissionRule: "max" });
    await expect(PROCESS_KINDS.collecting.apply(t.as, null, stale, { submissionRule: "reject" })).rejects.toThrow("changed since");
  });

  it("does not overwrite a change made between its read and its write", async () => {
    const t = await team();
    const stale = (await db().from("metrics").select("*").eq("id", t.a).single()).data as unknown as Metric;
    await updateMetricDetails(t.as, t.a, { submissionRule: "add" });
    await expect(PROCESS_KINDS.collecting.apply(t.as, null, stale, { submissionRule: "reject" })).rejects.toThrow("changed since");
    expect((await t.row(t.a)).submission_rule).toBe("add");
    // Sealed columns compare by their value: one that still holds is written, one that moved is not.
    await updateMetricDetails(t.as, t.a, { targetMin: 5, description: "first" });
    await updateMetricDetails(t.as, t.a, { targetMin: 6 }, { from: { targetMin: 5, description: "first", targetMax: null } });
    await expect(updateMetricDetails(t.as, t.a, { targetMin: 7 }, { from: { targetMin: 5 } })).rejects.toThrow("changed since");
    await updateMetricDetails(t.as, t.a, { targetMin: 7 }, { from: { targetMin: 6 } });
  });

  it("keeps an assigned Workflow on Undo while running totals wait", async () => {
    const t = await team();
    const flow = await saveWorkflow(t.as, null, "Close", { dueWorkingDays: 2, steps: [] });
    const done = await applyChange(t.as, "workflow", [t.b], { workflowId: flow });
    const { error } = await db().from("period_states").insert({ metric_id: t.b, period_start: "2026-10-01", state: "submitted", so_far: true });
    expect(error).toBeNull();
    const undone = await undoChange(t.as, done.batch);
    expect(undone.changed).toBe(0);
    expect(undone.skipped[0].reason).toContain("running totals");
    expect((await t.row(t.b)).workflow_id).toBe(flow);
  });
});
