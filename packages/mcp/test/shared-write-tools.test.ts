// Drift test (spec 0123, ticket #3296): the write tools the MCP server shares with Ask Ziffr in chat come from one definition
// (the SDK's SHARED_WRITE_TOOLS); every other write tool of the server is on a written list with a risk class, a chat
// disposition and a reason. Its twin, ee/ask-ziffr/src/shared-write-tools.test.ts, checks the chat side.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MCP_WRITE_TOOLS_NOT_IN_CHAT, PERIOD_WORDS, SHARED_WRITE_TOOLS, VALUES_PER_CALL_MAX, WRITE_PERIOD_WORDS, WRITE_VALUES_PER_CALL_MAX, Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

type Listed = { name: string; title?: string; description?: string; inputSchema: { properties?: Record<string, Record<string, unknown>>; required?: string[] }; annotations?: Record<string, boolean> };

async function listed(): Promise<Listed[]> {
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new Ziffr({ url: "http://ziffr.invalid", accessKey: "zk_test" })).connect(a);
  await client.connect(b);
  const tools = (await client.listTools()).tools as Listed[];
  await client.close();
  return tools;
}

// Only on a connection of several Workspaces (spec 0089): not a write tool of a single Workspace's connection.
const CONNECTION_ONLY = new Set(["list_workspaces", "set_workspace"]);

describe("shared write tools", () => {
  it("are registered with the shared title, description, annotations, inputs and required list", async () => {
    const tools = new Map((await listed()).map((t) => [t.name, t]));
    for (const shared of SHARED_WRITE_TOOLS) {
      const def = { ...shared, ...shared.mcp };
      const t = tools.get(def.name);
      expect(t, `${def.name} is missing in MCP`).toBeDefined();
      expect(t?.title, def.name).toBe(def.title);
      expect(t?.description, def.name).toBe(def.description);
      expect(t?.annotations, def.name).toMatchObject(def.annotations);
      expect(Object.keys(t?.inputSchema.properties ?? {}).sort(), def.name).toEqual(Object.keys(def.properties).sort());
      expect([...(t?.inputSchema.required ?? [])].sort(), def.name).toEqual([...def.required].sort());
      for (const [key, schema] of Object.entries(def.properties)) {
        const got = t?.inputSchema.properties?.[key] ?? {};
        for (const field of ["type", "pattern", "minLength", "maxLength", "maxItems", "minItems", "minimum", "description"]) if (field in schema) expect(got[field], `${def.name}.${key}.${field}`).toEqual(schema[field]);
      }
    }
  });
  it("say that taking a Snapshot can destroy: it may replace an interim one (spec 0139), so an assistant asks first", async () => {
    expect((await listed()).find((t) => t.name === "take_snapshot")?.annotations).toMatchObject({ destructiveHint: true, readOnlyHint: false });
  });
  it("leave no write tool of the server undecided: each is shared or on the list with a risk class, a disposition and a reason", async () => {
    const shared = new Set(SHARED_WRITE_TOOLS.map((t) => t.name));
    for (const t of (await listed()).filter((x) => x.annotations?.readOnlyHint !== true && !CONNECTION_ONLY.has(x.name))) {
      const listedHere = MCP_WRITE_TOOLS_NOT_IN_CHAT[t.name];
      expect(shared.has(t.name) || listedHere !== undefined, `${t.name} is a write tool of MCP: share it with the chat (SHARED_WRITE_TOOLS) or list it in MCP_WRITE_TOOLS_NOT_IN_CHAT with a risk class and a reason`).toBe(true);
    }
  });
  it("name no tool on the exceptions list that MCP lacks, or that is read only, or that is also shared", async () => {
    const tools = new Map((await listed()).map((t) => [t.name, t]));
    for (const [name, e] of Object.entries(MCP_WRITE_TOOLS_NOT_IN_CHAT)) {
      expect(tools.has(name), `${name} is on the list but not registered`).toBe(true);
      expect(tools.get(name)?.annotations?.readOnlyHint, `${name} is read only`).not.toBe(true);
      expect(SHARED_WRITE_TOOLS.some((t) => t.name === name), `${name} is shared and excepted`).toBe(false);
      expect(e.reason.length, name).toBeGreaterThan(10);
    }
  });
  it("keep the limits and period words of the SDK", () => {
    expect([...WRITE_PERIOD_WORDS]).toEqual([...PERIOD_WORDS]);
    expect(WRITE_VALUES_PER_CALL_MAX).toBe(VALUES_PER_CALL_MAX);
  });
});

// The conversion of the SDK's schemas keeps what the hand-written zod shapes did before (nothing about input handling changed).
describe("shared write tools keep their input handling", () => {
  async function connected() {
    const sent: { path: string; body: { words: string[] } }[] = [];
    const fetcher = (async (input: URL | string, init?: RequestInit) => {
      const url = new URL(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (init?.method === "POST") sent.push({ path: url.pathname, body });
      if (url.pathname === "/api/v1/metric-matches") return Response.json({ matches: (body.words as string[]).map((words) => ({ words, metrics: [{ slug: "orders", name: "Orders", unit: "", period: "day" }] })) });
      if (url.pathname.endsWith("/observations")) return Response.json({ status: "recorded", period: "2026-11-30", value: body.value, replayed: false }, { status: 201 });
      return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
    }) as typeof fetch;
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(new Ziffr({ url: "http://ziffr.test", accessKey: "key", fetch: fetcher, maxRetries: 0 })).connect(a);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(b);
    const call = async (name: string, args: Record<string, unknown>) => ({ isError: Boolean((await client.callTool({ name, arguments: args })).isError) });
    return { call, sent };
  }
  it("drops an unknown key of a breakdown row, as before", async () => {
    const t = await connected();
    const r = await t.call("submit_value", { slug: "orders", value: 3, breakdown: [{ label: "North", value: 3, evil: "x" }] });
    expect(r.isError).toBeFalsy();
    expect(JSON.stringify(t.sent)).not.toContain("evil");
    expect(JSON.stringify(t.sent)).toContain("North");
  });
  it("refuses an unknown key of a value of submit_values, as before", async () => {
    const t = await connected();
    expect((await t.call("submit_values", { values: [{ slug: "orders", value: 1, metric: "x" }] })).isError).toBe(true);
    expect(t.sent).toEqual([]);
  });
  it("refuses blank Metric words, as before", async () => {
    const t = await connected();
    expect((await t.call("submit_value", { metric_words: "   ", value: 1 })).isError).toBe(true);
    expect((await t.call("submit_values", { values: [{ metric_words: "  ", value: 1 }] })).isError).toBe(true);
    expect(t.sent).toEqual([]);
  });
  it("trims padded Metric words, as before", async () => {
    const t = await connected();
    await t.call("submit_value", { metric_words: "  orders  ", value: 1 });
    await t.call("submit_values", { values: [{ metric_words: " orders ", value: 1 }] });
    const lookups = t.sent.filter((s) => s.path === "/api/v1/metric-matches").map((s) => s.body.words);
    expect(lookups).toEqual([["orders"], ["orders"]]);
  });
});
