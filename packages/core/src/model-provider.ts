// The providers a Workspace's Model Key may belong to, and the one test call made when a key is saved (spec 0119, "The key";
// GLOSSARY: Ask Ziffr, Model Key). Security: the address of each provider is a CONSTANT in this file. There is no field for a base
// address, no proxy setting, and a redirect is never followed, so a key cannot be used to make Ziffr call an address a person
// chose (server-side request forgery). The key's shape is checked against the provider's own format before any call. Nothing
// from the provider's answer leaves this file except one of four outcomes; its body is never returned, shown or stored.
import { refuseWayOutInShowcaseOnly } from "./showcase-switch";

/** The providers Ziffr knows, fixed in code. Anthropic first; OpenAI is a later ticket. */
export const MODEL_PROVIDERS = {
  anthropic: {
    name: "Anthropic",
    /** The only address ever called for this provider. */
    address: "https://api.anthropic.com/v1/messages",
    /** The provider's own format of a key. */
    shape: /^sk-ant-[A-Za-z0-9_-]{20,300}$/,
    /** The cheapest model, for the test call only. */
    testModel: "claude-haiku-4-5",
    /** The model that answers questions (the Workspace's own account pays for it). */
    chatModel: "claude-haiku-4-5",
    /** The models a Workspace's Model quality setting picks between (spec 0128): constants, never read from the database or typed by a person. */
    chatModels: { fast: "claude-haiku-4-5", better: "claude-sonnet-5-5" },
  },
} as const;

/** The Workspace's Model quality: "Fast and cheap" (Haiku, the default) or "Better" (Sonnet). */
export type AskQuality = "fast" | "better";

/** The model id of a quality: a constant. Anything that is not a known quality gets the default. */
export const chatModelFor = (provider: ModelProviderId, quality: unknown): string => MODEL_PROVIDERS[provider].chatModels[quality === "better" ? "better" : "fast"];

/** A provider's id. */
export type ModelProviderId = keyof typeof MODEL_PROVIDERS;

/** Whether a value is a provider Ziffr knows. */
export const isModelProvider = (v: unknown): v is ModelProviderId => typeof v === "string" && Object.prototype.hasOwnProperty.call(MODEL_PROVIDERS, v);

/** Whether a key has the provider's own format (checked before any call, and so before anything is sent). */
export const keyHasShape = (provider: ModelProviderId, key: string): boolean => MODEL_PROVIDERS[provider].shape.test(key);

/** The words said for each way the test call can fail; none of them holds any text of the provider's. */
export const MODEL_KEY_WORDS = {
  refused: "Your provider refused this key.",
  no_credit: "Your provider says this account is out of credit.",
  unavailable: "Your provider is slow right now; try again in a minute.",
  shape: "That does not look like a key from your provider. A key from Anthropic is long (about 100 characters) and starts with sk-ant-. Copy it again from your provider's page for keys.",
} as const;

/** What the test call found. */
export type ModelKeyTest = { result: "ok" } | { result: "refused" | "no_credit" | "unavailable" };

/** The part of `fetch` the call uses: tests hand in a fake, so no real network call is ever made in a test. */
export type ModelFetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; redirect: "manual"; signal: AbortSignal }) => Promise<ModelResponse>;
/** The part of a response the calls read: its status and its body, as a stream where there is one (a real response) or as text (a fake in a test). */
export type ModelResponse = { status: number; text(): Promise<string>; body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(): Promise<void> } } | null };

const ADDRESSES: ReadonlySet<string> = new Set(Object.values(MODEL_PROVIDERS).map((p) => p.address));

/** THE one place a request to a provider is made: refuses any address that is not a provider's constant, follows no redirect and
 * gives up after 15 seconds. Everything that talks to a provider goes through here. */
export async function providerRequest(url: string, init: Omit<Parameters<ModelFetch>[1], "redirect" | "signal" | "method">, fetchImpl: ModelFetch = fetch as unknown as ModelFetch, timeoutMs = 15_000) {
  if (!ADDRESSES.has(url)) throw new Error("That is not an address of a provider Ziffr knows.");
  refuseWayOutInShowcaseOnly();
  // Never longer than 15 seconds, never shorter than one: the caller may only shorten the wait.
  return fetchImpl(url, { ...init, method: "POST", redirect: "manual", signal: AbortSignal.timeout(Math.min(15_000, Math.max(1_000, Math.floor(timeoutMs)))) });
}

/** Reads a provider's body without holding more than `max` characters: a stream is read chunk by chunk and cancelled at the cap (`over`), so a body of any size never reaches memory. */
async function readCapped(res: ModelResponse, max: number): Promise<{ text: string; over: boolean }> {
  const reader = res.body?.getReader();
  if (!reader) {
    const whole = await res.text().catch(() => "");
    return { text: whole.slice(0, max + 1), over: whole.length > max };
  }
  const decoder = new TextDecoder();
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.length > max) { await reader.cancel().catch(() => {}); return { text: text.slice(0, max + 1), over: true }; }
    }
  } catch {
    return { text: "", over: false };
  }
  return { text: text + decoder.decode(), over: false };
}

/** Tests a key with ONE minimal call (one token out). The body of the answer is read only to tell "no credit" from "refused", in
 * memory, and never returned. A redirect, a timeout, a network failure or any other status is "unavailable". */
export async function testModelKey(provider: ModelProviderId, key: string, fetchImpl?: ModelFetch): Promise<ModelKeyTest> {
  if (!keyHasShape(provider, key)) return { result: "refused" };
  const p = MODEL_PROVIDERS[provider];
  try {
    const res = await providerRequest(p.address, {
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: p.testModel, max_tokens: 1, messages: [{ role: "user", content: "Hi" }] }),
    }, fetchImpl);
    if (res.status >= 200 && res.status < 300) return { result: "ok" };
    if (res.status === 401 || res.status === 403) return { result: "refused" };
    if (res.status === 402) return { result: "no_credit" };
    if (res.status === 400) {
      const text = (await readCapped(res, 2000)).text;
      return /credit balance/i.test(text) ? { result: "no_credit" } : { result: "unavailable" };
    }
    return { result: "unavailable" };
  } catch {
    return { result: "unavailable" };
  }
}

/** The most characters of a provider's answer that are read; a longer one is "unavailable" (a cap on what a provider can make Ziffr hold). */
export const MODEL_ANSWER_MAX_CHARS = 200_000;

/** A tool the model may call: its name, what it does and the shape of its input. Fixed by Ziffr, never taken from a person. */
export type ChatTool = { name: string; description: string; input_schema: Record<string, unknown> };
/** What the model sent in one turn that Ziffr keeps: its words and the tools it asks to call. Unknown block kinds are dropped. */
export type ChatBlock = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> };
/** What Ziffr sends back in a turn: a person's words or the results of the tools the model called. */
export type ChatMessage = { role: "user"; content: string | { type: "tool_result"; tool_use_id: string; content: string }[] } | { role: "assistant"; content: ChatBlock[] };
/** One call of the model: what to send and how long to wait. */
export type ChatRequest = { system: string; messages: ChatMessage[]; tools: ChatTool[]; maxTokens: number; timeoutMs: number; /** The Workspace's Model quality; the model id is a constant picked here, never text from outside. */ quality?: AskQuality };
/** What one turn gave: the validated blocks and the tokens used, or one of the four outcomes (never any text of the provider's). */
export type ChatTurn = { result: "ok"; blocks: ChatBlock[]; stop: "end_turn" | "tool_use" | "max_tokens" | "other"; inputTokens: number; outputTokens: number } | { result: "refused" | "no_credit" | "unavailable" };

const intIn = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/** Reads a provider's answer as untrusted JSON: shapes, counts and sizes are checked, anything else makes it "unavailable". */
export function parseChatAnswer(text: string): ChatTurn {
  if (text.length > MODEL_ANSWER_MAX_CHARS) return { result: "unavailable" };
  let body: unknown;
  try { body = JSON.parse(text); } catch { return { result: "unavailable" }; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { result: "unavailable" };
  const b = body as { content?: unknown; stop_reason?: unknown; usage?: unknown };
  if (!Array.isArray(b.content) || b.content.length > 40) return { result: "unavailable" };
  const usage = b.usage && typeof b.usage === "object" ? (b.usage as Record<string, unknown>) : {};
  const inputTokens = intIn(usage.input_tokens, 10_000_000);
  const outputTokens = intIn(usage.output_tokens, 10_000_000);
  if (inputTokens === null || outputTokens === null) return { result: "unavailable" };
  const blocks: ChatBlock[] = [];
  for (const raw of b.content) {
    if (!raw || typeof raw !== "object") return { result: "unavailable" };
    const x = raw as Record<string, unknown>;
    if (x.type === "text") {
      if (typeof x.text !== "string" || x.text.length > 20_000) return { result: "unavailable" };
      blocks.push({ type: "text", text: x.text });
    } else if (x.type === "tool_use") {
      if (typeof x.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(x.id) || typeof x.name !== "string" || !/^[a-z_]{1,40}$/.test(x.name)) return { result: "unavailable" };
      if (!x.input || typeof x.input !== "object" || Array.isArray(x.input) || JSON.stringify(x.input).length > 10_000) return { result: "unavailable" };
      blocks.push({ type: "tool_use", id: x.id, name: x.name, input: x.input as Record<string, unknown> });
    }
  }
  const stop = b.stop_reason === "end_turn" || b.stop_reason === "tool_use" || b.stop_reason === "max_tokens" ? b.stop_reason : "other";
  return { result: "ok", blocks, stop, inputTokens, outputTokens };
}

/** One turn of the model loop (spec 0119, Phase 2): the same fixed address as the key test, no redirect, a timeout of at most 15
 * seconds, a cap on the answer's size, and nothing of the provider's text returned. `fetchImpl` is for tests. */
export async function modelChat(provider: ModelProviderId, key: string, request: ChatRequest, fetchImpl?: ModelFetch): Promise<ChatTurn> {
  if (!keyHasShape(provider, key)) return { result: "refused" };
  const p = MODEL_PROVIDERS[provider];
  try {
    const res = await providerRequest(p.address, {
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: chatModelFor(provider, request.quality), max_tokens: request.maxTokens, system: request.system, messages: request.messages, tools: request.tools }),
    }, fetchImpl, request.timeoutMs);
    // The body is read with a cap: a longer one is stopped, not held, and is "unavailable".
    const { text, over } = await readCapped(res, MODEL_ANSWER_MAX_CHARS);
    if (res.status >= 200 && res.status < 300) return over ? { result: "unavailable" } : parseChatAnswer(text);
    if (res.status === 401 || res.status === 403) return { result: "refused" };
    if (res.status === 402) return { result: "no_credit" };
    if (res.status === 400 && /credit balance/i.test(text.slice(0, 2000))) return { result: "no_credit" };
    return { result: "unavailable" };
  } catch {
    return { result: "unavailable" };
  }
}
