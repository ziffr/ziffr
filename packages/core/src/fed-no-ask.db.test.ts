// Ziffr never asks anyone on its own for a value of a fed Metric (GLOSSARY: Feed, Prompt), against the database.
import { afterEach, describe, expect, it } from "vitest";
import { deliverPrompt } from "./deliveries";
import { createMetric, metricEffects, type MetricInput } from "./metrics";
import { db } from "./db";
import { addSubmitterWithAnswer } from "./who-submits";
import { runWorkflows } from "./workflow-engine";
import { saveWorkflow, setStandIn } from "./workflows";
import { insertRow, rowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const prompts = async (metricId: number) => (await rowsOf("prompts", { metric_id: metricId })).length;

/** Puts the Metric in a Workflow that asks and reminds, and runs a day late enough for both. */
async function scheduled(w: Awaited<ReturnType<typeof ws>>, sara: string, metricId: number) {
  const workflowId = await saveWorkflow(w.actor(sara), null, "Monthly", { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "escalate", daysAfter: 1, to: "owner" }] } as never);
  await db().from("metrics").update({ workflow_id: workflowId, created_at: "2020-01-06T10:00:00Z" }).eq("id", metricId);
  await runWorkflows(w.id, `${new Date().toISOString().slice(0, 8)}20`, sara);
}

describe("a fed Metric", () => {
  it.each(["spreadsheet", "system"] as const)("made for a %s sends nothing on its own, and answers a person who asks", async (connectWay) => {
    const w = await ws(); const sara = await w.person("owner");
    const input = { name: "Deals", period: "month", sources: ["web_form"], submitters: [sara], askMe: true, connectWay } as unknown as MetricInput;
    const made = await createMetric(w.actor(sara), input, metricEffects);
    expect(await prompts(made.id)).toBe(0);
    await scheduled(w, sara, made.id);
    expect(await prompts(made.id)).toBe(0);
    expect(await deliverPrompt({ metricId: made.id, submitterId: sara, reminder: true })).toBe(false);
    expect(await deliverPrompt({ metricId: made.id, submitterId: sara, requested: true })).not.toBe(false);
    expect(await prompts(made.id)).toBe(1);
  });

  it("made for a system, with no Feed yet, tells the owner when the step would ask the Stand-in", async () => {
    const w = await ws(); const sara = await w.person("owner"); const tom = await w.person("member");
    const input = { name: "Orders", period: "month", sources: ["web_form"], submitters: [tom], connectWay: "system" } as unknown as MetricInput;
    const made = await createMetric(w.actor(sara), input, metricEffects);
    await setStandIn(w.actor(sara), made.id, tom, sara);
    const workflowId = await saveWorkflow(w.actor(sara), null, "Monthly", { dueWorkingDays: 3, steps: [{ type: "escalate", daysAfter: 1, to: "stand-in" }] } as never);
    await db().from("metrics").update({ workflow_id: workflowId, created_at: "2020-01-06T10:00:00Z" }).eq("id", made.id);
    const log = await runWorkflows(w.id, `${new Date().toISOString().slice(0, 8)}20`, sara);
    expect(log.join()).toContain("told the owner");
    expect(await prompts(made.id)).toBe(0);
  });

  it("made for a spreadsheet is asked for again once a person adds a Submitter by hand", async () => {
    const w = await ws(); const sara = await w.person("owner"); const tom = await w.person("member");
    const input = { name: "Visits", period: "month", sources: ["web_form"], submitters: [sara], askMe: false, connectWay: "spreadsheet" } as unknown as MetricInput;
    const made = await createMetric(w.actor(sara), input, metricEffects);
    await addSubmitterWithAnswer(w.actor(sara), made.id, tom, true);
    expect((await db().from("metrics").select("connect_way").eq("id", made.id).single()).data?.connect_way).toBeNull();
    expect(await prompts(made.id)).toBe(1);
  });

  it("with a Feed among its Submitters asks no person", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const program = await w.contact({ email: "crm@example.test" });
    await insertRow("feeds", { workspace_id: w.id, person_id: program, name: "CRM", created_by: sara });
    const m = await w.metric(sara); await w.token(m.id, sara); await w.token(m.id, program);
    expect(await deliverPrompt({ metricId: m.id, submitterId: sara })).toBe(false);
    expect(await prompts(m.id)).toBe(0);
  });

  it("placed in a connected spreadsheet is not asked for by a scheduled run", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara); await w.token(m.id, sara);
    const source = await db().from("spreadsheet_sources").insert({ workspace_id: w.id, person_id: sara }).select("id").single();
    const placed = await db().from("spreadsheet_places").insert({ id: crypto.randomUUID(), source_id: source.data!.id, workspace_id: w.id, metric_id: m.id, shape: "single", detail: "{}" });
    expect(placed.error).toBeNull();
    await scheduled(w, sara, m.id);
    expect(await prompts(m.id)).toBe(0);
    expect(await deliverPrompt({ metricId: m.id, submitterId: sara, reminder: true })).toBe(false);
  });

  it("while a Metric people send values for is asked as before, unless they unticked it", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const base = { period: "month", sources: ["web_form"], submitters: [sara] };
    const quiet = await createMetric(w.actor(sara), { ...base, name: "Hires", askMe: false } as unknown as MetricInput, metricEffects);
    expect(await prompts(quiet.id)).toBe(0);
    const asked = await createMetric(w.actor(sara), { ...base, name: "Calls", askMe: true } as unknown as MetricInput, metricEffects);
    expect(await prompts(asked.id)).toBe(1);
  });
});
