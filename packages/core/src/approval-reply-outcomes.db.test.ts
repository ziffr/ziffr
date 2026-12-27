// What a reply to an Approval says it did, against the real database (GLOSSARY: Approval, Thread): approved and
// published, passed to the next Approver, overtaken by a newer value, or sent back.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { JANUARY, periodStart } from "./periods";
import { openRows } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";
import { postReply } from "./threads";
import { onValue } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

// A newer value arriving just as the Approval is taken: it starts its own round, so the period no longer waits on this task.
const race = vi.hoisted(() => ({ overtake: null as null | (() => Promise<unknown>) }));
vi.mock("./action-state", async (real) => {
  const actual = await real<typeof import("./action-state")>();
  return { ...actual, changeActionState: async (...args: Parameters<typeof actual.changeActionState>) => {
    const out = await actual.changeActionState(...args);
    await race.overtake?.();
    return out;
  } };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { race.overtake = null; for (const c of cleanups.splice(0)) await c(); });
const month = () => periodStart(new Date(), "month", JANUARY);

/** A value of Ben's waiting for Sara, the first of `approvers` Approvers. */
async function waiting(approvers = 1) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const eve = await w.person("member");
  const m = await w.metric(sara, { name: "Revenue" });
  await db().from("shares").insert([ben, eve].map((u) => ({ workspace_id: w.id, object_type: "metric", object_id: m.id, user_id: u, role: "viewer" })));
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [sara, eve].slice(0, approvers), values: "every" }, { type: "publish", lock: false }] });
  await setMetricWorkflow(w.actor(sara), m.id, workflowId);
  await w.value(m.id, month(), 100, ben);
  await onValue(m.id, month(), ben);
  const { data } = await db().from("actions").select("id, workspace_id, question").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open");
  const [task] = await openRows("actions", w.id, data ?? []);
  return { w, sara, ben, m, id: Number(task!.id) };
}

describe("a reply to an Approval", () => {
  it.each([
    [1, "approve", "approved", "Approved; published."],
    [2, "approve", "approved", "the next Approver is asked."],
    [1, "send back: check the total", "sent_back", "Sent back."],
  ])("with %i Approver(s), '%s' says what happened", async (approvers, words, did, said) => {
    const t = await waiting(approvers);
    const out = await postReply(t.w.id, t.id, t.sara, words, null);
    expect(out).toMatchObject({ did, said: expect.stringContaining(said) });
    expect(out.said).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  it("says a newer value came in, and never that it was published", async () => {
    const t = await waiting();
    race.overtake = async () => expect((await db().from("period_states").update({ state: "submitted", approval_step: null, approval_action_id: null }).eq("metric_id", t.m.id).eq("period_start", month()).select("metric_id")).data).toHaveLength(1);
    // The test setup has loaded the engine already: load it again, so that it gets the hook.
    vi.resetModules();
    const fresh = await import("./threads");
    const out = await fresh.postReply(t.w.id, t.id, t.sara, "approve", null);
    expect(out.said).toBe("Approved; a newer value came in, and it is checked instead.");
  });
});
