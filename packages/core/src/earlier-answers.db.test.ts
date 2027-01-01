// Earlier answers against the real database (spec 0153; GLOSSARY: Earlier answers): a person gets back only their own questions, never
// one naming a Metric they no longer see, no result is stored, and junk is not kept. Each refusal is paired with a call that succeeds.
import { afterEach, describe, expect, it, vi } from "vitest";
import { creatorOf, Forbidden, type Actor } from "./actor";
import { PAID_ANALYSES } from "./analyses-gate";
import * as lockedModule from "./analyses-locked";
import * as recipesModule from "./analyses-save";
import { db } from "./db";
import { earlierAnswers, MOST_ANSWERS, rememberAnswer } from "./earlier-answers";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

async function setup() {
  const w = await workspace("Earlier answers");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const owner = await w.person("owner");
  const member = await w.person("member");
  const metric = await w.metric(owner, { name: "Churn", formula: null });
  const as = (personId: string, role: Actor["role"]): Actor => ({ workspaceId: w.id, personId, role });
  return { w, metric, owner: as(owner, "owner"), member: as(member, "member") };
}
const ask = (id: number) => ({ question: "usual", metricIds: [id], slots: { metric: [id] }, settings: { value: 4 } });

describe("earlier answers", () => {
  it("keeps a person's own question, newest first and once, and nobody else sees it", async () => {
    const { owner, member, metric } = await setup();
    await rememberAnswer(owner, ask(metric.id));
    await rememberAnswer(owner, ask(metric.id));
    expect(await earlierAnswers(owner)).toEqual([{ ...ask(metric.id), names: ["Churn"] }]);
    expect(await earlierAnswers(member)).toEqual([]);
  });

  it("gives an Actor made from a key nothing and keeps nothing for it", async () => {
    const { owner, metric, w } = await setup();
    await rememberAnswer(creatorOf(owner), ask(metric.id));
    expect((await db().from("analysis_answers").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    await rememberAnswer(owner, ask(metric.id));
    expect(await earlierAnswers(owner)).toHaveLength(1);
    expect(await earlierAnswers(creatorOf(owner))).toEqual([]);
  });

  it("shows nothing of a question once one of its Metrics is gone from the person's sight", async () => {
    const { owner, metric } = await setup();
    await rememberAnswer(owner, ask(metric.id));
    expect(await earlierAnswers(owner)).toHaveLength(1);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", metric.id);
    expect(await earlierAnswers(owner)).toEqual([]);
  });

  it("does not keep a Metric the person does not see, junk, or a result", async () => {
    const { owner, metric, w } = await setup();
    const other = await setup();
    await rememberAnswer(owner, ask(other.metric.id));
    await rememberAnswer(owner, { ...ask(metric.id), question: "nonsense" });
    await rememberAnswer(owner, { ...ask(metric.id), slots: { metric: [other.metric.id] } });
    await rememberAnswer(owner, { ...ask(metric.id), settings: { value: "x".repeat(100) } });
    expect((await db().from("analysis_answers").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    await rememberAnswer(owner, { ...ask(metric.id), takeaway: "Churn is high." });
    expect(JSON.stringify((await db().from("analysis_answers").select("*").eq("workspace_id", w.id)).data)).not.toContain("high");
  });

  it("leaves out a question the plan no longer includes", async () => {
    const { owner, metric } = await setup();
    await rememberAnswer(owner, { question: "forecast", metricIds: [metric.id] });
    await rememberAnswer(owner, { question: PAID_ANALYSES[0], metricIds: [metric.id] });
    await rememberAnswer(owner, { question: "recipe:1", metricIds: [metric.id] });
    expect(await earlierAnswers(owner)).toHaveLength(3);
    const locked = vi.spyOn(lockedModule, "lockedAnalyses").mockResolvedValue(new Set([PAID_ANALYSES[0]]));
    const none = vi.spyOn(recipesModule, "assertRecipesAllowed").mockRejectedValue(new Forbidden("no recipes"));
    cleanups.push(async () => { locked.mockRestore(); none.mockRestore(); });
    expect((await earlierAnswers(owner)).map((a) => a.question)).toEqual(["forecast"]);
  });

  it("keeps no more than the newest ones", async () => {
    const { owner, metric, w } = await setup();
    for (let i = 0; i < MOST_ANSWERS + 2; i++) await rememberAnswer(owner, { question: `recipe:${i + 1}`, metricIds: [metric.id] });
    expect((await db().from("analysis_answers").select("id").eq("workspace_id", w.id)).data).toHaveLength(MOST_ANSWERS);
  });
});
