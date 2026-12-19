// The PAID runner of the Ask Ziffr scenario evals (ticket #3276, spec 0119 "Quality bar"; GLOSSARY: Ask Ziffr, Model Key): each
// scenario of packages/mcp/evals/ask-ziffr.ts goes through the real loop with fixture reads (no database) and a `chat` that calls
// the Anthropic Messages API with the evaluator's own `ANTHROPIC_API_KEY` (never a subscription), then the deterministic scorers
// judge it. Spend is bounded three ways: a token budget for the whole run, a few attempts per scenario, one request at a time
// and a stop when the same kind of provider error repeats. The key goes only into the request header: it is never printed,
// logged or written, and every line of output is scrubbed of it. `ASK_EVAL_DRY=1` replays the recorded turns instead (free).
import type { ChatRequest, ChatTurn } from "../../../packages/core/src/model-provider";
import { MODEL_PROVIDERS, parseChatAnswer } from "../../../packages/core/src/model-provider";
import { ASK_SCENARIOS, readingOf, ziffrLines, type AskEvidence, type AskScenario } from "../../../packages/mcp/evals/ask-ziffr";
import { ASK_WRITE_SCENARIOS } from "../../../packages/mcp/evals/ask-ziffr-writes";
import { playScenario, recordedChat, twinRecorded } from "./evals-play";
import { _resetRunning } from "./loop";

/** The only address a request goes to. */
export const ASK_EVAL_URL = "https://api.anthropic.com/v1/messages";
/** The default model: the one production answers with (`ASK_EVAL_MODEL` overrides it). */
const ASK_EVAL_DEFAULT_MODEL: string = MODEL_PROVIDERS.anthropic.chatModel;
/** A rough price in USD per million tokens (input, output; Haiku 4.5, the default; another model costs differently): only for the cost line, which says "about". */
const PRICE = { input: 1, output: 5 } as const;
const REQUEST_TIMEOUT_MS = 60_000;
const SAME_ERROR_LIMIT = 3;

/** The part of `fetch` the runner uses (a test hands in a fake). */
export type EvalFetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; redirect: "manual"; signal: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;
/** What the runner reads from its surroundings. */
export type RunOptions = { env: Record<string, string | undefined>; fetchImpl?: EvalFetch; print?: (line: string) => void };
/** The result of a run. */
export type RunResult = { exitCode: number; skipped: boolean; failed: string[]; tokens: number; aborted: string | null };

const intEnv = (v: string | undefined, dflt: number, min: number, max: number) => {
  const n = Number(v);
  return v && Number.isInteger(n) && n >= min && n <= max ? n : dflt;
};

/** Runs every scenario and prints a compact table; the exit code is non-zero when any scenario failed or the run was stopped. */
export async function runAskEvals(o: RunOptions): Promise<RunResult> {
  const lines: string[] = [];
  const key = (o.env.ANTHROPIC_API_KEY ?? "").trim();
  const dry = o.env.ASK_EVAL_DRY === "1";
  // Every printed line passes here, so the key can not reach the output even by a mistake further down.
  const out = (line: string) => {
    const clean = key.length >= 8 ? line.split(key).join("[key]") : line;
    lines.push(clean);
    (o.print ?? ((l) => process.stdout.write(`${l}\n`)))(clean);
  };
  if (!dry && !key) {
    out("Ask Ziffr evals skipped: ANTHROPIC_API_KEY is not set. Nothing was sent. See packages/mcp/README.md (Ask Ziffr scenarios) for how to run it.");
    return { exitCode: 0, skipped: true, failed: [], tokens: 0, aborted: null };
  }
  const budget = intEnv(o.env.ASK_EVAL_MAX_TOKENS, 400_000, 1, 50_000_000);
  const attempts = intEnv(o.env.ASK_EVAL_RUNS, 2, 1, 5);
  const model = /^[A-Za-z0-9._-]{1,60}$/.test(o.env.ASK_EVAL_MODEL ?? "") ? (o.env.ASK_EVAL_MODEL as string) : ASK_EVAL_DEFAULT_MODEL;
  const doFetch: EvalFetch = o.fetchImpl ?? ((url, init) => fetch(url, init));
  let tokens = 0;
  let inTok = 0;
  let outTok = 0;
  const errorCounts = new Map<string, number>();
  // Set once a guard trips. The loop swallows an error thrown from `chat`, so the guard is a flag: after it, no request is made.
  let stop: string | null = null;

  /** One request to the provider: one at a time (the loop awaits each), 60 s, no redirect, nothing of the answer text kept in errors. */
  const callProvider = async (req: ChatRequest): Promise<ChatTurn> => {
    if (stop) return { result: "unavailable" };
    if (tokens >= budget) { stop = `token budget of ${budget} reached`; return { result: "unavailable" }; }
    let klass: string | null = null;
    let turn: ChatTurn = { result: "unavailable" };
    try {
      const res = await doFetch(ASK_EVAL_URL, {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: req.maxTokens, system: req.system, messages: req.messages, tools: req.tools }),
        redirect: "manual",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      if (res.status >= 200 && res.status < 300) turn = parseChatAnswer(text);
      else if (res.status === 401 || res.status === 403) { klass = "auth"; turn = { result: "refused" }; }
      else if (res.status === 402 || (res.status === 400 && /credit balance/i.test(text.slice(0, 2000)))) { klass = "billing"; turn = { result: "no_credit" }; }
      else klass = `http ${res.status}`;
    } catch {
      klass = "timeout or network";
    }
    if (turn.result === "ok") {
      tokens += turn.inputTokens + turn.outputTokens;
      inTok += turn.inputTokens;
      outTok += turn.outputTokens;
    } else if (turn.result === "unavailable" && !klass) klass = "unreadable answer";
    if (klass) {
      const n = (errorCounts.get(klass) ?? 0) + 1;
      errorCounts.set(klass, n);
      if (n >= SAME_ERROR_LIMIT) stop = `the provider error "${klass}" happened ${n} times`;
    }
    if (tokens > budget) stop = `token budget of ${budget} exceeded (${tokens} used)`;
    return turn;
  };

  const rows: string[] = [];
  const details: string[] = [];
  const failed: string[] = [];
  let aborted: string | null = null;
  out(`Ask Ziffr evals: ${dry ? "DRY (recorded turns, no provider)" : `model ${model}`}, up to ${attempts} run(s) per scenario, budget ${budget} tokens.`);
  // `ASK_EVAL_ONLY=id1,id2` runs only those scenarios (to pay for as few as possible); a scenario that needs a scripted model is never paid for.
  const only = (o.env.ASK_EVAL_ONLY ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  for (const s of [...ASK_SCENARIOS, ...ASK_WRITE_SCENARIOS]) {
    if (only.length && !only.includes(s.id)) continue;
    if (s.replayOnly && !dry) { rows.push(`skip  ${s.id.padEnd(32)} (needs a scripted model: free replay only)`); continue; }
    const before = tokens;
    const inBefore = inTok;
    const outBefore = outTok;
    let why = "";
    let shown: AskEvidence[] = [];
    for (let a = 0; a < attempts && !why && !stop; a++) {
      _resetRunning();
      const chatFor = (recorded: AskScenario["recorded"]) => (dry ? recordedChat(recorded) : callProvider);
      const e: AskEvidence = await playScenario(s, s.question, chatFor(s.recorded), key || "sk-dry");
      const twin = s.twinQuestion && !stop ? await playScenario(s, s.twinQuestion, chatFor(twinRecorded(s)), key || "sk-dry") : undefined;
      if (stop) break;
      const bad = s.checks(e, twin).filter((c) => !c.ok && !c.notApplicable);
      shown = twin ? [e, twin] : [e];
      if (bad.length) why = bad.map((c) => `${c.name}: "${c.detail.replace(/\s+/g, " ").slice(0, 160)}"`).join("; ");
    }
    if (stop) {
      aborted = stop;
      why = `run stopped: ${stop}`;
    }
    if (why) failed.push(s.id);
    // ASK_EVAL_SHOW=1: for a failed scenario, the answer split into Ziffr's lines and the reading, and the tool calls (every line is scrubbed of the key by `out`).
    if (why && !stop && o.env.ASK_EVAL_SHOW === "1") {
      shown.forEach((ev, i) => {
        const tag = shown.length > 1 ? (i === 0 ? "question" : "twin") : "answer";
        details.push(`--- ${s.id} (${tag}) ---`, `Ziffr lines: ${JSON.stringify(ziffrLines(ev.answer ?? ""))}`, `Reading: ${JSON.stringify(readingOf(ev.answer ?? ""))}`, ...(ev.toolCalls ?? []).map((c) => `Tool call: ${c.name} ${JSON.stringify(c.input)}`), `Proposals: ${JSON.stringify(ev.proposals ?? [])}`);
      });
    }
    rows.push(`${why ? "FAIL" : "pass"}  ${s.id.padEnd(32)} ${String(tokens - before).padStart(7)} tok (in ${inTok - inBefore}, out ${outTok - outBefore})${why ? `  ${why}` : ""}`);
    if (aborted) break;
  }
  for (const r of rows) out(r);
  for (const d of details) out(d);
  const cost = (inTok * PRICE.input + outTok * PRICE.output) / 1_000_000;
  out(`Total ${tokens} tokens of ${budget} (in ${inTok}, out ${outTok}), about $${cost.toFixed(2)} at $${PRICE.input}/$${PRICE.output} per million tokens (a rough guess, not the invoice).`);
  if (aborted) out(`STOPPED: ${aborted}. Scenarios after this one were not run.`);
  out(failed.length ? `${failed.length} scenario(s) failed: ${failed.join(", ")}` : "All scenarios passed.");
  return { exitCode: failed.length || aborted ? 1 : 0, skipped: false, failed, tokens, aborted };
}
