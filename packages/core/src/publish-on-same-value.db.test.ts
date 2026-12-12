// One decision with the Workflow, atomic (#2806; GLOSSARY: Approval, Allowed range), against the real database: the range yes
// publishes the period only while the latest value is the one it was given on, compared under the period's lock; a newer
// value between the check and the write is never published on the old yes, and the normal case still publishes once.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { share } from "./sharing";
import { submitValue, type SubmissionEffects } from "./submissions";
import { approve, onValue } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { workspace } from "./test/db-fixtures";

const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const month = () => `${new Date().toISOString().slice(0, 8)}01`;

async function flow() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member"); const ada = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  await share(w.actor(sara), "metric", m.id, ada, "viewer");
  const code = await w.token(m.id, ed);
  const wfId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }] });
  await setMetricWorkflow(w.actor(sara), m.id, wfId);
  await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
  const send = async (text: string) => { await submitValue({ source: "web_form", sender: code, text }, effects()); await onValue(m.id, month(), ed); };
  const state = async () => (await db().from("period_states").select("state, outside_approved_recording_id, outside_approved_by").eq("metric_id", m.id).eq("period_start", month()).maybeSingle()).data;
  const latest = async () => Number((await db().from("value_recordings").select("id").eq("metric_id", m.id).is("undone_at", null).order("id", { ascending: false }).limit(1)).data![0].id);
  const rpc = (recording: number, by: string) => db().rpc("set_period_state_if_recording", { p_metric: m.id, p_period: month(), p_undos: 0, p_recording: recording, p_by: by, p_state: { state: "published", so_far: false, lock_waits: false, approval_step: null, approval_action_id: null } });
  return { w, m, ed, ada, code, send, state, latest, rpc };
}

describe("one decision publishes only on the value it was given for", () => {
  it("the normal case publishes with the one decision", async () => {
    const { w, m, ada, send, state } = await flow();
    await send("9");
    const [t] = (await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data!;
    await approve(w.id, t.id, ada);
    expect((await state())?.state).toBe("published");
    expect((await db().from("actions").select("id").eq("metric_id", m.id).eq("status", "open").eq("purpose", "approval")).data).toEqual([]);
  });

  it("a newer value than the one the yes was given on is not published (stale recording id)", async () => {
    const { ada, send, state, latest, rpc } = await flow();
    await send("9");
    const old = await latest();
    // The yes is on record for the old value; then a newer one lands before the write.
    await db().from("period_states").update({ outside_approved_recording_id: old, outside_approved_by: ada }).eq("period_start", month());
    await send("8");
    const before = await state();
    const { data, error } = await rpc(old, ada);
    expect(error).toBeNull();
    expect(data).toBe("changed");
    expect((await state())?.state).toBe(before?.state);
    expect((await state())?.state).not.toBe("published");
  });

  it("writes when the yes stands on the latest value, and refuses another approver", async () => {
    const { m, ada, send, state, latest, rpc } = await flow();
    await send("9");
    const id = await latest();
    await db().from("period_states").update({ outside_approved_recording_id: id, outside_approved_by: ada }).eq("metric_id", m.id).eq("period_start", month());
    expect((await rpc(id, (await db().from("profiles").select("id").neq("id", ada).limit(1)).data![0].id)).data).toBe("changed");
    expect((await state())?.state).not.toBe("published");
    expect((await rpc(id, ada)).data).toBe("written");
    expect((await state())?.state).toBe("published");
  });

  // A newer value lands between the same-value check and the write: the RPC is the first database call after the check,
  // so the newer value is submitted just before it. Nothing is written on the old yes and the stale round leaves no task;
  // the newer value's own run (onValue) is what asks.
  async function raced(twoApprovers: boolean, newer = "3") {
    const t = await flow();
    const { w, m, ada, code, send } = t;
    const sara = (await db().from("metrics").select("owner_id").eq("id", m.id).single()).data!.owner_id as string;
    const eve = await w.person("member");
    await share(w.actor(sara), "metric", m.id, eve, "viewer");
    if (twoApprovers) await setMetricWorkflow(w.actor(sara), m.id, await saveWorkflow(w.actor(sara), null, "Two", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [ada, eve], values: "every" }, { type: "publish", lock: false }] }));
    await send("9");
    const [task] = (await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data!;
    const client = db(); const real = client.rpc.bind(client);
    const spy = vi.spyOn(client, "rpc").mockImplementation(((fn: string, args: never) => {
      if (fn !== "set_period_state_if_recording") return real(fn, args);
      spy.mockRestore();
      return submitValue({ source: "web_form", sender: code, text: newer }, effects()).then(() => real(fn, args));
    }) as never);
    await approve(w.id, task.id, ada);
    spy.mockRestore();
    const open = (await db().from("actions").select("id, assignee_id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data ?? [];
    return { ...t, open, eve };
  }

  it("a newer value between the check and the single-Approver publish is not published on the old yes", async () => {
    const { state, open } = await raced(false);
    expect((await state())?.state).not.toBe("published");
    expect(open).toEqual([]);
  });

  it("a newer value between the check and the step-1 write leaves no task from the stale round; the newer value's own run asks the first Approver", async () => {
    const { m, ed, state, open, ada, eve } = await raced(true);
    expect((await state())?.state).not.toBe("published");
    expect(open).toEqual([]);
    expect((await db().from("period_states").select("approval_step").eq("metric_id", m.id).eq("period_start", month()).maybeSingle()).data?.approval_step ?? null).not.toBe(1);
    await onValue(m.id, month(), ed);
    const asked = (await db().from("actions").select("assignee_id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data ?? [];
    expect(asked.map((t) => t.assignee_id)).toEqual([ada]);
    expect(asked.some((t) => t.assignee_id === eve)).toBe(false);
    expect((await state())?.state).toBe("approval");
  });

  it("a newer value held outside the range keeps its own range task, never the stale one", async () => {
    const { m, ed, state, latest, open } = await raced(false, "50");
    expect((await state())?.state).not.toBe("published");
    // The newer value was held at its own write, with its own range task: the only one open, none from the stale round.
    expect(open.length).toBe(1);
    await onValue(m.id, month(), ed);
    const tasks = (await db().from("actions").select("id, held_recording_id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open")).data ?? [];
    expect(tasks.length).toBe(1);
    expect(Number(tasks[0].held_recording_id)).toBe(await latest());
    expect((await state())?.state).toBe("approval");
  });
});
