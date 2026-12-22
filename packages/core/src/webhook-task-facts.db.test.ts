// What a full Task message says beyond its title (webhook-task-facts.ts; specs 0034 and 0037; GLOSSARY: Webhook, Task),
// against the database: only numbers that are final, only the latest words, no names beyond the author's, and nothing of
// it in a redacted message.
import { describe, expect, it, afterEach, vi } from "vitest";
import { db } from "./db";
import { ask, reply } from "./questions";
import { workspace } from "./test/db-fixtures";
import { taskFacts } from "./webhook-task-facts";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c().catch(() => {}); });

const PERIOD = "2026-10-01";
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ana = await w.person("member", { email: `ana-${w.id}@own.example.test` });
  const m = await w.metric(owner, { name: "Churn" });
  await w.share(m.id, ana);
  for (const [period, v] of [["2026-06-01", 1], ["2026-07-01", 2], ["2026-08-01", 3], ["2026-09-01", 4], [PERIOD, 5], ["2026-11-01", 99]] as const) await w.value(m.id, period, v, owner);
  const id = await ask(w.actor(owner), { metricId: m.id, period: PERIOD, assigneeId: ana, text: "Explain", kind: "task" });
  const facts = (purpose: unknown = null) => taskFacts(w.id, { actionId: id, metricId: m.id, period: PERIOD, due: "2026-11-27", purpose });
  const state = async (period: string, s: string) => { await db().from("period_states").insert({ workspace_id: w.id, metric_id: m.id, period_start: period, state: s }); };
  return { w, owner, ana, m, id, facts, state };
}

describe("taskFacts", () => {
  it("names the value of the Task's period, the three periods before it and the Workspace", async () => {
    const { facts } = await setup();
    const f = await facts();
    expect(f).toMatchObject({ periodLabel: "October 2026", dueLabel: "27 Nov", value: "5" });
    expect(f.history.map((h) => [h.period, h.value])).toEqual([["2026-09-01", "4"], ["2026-08-01", "3"], ["2026-07-01", "2"]]);
    expect(f.workspaceName).not.toBe("");
    expect(f.valueUpdated?.date).toBe(new Date().toISOString().slice(0, 10));
  });

  it("leaves out a number that waits for Approval or was asked for again", async () => {
    const { facts, state } = await setup();
    await state(PERIOD, "approval");
    await state("2026-09-01", "submitted");
    await state("2026-08-01", "asked");
    const f = await facts();
    expect(f.value).toBeNull();
    expect(f.figures).toBeNull();
    expect(f.valueUpdated).toBeNull();
    expect(f.history.map((h) => h.period)).toEqual(["2026-07-01", "2026-06-01"]);
  });

  it("carries the latest words of the Thread with the author's name and no address, and none for an Approval", async () => {
    const { w, ana, id, facts } = await setup();
    await reply(w.actor(ana, "member"), id, "First", null, { type: "app" });
    await reply(w.actor(ana, "member"), id, "Second", null, { type: "app" });
    const f = await facts();
    expect(f.comment?.text).toBe("Second");
    expect(JSON.stringify(f)).not.toContain("@own.example.test");
    expect((await facts("approval")).comment).toBeNull();
    expect((await facts("self_check")).comment).toBeNull();
  });

  it("has no numbers for an archived Metric", async () => {
    const { m, facts } = await setup();
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", m.id);
    expect(await facts()).toMatchObject({ value: null, figures: null, history: [] });
  });

  it("gives a Personal Webhook no numbers for a Metric its person does not see", async () => {
    const { w, m, id } = await setup();
    const bo = await w.person("member");
    const f = await taskFacts(w.id, { actionId: id, metricId: m.id, period: PERIOD, due: null, purpose: null }, bo);
    expect(f).toMatchObject({ value: null, target: null, figures: null, valueUpdated: null, history: [] });
  });

  it("gives no numbers calculated over offered ones that may not leave the members", async () => {
    const { w, ana, m, facts, id } = await setup();
    await db().from("metrics").update({ uses_offered_inputs: true, offered_inputs: [{ metric: m.id, offer: "00000000-0000-4000-8000-000000000000" }] }).eq("id", m.id).throwOnError();
    expect(await facts()).toMatchObject({ value: null, figures: null, history: [] });
    const personal = await taskFacts(w.id, { actionId: id, metricId: m.id, period: PERIOD, due: null, purpose: null }, ana);
    expect(personal).toMatchObject({ value: null, figures: null, history: [] });
  });

  it("holds back a quarter while one of its months is not final", async () => {
    const { w, owner, m, id, state } = await setup();
    const q = await w.metric(owner, { name: "Churn by quarter", period: "quarter", formula: `{${m.slug}} * 1` });
    for (const month of ["2026-04-01", "2026-05-01"]) await w.value(m.id, month, 1, owner);
    const facts = () => taskFacts(w.id, { actionId: id, metricId: q.id, period: "2026-07-01", due: null, purpose: null });
    const before = await facts();
    expect(before.value).not.toBeNull();
    expect(before.history.map((h) => h.period)).toContain("2026-04-01");
    await state("2026-08-01", "approval");
    await state("2026-05-01", "approval");
    const f = await facts();
    expect(f.value).toBeNull();
    expect(f.history.map((h) => h.period)).not.toContain("2026-04-01");
  });

  it("gives a Workspace Webhook no day of a value that rests on an input not shared with Everyone", async () => {
    const { w, owner, m, id } = await setup();
    const over = await w.metric(owner, { name: "Twice churn", formula: `{${m.slug}} * 2`, sources: [] });
    const f = await taskFacts(w.id, { actionId: id, metricId: over.id, period: PERIOD, due: null, purpose: null });
    expect(f.value).not.toBeNull();
    expect(f.valueUpdated).toBeNull();
  });

  it("gives a Workspace Webhook no numbers that rest on a Total with a part not shared with Everyone", async () => {
    const { w, owner, m, id } = await setup();
    const other = await w.metric(owner, { name: "Churn elsewhere" });
    await w.value(other.id, PERIOD, 7, owner);
    const total = await w.metric(owner, { name: "Churn in all", sources: [], formula: "{-}", total_targets: "own" });
    await db().from("total_parts").insert([m, other].map((p) => ({ total_id: total.id, part_id: p.id, workspace_id: w.id, first_period: "2026-01-01" }))).throwOnError();
    const over = await w.metric(owner, { name: "Twice churn in all", formula: `{${total.slug}} * 2`, sources: [], inputs_checked: true });
    for (const metric of [total, over]) {
      const f = await taskFacts(w.id, { actionId: id, metricId: metric.id, period: PERIOD, due: null, purpose: null });
      expect(f).toMatchObject({ value: null, target: null, figures: null, history: [] });
    }
  });
});
