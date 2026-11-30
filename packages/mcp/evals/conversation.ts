// One conversation of an eval (tickets #614 and #1497; GLOSSARY: Access Key, Metric): the model, the tools of a
// connected MCP server and a scripted person, until the script has nothing more to say, the token cap is reached or
// time is up. It knows nothing of the database or the app, so the free tests play it with a made-up model.
import type Anthropic from "@anthropic-ai/sdk";
import type { ToolCall } from "./state";
import { addUsage, noUsage, totalTokens, usageOf, type Usage } from "./usage";

/** The part of the Anthropic client a conversation uses; a test hands in its own. */
export type ModelClient = { messages: { create: (body: Anthropic.MessageCreateParamsNonStreaming, options?: { timeout?: number }) => PromiseLike<Anthropic.Message> } };
/** What a conversation needs of the MCP server. */
export type ToolServer = {
  instructions: string;
  tools: Anthropic.Tool[];
  /** The tools that say they only read. */
  readOnly: Set<string>;
  call: (name: string, args: Record<string, unknown>) => Promise<{ text: string; isError: boolean }>;
};
/** The scripted person: their request, then their answer after turn `turn` (0 is the first), or null to stop. */
export type Person = { opening: string; reply: (turn: number, words: string) => string | null };

/** The most the whole run may spend: every token spent so far is counted against `cap`. */
export class Meter {
  spent: Usage = noUsage();
  constructor(readonly cap: number | null = null) {}
  /** Whether no further model call may be made. */
  reached() {
    return this.cap !== null && totalTokens(this.spent) >= this.cap;
  }
}

/** What was said and done. `finished` is false when the conversation was cut short, and `note` says why. */
export type Played = {
  words: string[]; said: string[]; calls: ToolCall[]; toolAnswers: string[]; toolErrors: string[];
  turns: number; questions: number; usage: Usage; finished: boolean; note: string;
};

/** What a conversation runs with: `deadline` is a time in milliseconds after which no further model call is made. */
export type Limits = { anthropic: ModelClient; model: string; meter: Meter; deadline: number };

// Most model calls in one turn, so a looping assistant ends the scenario instead of the budget.
const CALLS_PER_TURN_MAX = 15;
const CALL_TIMEOUT_MS = 120_000;

const textOf = (content: Anthropic.ContentBlock[]) => content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();

/** Why no further model call may be made, or "". */
const stop = (o: Limits) => (o.meter.reached() ? "token cap reached" : Date.now() >= o.deadline ? "time limit reached" : "");

// Tools and instructions are the same for every scenario, so they are cached across the whole run; the top-level
// marker caches the conversation so far for its next call.
async function ask(server: ToolServer, messages: Anthropic.MessageParam[], played: Played, o: Limits) {
  const body: Anthropic.MessageCreateParamsNonStreaming = {
    model: o.model, max_tokens: 8000, tools: server.tools, messages: [...messages], cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: server.instructions, cache_control: { type: "ephemeral" } }],
  };
  const res = await o.anthropic.messages.create(body, { timeout: Math.max(1000, Math.min(CALL_TIMEOUT_MS, o.deadline - Date.now())) });
  const used = usageOf(o.model, res.usage);
  played.usage = addUsage(played.usage, used);
  o.meter.spent = addUsage(o.meter.spent, used);
  return res;
}

async function runTools(server: ToolServer, content: Anthropic.ContentBlock[], played: Played): Promise<Anthropic.ToolResultBlockParam[]> {
  const results: Anthropic.ToolResultBlockParam[] = [];
  for (const use of content) {
    if (use.type !== "tool_use") continue;
    const args = use.input as Record<string, unknown>;
    const { text, isError } = await server.call(use.name, args);
    played.calls.push({ name: use.name, args, turn: played.turns, readOnly: server.readOnly.has(use.name), ok: !isError });
    played.toolAnswers.push(text);
    if (isError) played.toolErrors.push(`${use.name}: ${text.slice(0, 300)}`);
    results.push({ type: "tool_result", tool_use_id: use.id, content: text, is_error: isError });
  }
  return results;
}

// One turn: model calls and tool calls until the assistant answers. Returns what it said; `played.note` says why a
// turn did not end well.
async function turn(server: ToolServer, messages: Anthropic.MessageParam[], played: Played, o: Limits): Promise<string> {
  let words = "";
  for (let call = 0; ; call++) {
    const halt = stop(o);
    if (halt) {
      played.note = halt;
      played.finished = false;
      return words;
    }
    const res = await ask(server, messages, played, o);
    messages.push({ role: "assistant", content: res.content });
    words = textOf(res.content);
    if (res.stop_reason !== "tool_use") {
      if (res.stop_reason !== "end_turn") played.note = `stopped: ${res.stop_reason}`;
      return words;
    }
    if (call >= CALLS_PER_TURN_MAX) {
      played.note = "too many tool calls in one turn";
      return words;
    }
    messages.push({ role: "user", content: await runTools(server, res.content, played) });
  }
}

/** Plays the conversation. It never throws: a failed call ends it unfinished, keeping what was said and spent. */
export async function converse(person: Person, server: ToolServer, o: Limits): Promise<Played> {
  const played: Played = { words: [], said: [person.opening], calls: [], toolAnswers: [], toolErrors: [], turns: 0, questions: 0, usage: noUsage(), finished: true, note: "" };
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: person.opening }];
  try {
    for (let index = 0; ; index++) {
      played.turns++;
      const words = await turn(server, messages, played, o);
      // A turn cut off before the assistant said anything leaves no answer to judge.
      if (words || played.finished) played.words.push(words);
      // Question marks of Latin, Arabic and Chinese writing.
      if (/[?؟？]/.test(words)) played.questions++;
      const next = played.note ? null : person.reply(index, words);
      if (next === null) break;
      played.said.push(next);
      messages.push({ role: "user", content: next });
    }
  } catch (e) {
    played.note = `crashed: ${(e as Error).message}`;
    played.finished = false;
  }
  return played;
}
