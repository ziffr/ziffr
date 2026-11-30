// The tool submit_values (spec 0077, #1547; GLOSSARY: Access Key, Value Note): it sends the list in one call, asking to
// be asked about the period, answers for each value with what to tell the person, and against an older Ziffr without
// the call says that nothing was recorded.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";

/** A client of a server whose Ziffr answers the several-values call with this status and body. */
async function connected(status: number, body: unknown) {
  const sent: { path: string; body: unknown }[] = [];
  const fetcher = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input);
    sent.push({ path: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.pathname.endsWith("/api/v1/observations")) return Response.json(body, { status });
    return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
  }) as typeof fetch;
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new Ziffr({ url: "http://ziffr.test", accessKey: "key", fetch: fetcher, maxRetries: 0 })).connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  const call = async (args: Record<string, unknown>) => {
    const r = await client.callTool({ name: "submit_values", arguments: args });
    return { isError: Boolean(r.isError), text: (r.content as { text: string }[])[0]!.text, data: r.structuredContent as Record<string, unknown> | undefined };
  };
  return { call, sent };
}

const values = [{ slug: "orders", value: 40, period: "last_week", note: "Trade fair" }, { slug: "visitors", value: 12 }];

describe("submit_values", () => {
  it("sends the list in one call and says what to tell the person about each", async () => {
    const t = await connected(200, { results: [
      { metric: "orders", status: "recorded", period: "2026-11-23", value: 40, detail: "Recorded.", note: { saved: true } },
      { metric: "visitors", status: "which_period", detail: "Which week?" },
    ] });
    const r = await t.call({ values });
    expect(r.isError).toBe(false);
    expect(t.sent[0]).toEqual({ path: "/api/v1/observations", body: { items: [{ metric: "orders", value: 40, period: "last_week", note: "Trade fair" }, { metric: "visitors", value: 12 }], ask_which_period: true } });
    expect(r.data).toMatchObject({ results: [{ metric: "orders", value_note: { saved: true } }, { metric: "visitors", status: "which_period" }] });
    expect(r.data?.note).toContain("send only those again");
    expect(r.data?.note).not.toContain("waiting for approval is not final");
  });

  it("says that nothing was recorded when this Ziffr has no such call", async () => {
    const t = await connected(404, { error: { code: "not_found", message: "Not found." } });
    const r = await t.call({ values });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("Nothing was recorded.");
    expect(r.text).toContain("submit_value");
    expect(t.sent).toHaveLength(1);
  });

  it("refuses a list that is too long or a field of its own making before it sends anything", async () => {
    const t = await connected(200, { results: [] });
    expect((await t.call({ values: Array.from({ length: 51 }, () => ({ slug: "orders", value: 1 })) })).isError).toBe(true);
    expect((await t.call({ values: [{ slug: "orders", value: 1, metric: "x" }] })).isError).toBe(true);
    expect(t.sent).toEqual([]);
  });
});
