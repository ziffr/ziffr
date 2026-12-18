// The model call's reading of a provider's answer (spec 0119, "The key"): a body longer than the cap is stopped while it is read.
import { describe, expect, it } from "vitest";
import { MODEL_ANSWER_MAX_CHARS, modelChat, type ModelFetch } from "./model-provider";

const KEY = `sk-ant-api03-${"A1b2C3d4".repeat(5)}wxyz`;
const request = { system: "s", messages: [], tools: [], maxTokens: 10, timeoutMs: 5_000 };

describe("modelChat reads the body with a cap", () => {
  it("stops and fails at 200,000 characters without reading the rest", async () => {
    let pulled = 0;
    let cancelled = false;
    const chunk = new TextEncoder().encode("x".repeat(10_000));
    const fetchImpl: ModelFetch = async () => ({ status: 200, text: async () => { throw new Error("must not be read whole"); }, body: { getReader: () => ({ read: async () => { pulled++; return { done: pulled > 1_000, value: chunk }; }, cancel: async () => { cancelled = true; } }) } });
    expect(await modelChat("anthropic", KEY, request, fetchImpl)).toEqual({ result: "unavailable" });
    expect(cancelled).toBe(true);
    expect(pulled * 10_000).toBeLessThanOrEqual(MODEL_ANSWER_MAX_CHARS + 10_000);
  });
  it("reads a normal streamed answer", async () => {
    const body = JSON.stringify({ content: [{ type: "text", text: "hi" }], stop_reason: "end_turn", usage: { input_tokens: 5, output_tokens: 2 } });
    const bytes = new TextEncoder().encode(body);
    let done = false;
    const fetchImpl: ModelFetch = async () => ({ status: 200, text: async () => "", body: { getReader: () => ({ read: async () => { if (done) return { done: true }; done = true; return { done: false, value: bytes }; }, cancel: async () => {} }) } });
    expect(await modelChat("anthropic", KEY, request, fetchImpl)).toMatchObject({ result: "ok", inputTokens: 5 });
  });
});
