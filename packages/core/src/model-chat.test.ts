// The model call of Ask Ziffr (spec 0119): the provider's answer is untrusted JSON, read strictly, and only the fixed address is called.
import { describe, expect, it } from "vitest";
import { modelChat, parseChatAnswer, type ModelFetch } from "./model-provider";

const KEY = `sk-ant-api03-${"A1b2C3d4".repeat(5)}wxyz`;
const ok = (content: unknown[]) => JSON.stringify({ content, stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } });
const req = { system: "s", messages: [{ role: "user" as const, content: "hi" }], tools: [], maxTokens: 100, timeoutMs: 5_000 };

describe("parseChatAnswer", () => {
  it("reads text and tool_use blocks", () => {
    const t = parseChatAnswer(ok([{ type: "text", text: "x" }, { type: "tool_use", id: "tu_1", name: "find", input: { query: "a" } }]));
    expect(t).toMatchObject({ result: "ok", inputTokens: 10, outputTokens: 5, blocks: [{ type: "text" }, { type: "tool_use", name: "find" }] });
  });
  it.each([
    ["not json", "oops"],
    ["no usage", JSON.stringify({ content: [] })],
    ["bad tool name", ok([{ type: "tool_use", id: "a", name: "Bad Name!", input: {} }])],
    ["bad id", ok([{ type: "tool_use", id: "a b", name: "find", input: {} }])],
    ["input not an object", ok([{ type: "tool_use", id: "a", name: "find", input: [1] }])],
    ["huge input", ok([{ type: "tool_use", id: "a", name: "find", input: { q: "x".repeat(11_000) } }])],
  ])("treats %s as unavailable", (_n, body) => expect(parseChatAnswer(body)).toEqual({ result: "unavailable" }));
});

describe("modelChat", () => {
  it("posts to the one fixed address without redirects and maps failures to our words", async () => {
    const calls: { url: string; redirect: string }[] = [];
    const mk = (status: number, body = "PROVIDER BODY"): ModelFetch => async (url, init) => { calls.push({ url, redirect: init.redirect }); return { status, text: async () => body }; };
    expect(await modelChat("anthropic", KEY, req, mk(401))).toEqual({ result: "refused" });
    expect(await modelChat("anthropic", KEY, req, mk(402))).toEqual({ result: "no_credit" });
    expect(await modelChat("anthropic", KEY, req, mk(500))).toEqual({ result: "unavailable" });
    expect((await modelChat("anthropic", KEY, req, mk(200, ok([{ type: "text", text: "hi" }])))).result).toBe("ok");
    expect(await modelChat("anthropic", "not a key", req, mk(200))).toEqual({ result: "refused" });
    expect(new Set(calls.map((c) => c.url))).toEqual(new Set(["https://api.anthropic.com/v1/messages"]));
    expect(calls.every((c) => c.redirect === "manual")).toBe(true);
  });
});
