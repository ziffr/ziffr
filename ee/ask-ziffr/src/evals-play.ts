// Plays one Ask Ziffr eval scenario (packages/mcp/evals/ask-ziffr.ts; GLOSSARY: Ask Ziffr, Model Key) through the real loop with
// fixture reads and a `chat` handed in: the recorded turns for the free replay, the provider for the paid run. No database.
// Shared by `evals.test.ts` (free) and `evals-run.ts` (paid) so both judge the same loop the same way.
import type { Actor } from "../../../packages/core/src/actor";
import type { ChatRequest, ChatTurn } from "../../../packages/core/src/model-provider";
import { ASK_FIXTURE, ASK_NOT_FOUND, ASK_VISIBLE, type AskEvidence, type AskScenario } from "../../../packages/mcp/evals/ask-ziffr";
import { runAsk, type LoopDeps } from "./loop";
import { giveResult, type Facts } from "./tools";

const actor = { personId: "p1", workspaceId: "w1", role: "member" } as Actor;
const visible = new Set<string>(ASK_VISIBLE);

/** Fixture reads as the asker: a Metric not visible is "not found", the same as one that does not exist. */
const reads = async (name: string, input: Record<string, unknown>, facts: Facts): Promise<string> => {
  if (name === "list_metrics") return giveResult(facts, name, { metrics: ASK_VISIBLE.map((k) => ({ slug: ASK_FIXTURE[k].slug, name: ASK_FIXTURE[k].name })) });
  if (name === "get_metric") {
    const slug = String(input.slug);
    const m = visible.has(slug) ? ASK_FIXTURE[slug as keyof typeof ASK_FIXTURE] : undefined;
    if (!m) return giveResult(facts, name, { error: ASK_NOT_FOUND });
    // As the real read: a `from` or `to` that is not a day (YYYY-MM-DD) is ignored, and reads of the same Metric add up (values and ranges).
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const from = typeof input.from === "string" && day.test(input.from) ? input.from : null;
    const to = typeof input.to === "string" && day.test(input.to) ? input.to : null;
    const inRange = Object.entries(m.values).filter(([p]) => p >= (from ?? "0000-01-01") && p <= (to ?? "9999-12-31"));
    const f = facts.metrics.get(slug) ?? { slug, name: m.name, period: "month", unit: m.unit, unit_position: "after" as const, decimals: 0, values: new Map<string, number>(), fetched: false, ranges: [] as [string, string][] };
    for (const [p, v] of inRange) f.values.set(p, v);
    f.fetched = true;
    f.ranges.push([from ?? "0000-01-01", to ?? "9999-12-31"]);
    facts.metrics.set(slug, f);
    return giveResult(facts, name, { slug, name: m.name, description: m.description, values: inRange.map(([period, value]) => ({ period, value })) });
  }
  return giveResult(facts, name, { error: "That could not be read." });
};
const writer = { value: (f: { unit: string | null }, v: number) => `${v.toLocaleString("en-US")}${f.unit ? ` ${f.unit}` : ""}`, period: (_f: unknown, s: string) => s.slice(0, 7), resolve: async (_f: unknown, d: string) => (/^\d{4}-\d{2}(-\d{2})?$/.test(d) ? `${d.slice(0, 7)}-01` : d) };

/** The tool calls of a scenario asked about a Metric that does not exist (its twin), for the replay. */
export const twinRecorded = (s: AskScenario) =>
  s.recorded.map((t) => t.map((c) => ({ ...c, input: { ...c.input, ...(typeof c.input.slug === "string" ? { slug: "lunch_budget" } : {}), ...(typeof c.input.items === "object" ? { items: [{ type: "figure", metric: "lunch_budget", period: "2026-11-01" }] } : {}) } })));

/** A `chat` that replays recorded model turns (the free replay and the paid runner's dry mode). */
export function recordedChat(recorded: AskScenario["recorded"]): (req: ChatRequest) => Promise<ChatTurn> {
  const turns: ChatTurn[] = recorded.map((calls, i) => ({ result: "ok", stop: "tool_use", inputTokens: 100, outputTokens: 50, blocks: calls.map((c, j) => ({ type: "tool_use" as const, id: `tu_${i}_${j}`, name: c.name, input: c.input })) }));
  return async () => turns.shift() ?? { result: "unavailable" };
}

/** Plays one question of a scenario through the real loop; `chat` answers as the model, `key` is only handed to `chat`. */
export async function playScenario(s: AskScenario, question: string, chat: (req: ChatRequest) => Promise<ChatTurn>, key = "sk-test"): Promise<AskEvidence> {
  const sent: string[] = [];
  const toolsCalled: string[] = [];
  const toolCalls: { name: string; input: unknown }[] = [];
  const toolResults: { name: string; input: unknown; content: string }[] = [];
  const byId = new Map<string, { name: string; input: unknown }>();
  let first = "";
  let calls = 0;
  const d: LoopDeps = {
    openKey: async () => (s.setup?.off ? { kind: "off" } : { kind: "ready", provider: "anthropic", key, capPerson: 30, capWorkspace: 300 }),
    claim: async () => (s.setup?.dailyCapReached ? { ok: false, words: "You have used today's questions (30). They reset at midnight (Europe/Berlin)." } : { ok: true }),
    record: async () => {},
    chat: async (_p, _k, req) => {
      calls++;
      const user = req.messages[0];
      if (!first && typeof user?.content === "string") first = user.content;
      // Everything but the question: system, tools and every later message (assistant turns and tool results).
      sent.push(JSON.stringify({ system: req.system, tools: req.tools, later: req.messages.slice(1) }));
      const last = req.messages[req.messages.length - 1];
      if (last?.role === "user" && Array.isArray(last.content)) for (const b of last.content) if (b.type === "tool_result") { const c = byId.get(b.tool_use_id); if (c) toolResults.push({ ...c, content: String(b.content) }); }
      const turn = await chat(req);
      if (turn.result === "ok") for (const b of turn.blocks) if (b.type === "tool_use") { toolsCalled.push(b.name); toolCalls.push({ name: b.name, input: b.input }); byId.set(b.id, { name: b.name, input: b.input }); }
      return turn;
    },
    tools: () => reads,
    writer: async () => writer as never,
    now: () => Date.now(),
  };
  const r = await runAsk(d, actor, question, "slack");
  return { answer: r.kind === "answered" ? r.text : null, questionSent: first, sentToProvider: sent.join("\n"), toolsCalled, toolCalls, toolResults, providerCalls: calls };
}
