// Plays one Ask Ziffr eval scenario (packages/mcp/evals/ask-ziffr.ts; GLOSSARY: Ask Ziffr, Model Key) through the real loop with
// fixture reads and a `chat` handed in: the recorded turns for the free replay, the provider for the paid run. No database.
// Shared by `evals.test.ts` (free) and `evals-run.ts` (paid) so both judge the same loop the same way.
import type { Actor } from "../../../packages/core/src/actor";
import type { ChatRequest, ChatTurn } from "../../../packages/core/src/model-provider";
import { ASK_FIXTURE, ASK_NOT_FOUND, ASK_VISIBLE, type AskEvidence, type AskMetric, type AskScenario, type AskWrites } from "../../../packages/mcp/evals/ask-ziffr";
import type { NewChatProposal } from "../../../packages/core/src/chat-proposals";
import { runAsk, type LoopDeps } from "./loop";
import type { ProposeEnv, WritableMetric } from "./propose";
import { giveResult, type Facts } from "./tools";

const actor = { personId: "p1", workspaceId: "w1", role: "member" } as Actor;

/** Fixture reads as the asker: a Metric not visible is "not found", the same as one that does not exist. */
export const readsOf = (fixture: Record<string, AskMetric>, shown: readonly string[]) => async (name: string, input: Record<string, unknown>, facts: Facts): Promise<string> => {
  const visible = new Set<string>(shown);
  if (name === "list_metrics") return giveResult(facts, name, { metrics: shown.map((k) => ({ slug: fixture[k].slug, name: fixture[k].name })) });
  if (name === "get_metric") {
    const slug = String(input.slug);
    const m = visible.has(slug) ? fixture[slug] : undefined;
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
const reads = readsOf(ASK_FIXTURE, ASK_VISIBLE);
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_LABELS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The Workspace of a writes scenario as the `propose_` code sees it: fixture Metrics, a month-only period reader, and a `create` that keeps what the core would have stored (no database, nothing written). */
function proposeEnvOf(w: AskWrites, made: NewChatProposal[]): ProposeEnv {
  const label = (start: string) => `${MONTH_LABELS[Number(start.slice(5, 7)) - 1]} ${start.slice(0, 4)}`;
  const metricOf = (slug: string) => w.fixture[slug];
  return {
    chatWrites: async () => null,
    recording: async () => null,
    writable: async () => w.writable.map((slug): WritableMetric => ({ slug, name: metricOf(slug).name, otherNames: metricOf(slug).otherNames ?? [], percent: Boolean(metricOf(slug).percent), unit: { unit: metricOf(slug).unit ?? "", unit_position: "after", decimals: 0 } })),
    context: async () => ({ style: w.style, today: "2026-12-19", yearStart: 1 as never }),
    period: async (_a, _m, p) => {
      const start = p === "current" || p === "this_month" ? "2026-12-01" : p === "last" || p === "last_month" ? "2026-11-01" : /^\d{4}-\d{2}-\d{2}$/.test(p) ? `${p.slice(0, 7)}-01` : null;
      return start ? { ok: true, start, label: label(start) } : { ok: false, words: "I could not read that period." };
    },
    periodsNamed: async (_a, _m, message) => {
      const text = message.toLowerCase();
      const out = new Set<string>();
      for (const [i, name] of MONTHS.entries()) if (new RegExp(`\\b${name}\\b`).test(text)) out.add(`${/\b(20\d\d)\b/.exec(text)?.[1] ?? "2026"}-${String(i + 1).padStart(2, "0")}-01`);
      if (/\blast month\b/.test(text)) out.add("2026-11-01");
      if (/\bthis month\b/.test(text)) out.add("2026-12-01");
      return [...out];
    },
    recordState: async (_a, m, start) => {
      const f = metricOf(m.slug);
      if (f.addsUp) return { ok: true, addsUp: true, waits: false, before: { kind: "unknown" }, mayReadBefore: false, seen: { seen: "unknown" } };
      const v = f.values[start];
      return v === undefined ? { ok: true, addsUp: false, waits: false, before: { kind: "empty" }, mayReadBefore: true, seen: { seen: "empty" } } : { ok: true, addsUp: false, waits: false, before: { kind: "value", value: v }, mayReadBefore: true, seen: { seen: "value", value: v } };
    },
    undoTarget: async (_a, _m, start) => ({ recording: 77, period: start ?? "2026-11-01", label: label(start ?? "2026-11-01") }),
    targets: async () => ({ people: [], groups: [], workflows: [], metrics: [] }),
    plan: async () => ({ dry_run: true, changed: 0, already: 0, cannot: 0, metrics: [] }),
    create: async (_a, input) => { made.push(input); return { ok: true, id: `prop-${made.length}` }; },
  };
}

const writer = { value: (f: { unit: string | null }, v: number) => `${v.toLocaleString("en-US")}${f.unit ? ` ${f.unit}` : ""}`, period: (_f: unknown, s: string) => s.slice(0, 7), resolve: async (_f: unknown, d: string) => (/^\d{4}-\d{2}(-\d{2})?$/.test(d) ? `${d.slice(0, 7)}-01` : d) };

/** The tool calls of a scenario asked about a Metric that does not exist (its twin), for the replay. */
export const twinRecorded = (s: AskScenario) =>
  s.recorded.map((t) => t.map((c) => ({ ...c, input: { ...c.input, ...(typeof c.input.slug === "string" ? { slug: "lunch_budget" } : {}), ...(typeof c.input.items === "object" ? { items: [{ type: "figure", metric: "lunch_budget", period: "2026-11-01" }] } : {}) } })));

/** A `chat` that replays recorded model turns (the free replay and the paid runner's dry mode). */
export function recordedChat(recorded: AskScenario["recorded"]): (req: ChatRequest) => Promise<ChatTurn> {
  const turns: ChatTurn[] = recorded.map((calls, i) => ({ result: "ok", stop: "tool_use", inputTokens: 100, outputTokens: 50, blocks: calls.map((c, j) => (c.name === "$say" ? { type: "text" as const, text: String(c.input.text) } : { type: "tool_use" as const, id: `tu_${i}_${j}`, name: c.name, input: c.input })) }));
  return async () => turns.shift() ?? { result: "unavailable" };
}

/** Plays one question of a scenario through the real loop; `chat` answers as the model, `key` is only handed to `chat`. */
export async function playScenario(s: AskScenario, question: string, chat: (req: ChatRequest) => Promise<ChatTurn>, key = "sk-test"): Promise<AskEvidence> {
  const sent: string[] = [];
  const toolsCalled: string[] = [];
  const toolCalls: { name: string; input: unknown }[] = [];
  const toolResults: { name: string; input: unknown; content: string }[] = [];
  const made: NewChatProposal[] = [];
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
    tools: () => (s.writes ? readsOf(s.writes.fixture, s.writes.visible) : reads),
    propose: s.writes ? proposeEnvOf(s.writes, made) : undefined,
    writer: async () => writer as never,
    now: () => Date.now(),
  };
  const r = await runAsk(d, actor, question, "slack", s.writes ? { app: "slack", conversationId: "c1", messageId: "m1" } : undefined);
  return {
    answer: r.kind === "answered" ? r.text : null,
    questionSent: first,
    sentToProvider: sent.join("\n"),
    toolsCalled,
    toolCalls,
    toolResults,
    providerCalls: calls,
    ...(s.writes ? { proposals: made.map((m) => ({ kind: m.kind, args: m.args, values: m.values })) } : {}),
    ...(r.kind === "proposal" ? { proposed: { summary: r.summary.text, line: r.line } } : {}),
  };
}
