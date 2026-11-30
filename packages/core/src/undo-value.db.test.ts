// Undo against the real database (ticket #1521; GLOSSARY: Undo, Submission Rule, Approval, Lock): what each Submission
// Rule restores, and what is refused.
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import type { SubmissionRule, WorkflowStep } from "./types";
import { undoValue, UNDO_REFUSALS } from "./undo-value";
import { approve, getState } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });

/** A workspace with an Owner, a Submitter (Ann) and one Metric under `rule`. */
async function setup(rule: SubmissionRule = "overwrite") {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: rule });
  await w.token(m.id, ann);
  await w.share(m.id, ann);
  const ann_ = w.actor(ann, "member");
  const send = async (value: number, rows?: { label: string; value: number }[]) =>
    expect(await submitObservation(ann_, m.slug, { value, period, breakdown: rows }, quiet())).toMatchObject({ ok: true });
  const undo = (recording?: number) => undoValue(ann_, { metric: m.slug, period, recording });
  const values = async () => (await valuesOf(m.id)).map((v) => v.value);
  const latest = async () => (await db().from("value_recordings").select("id, undone_at, undone_history_id").eq("metric_id", m.id).order("id", { ascending: false }).limit(1).single()).data!;
  return { w, owner, ann, ann_, m, send, undo, values, latest };
}

describe("Undo under each Submission Rule", () => {
  it("empties a period again after its only value, and the value can be sent anew", async () => {
    const t = await setup("reject");
    await t.send(10);
    expect(await t.undo()).toEqual({ metric: t.m.slug, period, empty: true, value: null });
    expect(await t.values()).toEqual([]);
    const marked = await t.latest();
    expect(marked.undone_at).not.toBeNull();
    expect(marked.undone_history_id).not.toBeNull();
    await t.send(11);
    expect(await t.values()).toEqual([11]);
  });

  it("restores the replaced value under Replace, once only", async () => {
    const t = await setup("overwrite");
    await t.send(10);
    await t.send(20);
    const shown = (await t.latest()).id as number;
    expect(await t.undo(shown)).toMatchObject({ empty: false, value: 10 });
    expect(await t.values()).toEqual([10]);
    await expect(t.undo(shown)).rejects.toThrow(UNDO_REFUSALS.undone);
    // The value before it is not taken back as well.
    await expect(t.undo()).rejects.toThrow(UNDO_REFUSALS.undone);
    expect(await t.values()).toEqual([10]);
  });

  it("restores the total under Add up", async () => {
    const t = await setup("add");
    await t.send(10);
    await t.send(5);
    expect(await t.undo()).toMatchObject({ value: 10 });
    expect(await t.values()).toEqual([10]);
  });

  it("removes only the latest value under Keep both", async () => {
    const t = await setup("keep_both");
    await t.send(10);
    await t.send(20);
    expect(await t.undo()).toMatchObject({ empty: false, value: 10 });
    expect(await t.values()).toEqual([10]);
  });

  it("undoes once when pressed twice at the same moment", async () => {
    const t = await setup("keep_both");
    await t.send(10);
    await t.send(20);
    const shown = (await t.latest()).id as number;
    const both = await Promise.allSettled([t.undo(shown), t.undo(shown)]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await t.values()).toEqual([10]);
  });
});

describe("Undo is refused", () => {
  it("for another person, another Workspace and a key that did not send the value", async () => {
    const t = await setup();
    await t.send(10);
    const input = { metric: t.m.slug, period };
    await expect(undoValue(t.w.actor(t.owner), input)).rejects.toThrow(UNDO_REFUSALS.not_found);
    const other = await setup();
    await expect(undoValue(other.w.actor(other.owner), { ...input, recording: (await t.latest()).id as number })).rejects.toThrow(UNDO_REFUSALS.not_found);
    await expect(undoValue({ ...t.ann_, key: { id: "999999999", scopes: ["values:submit"] } } as never, input)).rejects.toThrow(UNDO_REFUSALS.not_found);
    expect(await t.values()).toEqual([10]);
  });

  it("when someone else's value has arrived since, and when the value changed another way", async () => {
    const t = await setup("keep_both");
    await t.send(10);
    await t.w.value(t.m.id, period, 99, t.owner);
    await expect(t.undo()).rejects.toThrow(UNDO_REFUSALS.changed);
    await t.w.token(t.m.id, t.owner);
    await submitObservation(t.w.actor(t.owner), t.m.slug, { value: 30, period }, quiet());
    await expect(t.undo()).rejects.toThrow(UNDO_REFUSALS.not_found);
    expect(await t.values()).toEqual([10, 99, 30]);
  });

  it("after 24 hours, for a locked period, an archived Metric and a Breakdown", async () => {
    const late = await setup();
    await late.send(10);
    await db().from("value_recordings").update({ created_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("metric_id", late.m.id);
    await expect(late.undo()).rejects.toThrow(UNDO_REFUSALS.too_late);

    const locked = await setup();
    await locked.send(10);
    await locked.w.lock(locked.m.id, period);
    await expect(locked.undo()).rejects.toThrow(UNDO_REFUSALS.locked);

    const archived = await setup();
    await archived.send(10);
    await archived.w.patchMetric(archived.m.id, { archived_at: new Date().toISOString() });
    await expect(archived.undo()).rejects.toThrow(UNDO_REFUSALS.archived);

    const rows = await setup();
    await rows.send(10, [{ label: "North", value: 10 }]);
    await expect(rows.undo()).rejects.toThrow(UNDO_REFUSALS.breakdown);
    for (const t of [late, locked, archived, rows]) expect(await t.values()).toEqual([10]);
  });

  it("after an accepted Correction and for a value filled in by someone else", async () => {
    const corrected = await setup();
    await corrected.send(10);
    const actionId = await corrected.w.action({ metric_id: corrected.m.id, period_start: period, asker_id: corrected.owner, assignee_id: corrected.ann });
    const { error } = await db().from("thread_messages").insert({ workspace_id: corrected.w.id, action_id: actionId, author_id: corrected.ann, body: "x", correction_value: 10, correction_status: "accepted" });
    expect(error).toBeNull();
    await expect(corrected.undo()).rejects.toThrow(UNDO_REFUSALS.corrected);

    const filled = await setup();
    await filled.send(10);
    await db().from("observations").update({ entered_by: filled.owner }).eq("metric_id", filled.m.id);
    await expect(filled.undo()).rejects.toThrow(UNDO_REFUSALS.filled_in);
    for (const t of [corrected, filled]) expect(await t.values()).toEqual([10]);
  });
});

describe("Undo and Approvals", () => {
  async function waiting() {
    const t = await setup();
    const ada = await t.w.person("admin"); const bo = await t.w.person("admin");
    const steps: WorkflowStep[] = [{ type: "approve", approvers: [ada, bo], values: "every" }, { type: "publish", lock: false }];
    await setMetricWorkflow(t.w.actor(t.owner), t.m.id, await saveWorkflow(t.w.actor(t.owner), null, "Close", { dueWorkingDays: 2, steps }));
    await t.send(10);
    const task = async () => (await db().from("actions").select("id, status").eq("metric_id", t.m.id).eq("purpose", "approval").order("id", { ascending: false }).limit(1).single()).data!;
    return { ...t, ada, task };
  }

  it("closes the open Approval and leaves no state behind", async () => {
    const t = await waiting();
    await t.undo();
    expect((await t.task()).status).toBe("closed");
    expect(await getState(t.m.id, period)).toBeFalsy();
  });

  it("is refused once someone else has approved", async () => {
    const t = await waiting();
    await approve(t.w.id, (await t.task()).id as number, t.ada);
    await expect(t.undo()).rejects.toThrow(UNDO_REFUSALS.approved);
    expect(await t.values()).toEqual([10]);
  });
});
