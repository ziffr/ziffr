// The PAID runner of the Ask Ziffr dialog evals (ticket #3355, spec 0128; GLOSSARY: Ask Ziffr, Model Key): every scenario of
// evals-dialog.ts goes through the real loop with a `chat` that calls the Anthropic Messages API with the evaluator's own
// `ANTHROPIC_API_KEY` (never a subscription). Spend is bounded in money, not only tokens: before every request its size is estimated
// and the request is not made when it could take the run past the cap (default and hard maximum 1.00 USD, prices rounded UP). One
// attempt per scenario, one request at a time. The key goes only into the request header and every printed line is scrubbed of it.
// `ASK_EVAL_DRY=1` replays the scripted good-model turns instead (free, proves the harness).
import type { ChatRequest, ChatTurn } from "../../../packages/core/src/model-provider";
import { chatModelFor, parseChatAnswer } from "../../../packages/core/src/model-provider";
import { recordedChat } from "./evals-play";
import { DIALOG_SCENARIOS, playDialog } from "./evals-dialog";
import { ASK_EVAL_URL, type EvalFetch } from "./evals-run";
import { _resetRunning } from "./loop";

/** Prices in USD per million tokens (input, output), rounded up so the cost line never reads too low. */
const PRICE = { fast: { input: 1, output: 5 }, better: { input: 3, output: 15 } } as const;
/** The most one run may spend; a setting can only lower it. */
export const DIALOG_EVAL_HARD_CAP_USD = 1;
const REQUEST_TIMEOUT_MS = 60_000;

/** What the runner reads from its surroundings. */
export type DialogRunOptions = { env: Record<string, string | undefined>; fetchImpl?: EvalFetch; print?: (line: string) => void };
/** The result of a run. */
export type DialogRunResult = { exitCode: number; skipped: boolean; failed: string[]; usd: number; aborted: string | null };

/** Runs the scenarios once each and prints a table; non-zero exit when one failed or the run stopped. */
export async function runDialogEvals(o: DialogRunOptions): Promise<DialogRunResult> {
  const key = (o.env.ANTHROPIC_API_KEY ?? "").trim();
  const dry = o.env.ASK_EVAL_DRY === "1";
  const out = (line: string) => (o.print ?? ((l) => process.stdout.write(`${l}\n`)))(key.length >= 8 ? line.split(key).join("[key]") : line);
  if (!dry && !key) {
    out("Ask dialog evals skipped: ANTHROPIC_API_KEY is not set. Nothing was sent.");
    return { exitCode: 0, skipped: true, failed: [], usd: 0, aborted: null };
  }
  const asked = Number(o.env.ASK_DIALOG_EVAL_MAX_USD);
  const cap = Number.isFinite(asked) && asked > 0 ? Math.min(asked, DIALOG_EVAL_HARD_CAP_USD) : DIALOG_EVAL_HARD_CAP_USD;
  const doFetch: EvalFetch = o.fetchImpl ?? ((url, init) => fetch(url, init));
  const only = (o.env.ASK_EVAL_ONLY ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  let usd = 0;
  let stop: string | null = null;
  let errors = 0;
  const cost = (q: "fast" | "better", i: number, n: number) => (i * PRICE[q].input + n * PRICE[q].output) / 1_000_000;

  const callProvider = async (req: ChatRequest): Promise<ChatTurn> => {
    if (stop) return { result: "unavailable" };
    const q = req.quality === "better" ? "better" : "fast";
    // Counted before the call: about 3 characters a token (an over-estimate for English), plus the most the answer may take.
    const worst = cost(q, Math.ceil(JSON.stringify({ system: req.system, messages: req.messages, tools: req.tools }).length / 3), req.maxTokens);
    if (usd >= cap || usd + worst > cap) { stop = `the next request could take the run past $${cap.toFixed(2)} (spent $${usd.toFixed(4)})`; return { result: "unavailable" }; }
    try {
      const res = await doFetch(ASK_EVAL_URL, {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: chatModelFor("anthropic", req.quality), max_tokens: req.maxTokens, system: req.system, messages: req.messages, tools: req.tools }),
        redirect: "manual",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      if (res.status >= 200 && res.status < 300) {
        const turn = parseChatAnswer(text);
        if (turn.result === "ok") usd += cost(q, turn.inputTokens, turn.outputTokens);
        else if (++errors >= 3) stop = "the provider answer was unreadable 3 times";
        return turn;
      }
      // A failed request may still have been billed (rare): count its worst case so the cap holds.
      usd += res.status === 401 || res.status === 403 ? 0 : worst;
      if (++errors >= 3) stop = `the provider answered ${res.status} (or similar) 3 times`;
      return { result: res.status === 401 || res.status === 403 ? "refused" : res.status === 402 ? "no_credit" : "unavailable" };
    } catch {
      usd += worst;
      if (++errors >= 3) stop = "timeout or network 3 times";
      return { result: "unavailable" };
    }
  };

  out(`Ask dialog evals: ${dry ? "DRY (scripted good-model turns, no provider)" : "Haiku for the bulk, Sonnet for the -better cases"}, one run per scenario, hard cap $${cap.toFixed(2)}.`);
  const rows: string[] = [];
  const failed: string[] = [];
  for (const s of DIALOG_SCENARIOS) {
    if (only.length && !only.includes(s.id)) continue;
    if (s.replayOnly && !dry) { rows.push(`skip  ${s.id.padEnd(28)} (needs a scripted model: free replay only)`); continue; }
    if (stop) break;
    _resetRunning();
    const before = usd;
    const scripts = s.steps.map((st) => (dry ? recordedChat(st.script) : null));
    const turns = await playDialog(s, (i, req) => (scripts[i] ? scripts[i]!(req) : callProvider(req)));
    const bad = stop ? [] : s.checks(turns).filter((c) => !c.ok && !c.notApplicable);
    const why = stop ? `run stopped: ${stop}` : bad.map((c) => `${c.name}: "${c.detail.replace(/\s+/g, " ").slice(0, 200)}"`).join("; ");
    const known = Boolean(why) && Boolean(s.knownDefect) && !stop;
    if (why && !known) failed.push(s.id);
    rows.push(`${why ? (known ? "KNOWN" : "FAIL") : s.knownDefect ? "FIXED?" : "pass"}  ${s.id.padEnd(28)} $${(usd - before).toFixed(4)}${why ? `  ${why}` : ""}${known ? `  [known defect: ${s.knownDefect}]` : ""}`);
    if (why && !stop && o.env.ASK_EVAL_SHOW === "1") for (const t of turns) rows.push(`        [${t.person}] model said ${JSON.stringify((t.modelText ?? "").slice(0, 300))}; "${t.text}" -> tools ${(t.toolCalls ?? []).map((c) => `${c.name}${JSON.stringify(c.input)}`).join(" ") || "-"} -> ${JSON.stringify(t.answer)}`);
  }
  for (const r of rows) out(r);
  out(`Cost used: about $${usd.toFixed(4)} of the $${cap.toFixed(2)} cap (prices rounded up; not the invoice).`);
  if (stop) out(`STOPPED: ${stop}. Scenarios after this one were not run.`);
  out(failed.length ? `${failed.length} scenario(s) failed: ${failed.join(", ")}` : "All scenarios passed.");
  return { exitCode: failed.length || stop ? 1 : 0, skipped: false, failed, usd, aborted: stop };
}
