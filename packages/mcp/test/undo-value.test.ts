// The tool undo_value (#1521; GLOSSARY: Undo): marked as destructive, it sends only the period, and says in plain words
// what happened, with nothing about what is left when Ziffr tells nothing.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server";

/** A Ziffr that answers every Undo with `answered`; reading the Metric is refused, as for a submit-only key. */
async function setup(answered: { status: number; body: unknown }) {
  const sent: { method: string; path: string; body: unknown; idem: string | null }[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    sent.push({ method: String(init?.method), path, body: init?.body ? JSON.parse(String(init.body)) : null, idem: new Headers(init?.headers).get("idempotency-key") });
    const reply = path.endsWith("/undo") ? answered : { status: 403, body: { error: { code: "forbidden", message: "No." } } };
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
  }) as typeof globalThis.fetch;
  const server = createServer(new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", maxRetries: 0, fetch }));
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const undo = () => client.callTool({ name: "undo_value", arguments: { slug: "revenue", period: "2026-10-01", idempotency_key: "u1" } });
  return { client, sent, undo };
}
const done = (more: Record<string, unknown>) => ({ status: 200, body: { metric: "revenue", period: "2026-10-01", ...more } });
const note = (r: unknown) => (r as { structuredContent: { note: string } }).structuredContent.note;

describe("undo_value", () => {
  it("is marked destructive and asks only for the Metric and period", async () => {
    const t = await setup(done({}));
    const tool = (await t.client.listTools()).tools.find((x) => x.name === "undo_value");
    expect(tool?.annotations).toMatchObject({ destructiveHint: true, readOnlyHint: false });
    expect(tool?.description).toContain("Only when the user asks");
    expect(tool?.inputSchema.required).toEqual(["slug", "period"]);
  });

  it.each([
    [{}, "Done: the latest value sent for the period starting 2026-10-01 is taken back."],
    [{ empty: true, value: null }, "Done: the latest value sent for the period starting 2026-10-01 is taken back. That period has no value now."],
    [{ empty: false, value: 7 }, "Done: the latest value sent for the period starting 2026-10-01 is taken back. The period's value is 7 again."],
    [{ empty: false, value: null }, "Done: the latest value sent for the period starting 2026-10-01 is taken back. What was there before is restored."],
  ])("says what happened: %j", async (answered, words) => {
    const t = await setup(done(answered));
    expect(note(await t.undo())).toBe(words);
    expect(t.sent[0]).toEqual({ method: "POST", path: "/api/v1/metrics/revenue/observations/undo", body: { period: "2026-10-01" }, idem: "u1" });
  });

  it("passes a refusal on in Ziffr's words", async () => {
    const t = await setup({ status: 422, body: { error: { code: "unprocessable", message: "This value is already undone." } } });
    expect(await t.undo()).toMatchObject({ isError: true, content: [{ text: "Ziffr could not do that: This value is already undone." }] });
  });
});
