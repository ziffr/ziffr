// Value Notes through the MCP Server (spec 0064): the user's words go with the value, the assistant is told to ask, and
// add_value_note writes on a value already there.
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function connect(answer: unknown) {
  const sent: { path: string; body: unknown }[] = [];
  const ziffr = new Ziffr({ url: "http://ziffr.test", accessKey: "zk_test", maxRetries: 0, fetch: async (url, init) => {
    if (init?.method !== "POST") return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
    sent.push({ path: new URL(String(url)).pathname, body: JSON.parse(String(init.body)) });
    return Response.json(answer, { status: 201 });
  } });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(ziffr).connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  cleanups.push(() => client.close());
  const call = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0]!.text);
  return { call, sent };
}

describe("value notes", () => {
  it("sends the user's words with the value and says whether they were kept", async () => {
    const { call, sent } = await connect({ status: "recorded", period: "2026-12-01", value: 5, detail: "Recorded.", note: { saved: true } });
    expect(await call("submit_value", { slug: "revenue", value: 5, value_note: "Trade fair" })).toMatchObject({ value_note: { saved: true } });
    expect(sent[0]!.body).toMatchObject({ note: "Trade fair" });
  });

  it("tells the assistant to ask, and never to write a note itself", async () => {
    const { call } = await connect({ status: "recorded", period: "2026-12-01", value: 5, detail: "Recorded.", value_note_wanted: true });
    expect((await call("submit_value", { slug: "revenue", value: 5 })).note).toContain("never write a note yourself");
  });

  it("adds a note to a value already there", async () => {
    const { call, sent } = await connect({ metric: "revenue", period: "2026-11-01", note_id: 7 });
    expect(await call("add_value_note", { slug: "revenue", value_note: "Strike", period: "last" })).toMatchObject({ note_id: 7 });
    expect(sent).toEqual([{ path: "/api/v1/metrics/revenue/notes", body: { note: "Strike", period: "last" } }]);
  });
});
