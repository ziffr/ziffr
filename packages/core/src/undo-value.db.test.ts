// Undo against the real database (ticket #1521; GLOSSARY: Undo, In-period Aggregation, Approval, Lock): what each Submission
// Rule restores, and what is refused.
import { afterEach, describe, expect, it, vi } from "vitest";
// Imported first: "./access" and "./deliveries" import the engine in a circle, and an engine loaded from inside the
// mocks below would hold the real modules, so that no hook ran.
import "./workflow-engine";
import { actorForKey, createAccessKey } from "./access-keys";
import type { KeyActor } from "./actor";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { periodRecord } from "./period-record";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import type { SubmissionRule, WorkflowStep } from "./types";
import { undoOfferList, undoOffers } from "./undo-offer";
import { undoValue, UNDO_REFUSALS } from "./undo-value";
import { approve, getState, onValue, runWorkflows, sendBack } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

// Moments inside a Workflow step at which a test may act: each runs once, then the real function does.
const at = vi.hoisted(() => ({ delivering: null as null | (() => Promise<unknown>), lookingForApprovers: null as null | (() => Promise<unknown>) }));
const once = vi.hoisted(() => async (moment: keyof typeof at) => { const act = at[moment]; at[moment] = null; await act?.(); });
vi.mock("./deliveries", async (original) => {
  const real = await original<typeof import("./deliveries")>();
  return { ...real, deliver: async (...args: Parameters<typeof real.deliver>) => { await once("delivering"); return real.deliver(...args); } };
});
vi.mock("./access", async (original) => {
  const real = await original<typeof import("./access")>();
  return { ...real, visibleMetricIds: async (...args: Parameters<typeof real.visibleMetricIds>) => { await once("lookingForApprovers"); return real.visibleMetricIds(...args); } };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  // A hook that never ran must not act in the next test.
  at.delivering = at.lookingForApprovers = null;
  for (const c of cleanups.splice(0)) await c();
});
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

describe("Undo under each In-period Aggregation", () => {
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
  it("for a value that changed nothing, sealed or not (#2724)", async () => {
    // Under Replace the same person's same number writes nothing at all (below), so here another person sends it.
    for (const rule of ["overwrite", "add"] as const) {
      const t = await setup(rule);
      await t.send(10);
      const by = rule === "add" ? t.ann_ : t.w.actor(t.owner);
      if (rule === "overwrite") await t.w.token(t.m.id, t.owner);
      expect(await submitObservation(by, t.m.slug, { value: rule === "add" ? 0 : 10, period }, quiet())).toMatchObject({ ok: true });
      await expect(undoValue(by, { metric: t.m.slug, period })).rejects.toThrow(UNDO_REFUSALS.unchanged);
      expect(await t.values()).toEqual([10]);
      // A real change is still stored anew and can be undone.
      await t.send(rule === "add" ? 5 : 20);
      expect(await t.undo()).toMatchObject({ value: 10 });
    }
  });

  it("for another person, another Workspace and a key that did not send the value", async () => {
    const t = await setup();
    await t.send(10);
    const input = { metric: t.m.slug, period };
    await expect(undoValue(t.w.actor(t.owner), input)).rejects.toThrow(UNDO_REFUSALS.not_found);
    const other = await setup();
    await expect(undoValue(other.w.actor(other.owner), { ...input, recording: (await t.latest()).id as number })).rejects.toThrow(UNDO_REFUSALS.not_found);
    await expect(undoValue({ ...t.ann_, key: { id: "999999999", scopes: ["values:submit"] } } as never, input)).rejects.toThrow(UNDO_REFUSALS.unavailable);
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

describe("Undo needs the sender's own Token and tells a key little", () => {
  it("refuses someone who now holds only a Stand-in's Token, or none", async () => {
    const t = await setup();
    await t.send(10);
    const { error } = await db().from("tokens").update({ stands_in_for: t.owner }).eq("metric_id", t.m.id);
    expect(error).toBeNull();
    await expect(t.undo()).rejects.toThrow(UNDO_REFUSALS.not_submitter);
    await db().from("tokens").delete().eq("metric_id", t.m.id);
    await expect(t.undo()).rejects.toThrow(UNDO_REFUSALS.not_submitter);
    expect(await t.values()).toEqual([10]);
  });

  it("answers whatever is not the caller's own the same way, with or without a Token", async () => {
    const t = await setup();
    // Neither key may read values, so each gets the one answer such a key gets; a person is told there is none of theirs.
    const expiresOn = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const keyFor = async (name: string) => (await actorForKey((await createAccessKey(t.ann_, { name, scopes: ["values:submit"], expiresOn })).secret)) as KeyActor;
    const [first, second] = [await keyFor("Shop export"), await keyFor("Till export")];
    // Sent by the person themselves, then by another key of theirs: neither is the second key's own.
    await t.send(10);
    const byPerson = (await t.latest()).id as number;
    await expect(undoValue(second, { metric: t.m.slug, period, recording: byPerson })).rejects.toThrow(UNDO_REFUSALS.unavailable);
    expect(await submitObservation(first, t.m.slug, { value: 20, period }, quiet())).toMatchObject({ ok: true });
    const byKey = (await t.latest()).id as number;
    const notOwn = async () => {
      await expect(undoValue(second, { metric: t.m.slug, period, recording: byKey })).rejects.toThrow(UNDO_REFUSALS.unavailable);
      await expect(undoValue(second, { metric: t.m.slug, period })).rejects.toThrow(UNDO_REFUSALS.unavailable);
      await expect(undoValue(t.w.actor(t.owner), { metric: t.m.slug, period, recording: byKey })).rejects.toThrow(UNDO_REFUSALS.not_found);
    };
    await notOwn();
    await db().from("tokens").delete().eq("metric_id", t.m.id);
    await notOwn();
    expect(await t.values()).toEqual([20]);
  });

  /** A key of Ann's that may submit values and nothing else, and the same key as if it could read them. */
  async function submitOnly(t: Awaited<ReturnType<typeof setup>>) {
    const expiresOn = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const { secret } = await createAccessKey(t.ann_, { name: "Shop export", scopes: ["values:submit"], expiresOn });
    const key = (await actorForKey(secret)) as KeyActor;
    const reading: KeyActor = { ...key, key: { ...key.key, scopes: ["values:submit", "metrics:read"] } };
    return { key, reading };
  }

  it("gives a key without metrics:read one refusal for what others did", async () => {
    const t = await setup("keep_both");
    const { key, reading } = await submitOnly(t);
    expect(await submitObservation(key, t.m.slug, { value: 10, period }, quiet())).toMatchObject({ ok: true });
    const input = { metric: t.m.slug, period, recording: (await t.latest()).id as number };
    await t.w.token(t.m.id, t.owner);
    await submitObservation(t.w.actor(t.owner), t.m.slug, { value: 30, period }, quiet());
    await expect(undoValue(key, input)).rejects.toThrow(UNDO_REFUSALS.unavailable);
    await expect(undoValue(reading, input)).rejects.toThrow(UNDO_REFUSALS.not_latest);
    expect(await t.values()).toEqual([10, 30]);
  });

  it.each(["locked", "corrected", "being_decided"] as const)("does not tell a key without metrics:read why: %s", async (code) => {
    const t = await setup();
    const { key, reading } = await submitOnly(t);
    expect(await submitObservation(key, t.m.slug, { value: 10, period }, quiet())).toMatchObject({ ok: true });
    if (code === "locked") await t.w.lock(t.m.id, period);
    else {
      const actionId = await t.w.action({ metric_id: t.m.id, period_start: period, asker_id: t.owner, assignee_id: t.ann });
      if (code === "corrected") {
        expect((await db().from("thread_messages").insert({ workspace_id: t.w.id, action_id: actionId, author_id: t.ann, body: "x", correction_value: 10, correction_status: "accepted" })).error).toBeNull();
      } else {
        // An Approval that is closed while the period still waits on it: someone is deciding at this moment.
        const waiting = { workspace_id: t.w.id, metric_id: t.m.id, period_start: period, state: "approval", approval_step: 0, approval_action_id: actionId };
        expect((await db().from("period_states").upsert(waiting, { onConflict: "metric_id,period_start" })).error).toBeNull();
        const close = { p_workspace: t.w.id, p_id: actionId, p_from: "open", p_to: "closed", p_asker: t.owner, p_assignee: t.ann };
        expect(await db().rpc("change_action_status", close)).toMatchObject({ error: null, data: true });
      }
    }
    await expect(undoValue(key, { metric: t.m.slug, period })).rejects.toThrow(UNDO_REFUSALS.unavailable);
    await expect(undoValue(reading, { metric: t.m.slug, period })).rejects.toThrow(UNDO_REFUSALS[code]);
    expect(await t.values()).toEqual([10]);
  });

  it("does not tell a key without metrics:read that the value it replaced was filled in", async () => {
    const t = await setup("overwrite");
    const { key, reading } = await submitOnly(t);
    await t.w.value(t.m.id, period, 5, t.ann);
    expect((await db().from("observations").update({ entered_by: t.owner }).eq("metric_id", t.m.id)).error).toBeNull();
    expect(await submitObservation(key, t.m.slug, { value: 10, period }, quiet())).toMatchObject({ ok: true });
    await expect(undoValue(key, { metric: t.m.slug, period })).rejects.toThrow(UNDO_REFUSALS.unavailable);
    await expect(undoValue(reading, { metric: t.m.slug, period })).rejects.toThrow(UNDO_REFUSALS.filled_in);
    expect(await t.values()).toEqual([10]);
  });

  it("takes back a key's own value, and says nothing of what is left to a key without metrics:read", async () => {
    const t = await setup("keep_both");
    const { key, reading } = await submitOnly(t);
    await t.send(5);
    expect(await submitObservation(key, t.m.slug, { value: 10, period }, quiet())).toMatchObject({ ok: true });
    expect(await undoValue(key, { metric: t.m.slug, period })).toEqual({ metric: t.m.slug, period });
    expect(await t.values()).toEqual([5]);
    expect(await submitObservation(key, t.m.slug, { value: 20, period }, quiet())).toMatchObject({ ok: true });
    expect(await undoValue(reading, { metric: t.m.slug, period })).toEqual({ metric: t.m.slug, period, empty: false, value: 5 });
  });
});

describe("Undo while a Workflow works", () => {
  const silent = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });

  async function judged(approver: "someone" | "submitter") {
    const t = await setup();
    const ada = await t.w.person("admin");
    const steps: WorkflowStep[] = [{ type: "approve", approvers: [approver === "someone" ? ada : t.ann], values: "every" }, { type: "publish", lock: false }];
    await setMetricWorkflow(t.w.actor(t.owner), t.m.id, await saveWorkflow(t.w.actor(t.owner), null, "Close", { dueWorkingDays: 2, steps }));
    const open = async () => (await db().from("actions").select("id").eq("metric_id", t.m.id).eq("kind", "task").eq("status", "open")).data ?? [];
    const submit = async (value: number, effects: SubmissionEffects = quiet()) => expect(await submitObservation(t.ann_, t.m.slug, { value, period }, effects)).toMatchObject({ ok: true });
    return { ...t, ada, open, submit };
  }

  it("writes no task when the value is undone before one is asked", async () => {
    // The submitter is the only Approver, so who else may approve is looked up before anything is written.
    const t = await judged("submitter");
    await t.submit(10, silent());
    at.lookingForApprovers = () => t.undo();
    await onValue(t.m.id, period, t.ann);
    expect(at.lookingForApprovers).toBeNull();
    expect(await t.values()).toEqual([]);
    expect(await t.open()).toEqual([]);
    expect(await getState(t.m.id, period)).toBeFalsy();
  });

  it("closes the task again when the value is undone while it is sent out", async () => {
    const t = await judged("someone");
    await t.submit(10, silent());
    at.delivering = () => t.undo();
    await onValue(t.m.id, period, t.ann);
    expect(at.delivering).toBeNull();
    expect(await t.values()).toEqual([]);
    expect(await t.open()).toEqual([]);
    expect(await getState(t.m.id, period)).toBeFalsy();
  });

  it("asks nothing about a restored published value when the Undo lands before the state is written", async () => {
    const t = await judged("someone");
    await t.submit(10);
    await approve(t.w.id, (await t.open())[0]!.id as number, t.ada);
    await t.submit(20, silent());
    // The Undo comes after the step's last look for one, while the new Approval is sent out.
    at.delivering = () => t.undo();
    await onValue(t.m.id, period, t.ann);
    expect(at.delivering).toBeNull();
    expect(await t.values()).toEqual([10]);
    expect(await getState(t.m.id, period)).toMatchObject({ state: "published", approval_action_id: null });
    expect(await t.open()).toEqual([]);
    // The write itself refuses a step that began before the Undo, whatever it decided, such as a Lock.
    const write = async (undos: number) => (await db().rpc("set_period_state_unless_undone", { p_metric: t.m.id, p_period: period, p_undos: undos, p_state: { state: "locked" } })).data;
    expect(await write(0)).toBe(false);
    expect((await getState(t.m.id, period))?.state).toBe("published");
    expect(await write(1)).toBe(true);
    expect((await getState(t.m.id, period))?.state).toBe("locked");
  });

  const later = async (metricId: number) => { await db().from("period_states").update({ updated_at: new Date(Date.now() - 3600_000).toISOString() }).eq("metric_id", metricId); };
  const today = () => new Date().toISOString().slice(0, 10);

  it("lets a run judge the restored value when that failed at the Undo", async () => {
    const t = await judged("someone");
    await t.submit(10);
    await t.submit(20);
    at.delivering = async () => { throw new Error("Nothing can be sent."); };
    expect(await t.undo()).toMatchObject({ value: 10 });
    expect(at.delivering).toBeNull();
    expect((await getState(t.m.id, period))?.state).toBe("submitted");
    await later(t.m.id);
    await runWorkflows(t.w.id, today(), t.owner);
    const state = await getState(t.m.id, period);
    expect(state?.state).toBe("approval");
    expect(await t.open()).toEqual([{ id: state?.approval_action_id }]);
  });

  it("leaves a value that had been sent back as it is", async () => {
    const t = await judged("someone");
    await t.submit(10);
    await sendBack(t.w.id, (await t.open())[0]!.id as number, t.ada, "Please check.");
    await t.submit(20);
    await t.undo();
    await later(t.m.id);
    await runWorkflows(t.w.id, today(), t.owner);
    expect((await getState(t.m.id, period))?.state).toBe("submitted");
    expect(await t.open()).toEqual([]);
  });
});

describe("Where Undo is offered, and what stays in the record", () => {
  it("offers the sender their latest value, and nobody else", async () => {
    const t = await setup("keep_both");
    expect(await undoOffers(t.ann_, t.m.id)).toEqual([]);
    await t.send(10);
    await t.send(20);
    const shown = (await t.latest()).id as number;
    expect(await undoOffers(t.ann_, t.m.id, period)).toMatchObject([{ metric: t.m.slug, period, recording: shown, value: expect.stringContaining("20") }]);
    expect(await undoOffers(t.w.actor(t.owner), t.m.id)).toEqual([]);
    const later = new Date(Date.now() + 25 * 3600_000);
    expect(await undoOffers(t.ann_, t.m.id, period, later)).toEqual([]);
    await t.undo(shown);
    // The value before it is not offered next: only the latest was ever to be undone.
    expect(await undoOffers(t.ann_, t.m.id)).toEqual([]);
  });

  it("offers nothing where the Undo would be refused", async () => {
    const addition = await setup("add");
    await addition.send(10);
    // The period's first value is the sender's own; from the next addition on only a total is held.
    await addition.send(5);
    expect(await undoOffers(addition.ann_, addition.m.id)).toMatchObject([{ value: null }]);
    await db().from("tokens").update({ stands_in_for: addition.owner }).eq("metric_id", addition.m.id);
    expect(await undoOffers(addition.ann_, addition.m.id)).toEqual([]);

    const locked = await setup();
    await locked.send(10);
    await locked.w.lock(locked.m.id, period);
    expect(await undoOffers(locked.ann_, locked.m.id)).toEqual([]);

    const split = await setup();
    await split.send(10, [{ label: "North", value: 10 }]);
    expect(await undoOffers(split.ann_, split.m.id)).toEqual([]);
  });

  it("keeps the undone value in the period's record, with who and when", async () => {
    const t = await setup("overwrite");
    await t.send(10);
    await t.send(20);
    await t.undo();
    const record = await periodRecord(t.w.actor(t.owner), t.m.slug, period);
    expect(record?.value).toBe(10);
    const undone = record!.steps.filter((s) => s.kind === "undone");
    expect(undone).toMatchObject([{ value: 20, superseded: true }]);
    expect(undone[0].person).toBeTruthy();
    expect(undone[0].at).toBeTruthy();
  });
});


describe("The list of what may be undone after a bulk upload", () => {
  it("offers every period sent, newest period first, and counts what is cut off", async () => {
    const t = await setup();
    // Thirteen periods, the newest sent first, as one upload does.
    for (let i = 0; i < 13; i++) {
      const p = shiftPeriod(period, "month", -i);
      expect(await submitObservation(t.ann_, t.m.slug, { value: 100 + i, period: p }, quiet())).toMatchObject({ ok: true });
    }
    const list = await undoOfferList(t.ann_, t.m.id);
    expect(list.offers).toHaveLength(13);
    expect(list.more).toBe(0);
    expect(list.offers.map((o) => o.period)).toEqual(list.offers.map((o) => o.period).sort().reverse());
    expect(list.offers[0]?.period).toBe(period);
    expect(list.offers.every((o) => Boolean(o.recordedAt))).toBe(true);
  });

  it("undoes the whole upload one period at a time, each decided by the database", async () => {
    const t = await setup();
    const periods = [0, 1, 2].map((i) => shiftPeriod(period, "month", -i));
    for (const p of periods) await submitObservation(t.ann_, t.m.slug, { value: 5, period: p }, quiet());
    // The page listed all three; then someone else's value arrives for one period: that one is refused, the others are undone.
    const { offers } = await undoOfferList(t.ann_, t.m.id);
    expect(offers).toHaveLength(3);
    await t.w.value(t.m.id, periods[1]!, 99, t.owner);
    const results = await Promise.allSettled(offers.map((o) => undoValue(t.ann_, { metric: t.m.slug, period: o.period, recording: o.recording })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });
});

describe("The same number sent again (the form, the API and chat)", () => {
  it("writes nothing for the same person, so the first value keeps its Undo", async () => {
    const t = await setup("overwrite");
    await t.send(10);
    const first = (await t.latest()).id as number;
    await t.send(10);
    expect((await t.latest()).id).toBe(first);
    expect(await undoOffers(t.ann_, t.m.id)).toHaveLength(1);
    expect(await t.undo(first)).toMatchObject({ empty: true });
    expect(await t.values()).toEqual([]);
  });

  it("writes it again when it was sent back", async () => {
    const t = await setup("overwrite");
    await t.send(10);
    const first = (await t.latest()).id as number;
    await db().from("period_states").upsert({ metric_id: t.m.id, period_start: period, state: "submitted", rejected: true }, { onConflict: "metric_id,period_start" });
    await t.send(10);
    expect((await t.latest()).id).not.toBe(first);
  });
});
