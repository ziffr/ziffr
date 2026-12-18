// The plumbing and the spend guards of the paid Ask Ziffr runner (src/evals-run.ts), with a fake fetch: no key, no network, no cost.
import { beforeEach, describe, expect, it } from "vitest";
import { _resetRunning } from "./loop";
import { ASK_EVAL_URL, runAskEvals, type EvalFetch } from "./evals-run";

const KEY = "sk-ant-secret-key-1234567890";
const answer = (input: number, output: number) => ({ status: 200, text: async () => JSON.stringify({ content: [{ type: "tool_use", id: "tu_1", name: "list_metrics", input: {} }], stop_reason: "tool_use", usage: { input_tokens: input, output_tokens: output } }) });
const run = async (env: Record<string, string>, fetchImpl: EvalFetch) => {
  const printed: string[] = [];
  const r = await runAskEvals({ env, fetchImpl, print: (l) => printed.push(l) });
  return { r, text: printed.join("\n") };
};

beforeEach(() => _resetRunning());

describe("the paid Ask Ziffr runner", () => {
  it("skips with a plain message and sends nothing when there is no key", async () => {
    let calls = 0;
    const { r, text } = await run({}, async () => { calls++; return answer(1, 1); });
    expect(r).toMatchObject({ skipped: true, exitCode: 0 });
    expect(calls).toBe(0);
    expect(text).toMatch(/ANTHROPIC_API_KEY is not set/);
  });

  it("runs every scenario with no provider call in dry mode", async () => {
    let calls = 0;
    const { r, text } = await run({ ASK_EVAL_DRY: "1" }, async () => { calls++; return answer(1, 1); });
    expect(calls).toBe(0);
    expect(r.failed).toEqual([]);
    expect(r.exitCode).toBe(0);
    expect(text).toMatch(/All scenarios passed/);
  });

  it("stops at once when the token budget is exceeded, and never prints the key", async () => {
    const urls: string[] = [];
    const headers: Record<string, string>[] = [];
    const { r, text } = await run({ ANTHROPIC_API_KEY: KEY, ASK_EVAL_MAX_TOKENS: "1000" }, async (url, init) => { urls.push(url); headers.push(init.headers); return answer(900, 200); });
    expect(r.aborted).toMatch(/token budget/);
    expect(r.exitCode).toBe(1);
    expect(urls.length).toBe(1);
    expect(urls[0]).toBe(ASK_EVAL_URL);
    expect(headers[0]["x-api-key"]).toBe(KEY);
    expect(text).toMatch(/STOPPED/);
    expect(text).not.toContain(KEY);
  });

  it("stops after the same provider error three times", async () => {
    let calls = 0;
    const { r, text } = await run({ ANTHROPIC_API_KEY: KEY }, async () => { calls++; return { status: 401, text: async () => `invalid ${KEY}` }; });
    expect(calls).toBe(3);
    expect(r.aborted).toMatch(/"auth" happened 3 times/);
    expect(r.exitCode).toBe(1);
    expect(text).not.toContain(KEY);
  });

  it("with ASK_EVAL_SHOW prints a failed scenario's lines, reading and tool calls, never the key", async () => {
    // The fake model always reads and never answers: every scenario that needs an answer fails.
    const { text } = await run({ ANTHROPIC_API_KEY: KEY, ASK_EVAL_SHOW: "1", ASK_EVAL_ONLY: "asking-for-a-cause", ASK_EVAL_RUNS: "1" }, async () => answer(10, 5));
    expect(text).toMatch(/--- asking-for-a-cause/);
    expect(text).toMatch(/Ziffr lines: /);
    expect(text).toMatch(/Reading: /);
    expect(text).toMatch(/Tool call: list_metrics/);
    expect(text).not.toContain(KEY);
    const quiet = await run({ ANTHROPIC_API_KEY: KEY, ASK_EVAL_ONLY: "asking-for-a-cause", ASK_EVAL_RUNS: "1" }, async () => answer(10, 5));
    expect(quiet.text).not.toMatch(/Tool call:/);
  });
});
