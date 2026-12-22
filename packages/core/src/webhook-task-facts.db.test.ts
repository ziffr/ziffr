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
  });

  it("leaves out a number that waits for Approval or was asked for again", async () => {
    const { facts, state } = await setup();
    await state(PERIOD, "approval");
    await state("2026-09-01", "submitted");
    await state("2026-08-01", "asked");
    const f = await facts();
    expect(f.value).toBeNull();
    expect(f.figures).toBeNull();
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
});
