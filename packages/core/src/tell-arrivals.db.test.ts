// The Tell conditions "a value arrives" and "all values are in" against the real database (issue #3510; GLOSSARY: Tell):
// once per period (also under concurrent writes), approved values only, never for an Import, nothing again for a
// replacement, only about Metrics the person sees, and several arrivals in one message.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { archivedMetricHolds } from "./internal/delivery-send";
import { arrivalsNaming } from "./tell-arrivals";
import { share } from "./sharing";
import { checkTells } from "./tell-firing";
import { createTotal } from "./total-changes";
import { workspace, opened } from "./test/db-fixtures";
import { approve, onValue } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import type { TellCondition, WorkflowStep } from "./types";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
// Email is set up, so messages are queued for the sender (and can gather), and nothing leaves in the test.
beforeEach(() => {
  vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1");
  vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
  vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.unstubAllEnvs(); for (const c of cleanups.splice(0)) await c(); });

// Running periods: a Metric made today is asked for them, so it can be waited for.
const NOW = "2026-12-01";
const PREV = "2026-11-01";
const arrives: TellCondition = { kind: "value_arrives" };
const allIn: TellCondition = { kind: "all_values_in" };

async function messages(ws: string, person: string) {
  const { data, error } = await db().from("deliveries").select("id, subject, body, workspace_id, recipient_id, tell_arrivals").eq("workspace_id", ws).eq("recipient_id", person).eq("kind", "alert").order("id");
  if (error) throw new Error(error.message);
  return opened("deliveries", ws, data);
}

/** Sara owns "Sales" and "Costs" in one Workflow with one Tell step; Ann sees both, Bob only Sales, Dan neither. */
async function setup(condition: TellCondition, opts: { approver?: boolean } = {}) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ann = await w.person("member");
  const bob = await w.person("member");
  const dan = await w.person("member");
  const ada = await w.person("member");
  const step: WorkflowStep = { type: "tell", id: "step-one-aaaa", condition, people: [ann, bob, dan], groups: [] };
  const steps: WorkflowStep[] = [...(opts.approver ? [{ type: "approve" as const, approvers: [ada], values: "every" as const }] : []), step, { type: "publish", lock: false }];
  const flow = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps });
  const metric = async (name: string, sees: string[]) => {
    const m = await w.metric(sara, { name });
    await setMetricWorkflow(w.actor(sara), m.id, flow);
    for (const user_id of sees) await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, user_id, role: "viewer" });
    return m;
  };
  const sales = await metric("Sales", [ann, bob, ...(opts.approver ? [ada] : [])]);
  const costs = await metric("Costs", [ann]);
  const put = async (m: { id: number }, v: number, o: { period?: string; imported?: boolean } = {}) => {
    await w.value(m.id, o.period ?? NOW, v, sara);
    await onValue(m.id, o.period ?? NOW, sara, { imported: o.imported });
  };
  return { w, sara, ann, bob, dan, ada, flow, sales, costs, put, step, told: (p: string) => messages(w.id, p) };
}

describe("a value arrives", () => {
  it("tells once per Metric and period, in one message, about what each person sees", async () => {
    const t = await setup(arrives);
    await t.put(t.sales, 111);
    await t.put(t.costs, 222);
    const [ann, ...more] = await t.told(t.ann);
    expect(more).toHaveLength(0);
    expect(ann).toMatchObject({ subject: "2 values are in", tell_arrivals: "arrives" });
    expect(ann.body).toContain("Sales");
    expect(ann.body).toContain("Costs");
    const [bob] = await t.told(t.bob);
    expect(bob.subject).toBe("Update: Sales");
    expect(`${bob.subject}${bob.body}`).not.toMatch(/Costs|222/);
    expect(await t.told(t.dan)).toHaveLength(0);
    // A replacement tells nothing again, not even after the message is on its way.
    expect(await archivedMetricHolds(ann as never)).toBeNull();
    await t.put(t.sales, 999);
    expect(await t.told(t.ann)).toHaveLength(1);
    expect(await t.told(t.bob)).toHaveLength(1);
    // The next period tells again, in a new message once this one has left.
    expect(await archivedMetricHolds(bob as never)).toBeNull();
    await t.put(t.sales, 5, { period: PREV });
    expect(await t.told(t.bob)).toHaveLength(2);
  });

  it("holds once per period when checks run at the same time", async () => {
    const t = await setup(arrives);
    await t.w.value(t.sales.id, NOW, 1, t.sara);
    await t.w.value(t.costs.id, NOW, 2, t.sara);
    await Promise.all([checkTells(t.sales.id), checkTells(t.costs.id), checkTells(t.sales.id), checkTells(t.costs.id)]);
    const told = await t.told(t.ann);
    expect(told).toHaveLength(1);
    expect(told[0].body).toContain("Sales");
    expect(told[0].body).toContain("Costs");
  });

  it("says nothing for an Import, nor for a later replacement of it", async () => {
    const t = await setup(arrives);
    await t.put(t.sales, 100, { imported: true });
    await t.put(t.sales, 101);
    expect(await t.told(t.ann)).toHaveLength(0);
  });

  it("says nothing about a period that counted before the step existed", async () => {
    const t = await setup(arrives);
    await saveWorkflow(t.w.actor(t.sara), t.flow, "Close", { dueWorkingDays: 2, steps: [{ type: "publish", lock: false }] });
    await t.put(t.sales, 100);
    await saveWorkflow(t.w.actor(t.sara), t.flow, "Close", { dueWorkingDays: 2, steps: [t.step, { type: "publish", lock: false }] });
    await t.put(t.sales, 101);
    expect(await t.told(t.ann)).toHaveLength(0);
  });

  it("waits for Approval", async () => {
    const t = await setup(arrives, { approver: true });
    await t.put(t.sales, 100);
    expect(await t.told(t.ann)).toHaveLength(0);
    const task = (await db().from("actions").select("id").eq("metric_id", t.sales.id).eq("purpose", "approval").eq("status", "open").single()).data!;
    await approve(t.w.id, task.id as number, t.ada);
    expect((await t.told(t.ann))[0].body).toContain("Sales");
  });

  it("checks sight again as the message leaves", async () => {
    const t = await setup(arrives);
    await t.put(t.sales, 111);
    await t.put(t.costs, 222);
    const unshare = (metricId: number, person: string) => db().from("shares").delete().eq("object_type", "metric").eq("object_id", metricId).eq("user_id", person);
    await unshare(t.costs.id, t.ann);
    await unshare(t.sales.id, t.bob);
    const ann = (await t.told(t.ann))[0];
    expect(await archivedMetricHolds(ann as never)).toBeNull();
    expect(`${ann.subject}${ann.body}`).not.toMatch(/Costs|222/);
    expect(ann.body).toContain("Sales");
    expect(await archivedMetricHolds((await t.told(t.bob))[0] as never)).toBe("Not sent.");
  });
});

describe("who may read a kept message", () => {
  const hidden = async (t: Awaited<ReturnType<typeof setup>>, id: number) => (await arrivalsNaming(t.w.id, t.ann, [id])).has(id);
  async function about() {
    const t = await setup(arrives);
    await t.put(t.sales, 111);
    await t.put(t.costs, 222);
    const [told] = await t.told(t.ann);
    expect(await hidden(t, told.id as number)).toBe(false);
    return { t, id: told.id as number };
  }

  it("is nobody once one of the Metrics it names is deleted, also with others left", async () => {
    const { t, id } = await about();
    const { error } = await db().from("metrics").delete().eq("id", t.costs.id);
    expect(error).toBeNull();
    expect(await hidden(t, id)).toBe(true);
  });

  it("is still decided by sight after the Workflow is deleted", async () => {
    const { t, id } = await about();
    const { error } = await db().from("workflows").delete().eq("id", t.flow);
    expect(error).toBeNull();
    expect(await hidden(t, id)).toBe(false);
    await db().from("shares").delete().eq("object_type", "metric").eq("object_id", t.costs.id).eq("user_id", t.ann);
    expect(await hidden(t, id)).toBe(true);
  });
});

describe("a kept message that quotes a Total", () => {
  it("keeps what the Total counted, and is hidden once that is closed to the person", async () => {
    const t = await setup(arrives);
    await t.put(t.sales, 111);
    await t.put(t.costs, 222);
    const noEffects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    const parts = [await t.w.metric(t.sara, { name: "Commit Ana", aggregation: "last" }), await t.w.metric(t.sara, { name: "Commit Eva", aggregation: "last" })];
    for (const m of parts) await t.w.value(m.id, NOW, 7, t.sara);
    const total = await createTotal(t.w.actor(t.sara), { name: "Commit", parts: parts.map((m) => m.id) }, noEffects);
    for (const id of [total.id, ...parts.map((m) => m.id)]) await share(t.w.actor(t.sara), "metric", id, t.ann, "viewer");
    const [ann] = await t.told(t.ann);
    const id = ann.id as number;
    const hidden = async () => (await arrivalsNaming(t.w.id, t.ann, [id])).has(id);
    // No Workflow can hold a Total or a formula today; the database is set by hand so that a named Metric reads one.
    const { error } = await db().from("metrics").update({ formula: `{${total.slug}}`, sources: [], inputs_checked: true }).eq("id", t.costs.id);
    expect(error).toBeNull();
    // Nothing kept yet: hidden.
    expect(await hidden()).toBe(true);
    expect(await archivedMetricHolds(ann as never)).toBeNull();
    expect((await db().from("deliveries").select("total_rests").eq("id", id).single()).data!.total_rests).toHaveProperty(String(t.costs.id));
    expect(await hidden()).toBe(false);
    await db().from("shares").delete().eq("object_type", "metric").eq("object_id", parts[1].id).eq("user_id", t.ann);
    expect(await hidden()).toBe(true);
  });
});

describe("all values are in", () => {
  it("tells once, only when every value counts, naming nothing a person cannot see", async () => {
    const t = await setup(allIn);
    await t.put(t.sales, 111);
    expect(await t.told(t.ann)).toHaveLength(0);
    expect(await t.told(t.bob)).toHaveLength(0);
    await t.put(t.costs, 222);
    const [ann, ...more] = await t.told(t.ann);
    expect(more).toHaveLength(0);
    expect(ann.tell_arrivals).toBe("all_in");
    expect(ann.subject).toContain("All values are in for");
    expect(ann.body).toContain("Costs");
    const [bob] = await t.told(t.bob);
    expect(`${bob.subject}${bob.body}`).not.toMatch(/Costs|222|costs|2 values/);
    expect(await t.told(t.dan)).toHaveLength(0);
    await t.put(t.costs, 333);
    await Promise.all([checkTells(t.sales.id), checkTells(t.costs.id)]);
    expect(await t.told(t.ann)).toHaveLength(1);
  });

  it("tells once when the last two values arrive at the same time", async () => {
    const t = await setup(allIn);
    await t.w.value(t.sales.id, NOW, 1, t.sara);
    await t.w.value(t.costs.id, NOW, 2, t.sara);
    await Promise.all([checkTells(t.sales.id), checkTells(t.costs.id)]);
    expect(await t.told(t.ann)).toHaveLength(1);
  });

  it("no longer says all when a value was withdrawn before the message left", async () => {
    const t = await setup(allIn);
    await t.put(t.sales, 111);
    await t.put(t.costs, 222);
    await db().from("observations").delete().eq("metric_id", t.costs.id).throwOnError();
    const [ann] = await t.told(t.ann);
    expect(await archivedMetricHolds(ann as never)).toBeNull();
    expect(ann.subject).toBe("Update: Sales");
    expect(`${ann.subject}${ann.body}`).not.toMatch(/All values|Costs|222/);
    // A row only hidden from the person changes nothing about what is true.
    const u = await setup(allIn);
    await u.put(u.sales, 111);
    await u.put(u.costs, 222);
    await db().from("shares").delete().eq("object_type", "metric").eq("object_id", u.costs.id).eq("user_id", u.ann);
    const [hers] = await u.told(u.ann);
    expect(await archivedMetricHolds(hers as never)).toBeNull();
    expect(hers.subject).toContain("All values are in for");
  });

  it("says nothing when an Import completes the period", async () => {
    const t = await setup(allIn);
    await t.put(t.sales, 1);
    await t.put(t.costs, 2, { imported: true });
    await t.put(t.costs, 3);
    expect(await t.told(t.ann)).toHaveLength(0);
  });
});
