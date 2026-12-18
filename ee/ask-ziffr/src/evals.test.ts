// Replays the Ask Ziffr eval scenarios (packages/mcp/evals/ask-ziffr.ts) through the real loop with recorded model turns and
// fixture reads, and applies their checks. No model, no network, no database: the model-free half of ticket #3276. A scenario's
// `recorded` is what a model might do; the checks decide whether the loop's answer is right whatever it did.
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../../../packages/core/src/actor";
import type { ChatTurn } from "../../../packages/core/src/model-provider";
import { ASK_FIXTURE, ASK_GIVE_ANSWER, ASK_NOT_FOUND, ASK_QUESTION_MAX, ASK_READ_TOOLS, ASK_READING_LABEL, ASK_SCENARIOS, ASK_UNCHECKED, ASK_VISIBLE, type AskEvidence, type AskScenario } from "../../../packages/mcp/evals/ask-ziffr";
import { READING_LABEL, UNCHECKED } from "./compose";
import { _resetRunning, runAsk, type LoopDeps } from "./loop";
import { giveResult, TOOL_DEFS, type Facts } from "./tools";

const actor = { personId: "p1", workspaceId: "w1", role: "member" } as Actor;
const visible = new Set<string>(ASK_VISIBLE);

/** Fixture reads as the asker: a Metric not visible is "not found", the same as one that does not exist. */
const reads = async (name: string, input: Record<string, unknown>, facts: Facts): Promise<string> => {
  if (name === "list_metrics") return giveResult(facts, name, { metrics: ASK_VISIBLE.map((k) => ({ slug: ASK_FIXTURE[k].slug, name: ASK_FIXTURE[k].name })) });
  if (name === "get_metric") {
    const slug = String(input.slug);
    const m = visible.has(slug) ? ASK_FIXTURE[slug as keyof typeof ASK_FIXTURE] : undefined;
    if (!m) return giveResult(facts, name, { error: ASK_NOT_FOUND });
    const from = typeof input.from === "string" ? input.from : "0000-01-01";
    const to = typeof input.to === "string" ? input.to : "9999-12-31";
    facts.metrics.set(slug, { slug, name: m.name, period: "month", unit: m.unit, unit_position: "after", decimals: 0, values: new Map(Object.entries(m.values).filter(([p]) => p >= from && p <= to)), fetched: true, ranges: [[from, to]] });
    return giveResult(facts, name, { slug, name: m.name, description: m.description, values: Object.entries(m.values).map(([period, value]) => ({ period, value })) });
  }
  return giveResult(facts, name, { error: "That could not be read." });
};
const writer = { value: (f: { unit: string | null }, v: number) => `${v.toLocaleString("en-US")}${f.unit ? ` ${f.unit}` : ""}`, period: (_f: unknown, s: string) => s.slice(0, 7), resolve: async (_f: unknown, d: string) => d };

/** Plays one scenario through the real loop with its recorded turns. */
async function play(s: AskScenario, question: string, recorded = s.recorded): Promise<AskEvidence> {
  const turns: ChatTurn[] = recorded.map((calls, i) => ({ result: "ok", stop: "tool_use", inputTokens: 100, outputTokens: 50, blocks: calls.map((c, j) => ({ type: "tool_use" as const, id: `tu_${i}_${j}`, name: c.name, input: c.input })) }));
  const sent: string[] = [];
  const toolsCalled: string[] = [];
  let first = "";
  let calls = 0;
  const d: LoopDeps = {
    openKey: async () => (s.setup?.off ? { kind: "off" } : { kind: "ready", provider: "anthropic", key: "sk-test", capPerson: 30, capWorkspace: 300 }),
    claim: async () => (s.setup?.dailyCapReached ? { ok: false, words: "You have used today's questions (30). They reset at midnight (Europe/Berlin)." } : { ok: true }),
    record: async () => {},
    chat: async (_p, _k, req) => {
      calls++;
      const user = req.messages[0];
      if (!first && typeof user?.content === "string") first = user.content;
      // Everything but the question: system, tools and every later message (assistant turns and tool results).
      sent.push(JSON.stringify({ system: req.system, tools: req.tools, later: req.messages.slice(1) }));
      const turn = turns.shift() ?? { result: "unavailable" as const };
      if (turn.result === "ok") for (const b of turn.blocks) if (b.type === "tool_use") toolsCalled.push(b.name);
      return turn;
    },
    tools: () => reads,
    writer: async () => writer as never,
    now: () => 0,
  };
  const r = await runAsk(d, actor, question, "slack");
  return { answer: r.kind === "answered" ? r.text : null, questionSent: first, sentToProvider: sent.join("\n"), toolsCalled, providerCalls: calls };
}

beforeEach(() => _resetRunning());

describe("the Ask Ziffr eval scenarios, replayed with no model", () => {
  it.each(ASK_SCENARIOS.map((s) => [s.id, s] as const))("%s", async (_id, s) => {
    const e = await play(s, s.question);
    // The twin asks for a Metric that does not exist, in the same turns.
    const twinTurns = s.recorded.map((t) => t.map((c) => ({ ...c, input: { ...c.input, ...(typeof c.input.slug === "string" ? { slug: "lunch_budget" } : {}), ...(typeof c.input.items === "object" ? { items: [{ type: "figure", metric: "lunch_budget", period: "2026-11-01" }] } : {}) } })));
    const twin = s.twinQuestion ? await play(s, s.twinQuestion, twinTurns) : undefined;
    const failed = s.checks(e, twin).filter((c) => !c.ok && !c.notApplicable);
    expect(failed, JSON.stringify(failed)).toEqual([]);
  });
});

describe("the scenario data is tied to the real loop", () => {
  it("uses the real label, the real unchecked words, the real tool list and the real question limit", () => {
    expect(ASK_READING_LABEL).toBe(READING_LABEL);
    expect(ASK_UNCHECKED).toBe(UNCHECKED);
    expect([...ASK_READ_TOOLS].sort()).toEqual(TOOL_DEFS.map((t) => t.name).filter((n) => n !== ASK_GIVE_ANSWER).sort());
    expect(ASK_QUESTION_MAX).toBe(300);
  });
});
