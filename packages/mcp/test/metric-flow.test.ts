// MCP `metric_flow` (GLOSSARY: Where used; spec 0120): asked too often, the assistant is told to wait, in words.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

describe("metric_flow", () => {
  it("says how long to wait when Ziffr refuses with rate_limited", async () => {
    const limited = async () => new Response(JSON.stringify({ error: { code: "rate_limited", message: "Slow down a little: try again in 30 seconds." } }), { status: 429, headers: { "retry-after": "30" } });
    const client = new Client({ name: "test", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(new Ziffr({ url: "http://ziffr.invalid", accessKey: "zk_test", fetch: limited, maxRetries: 0 })).connect(a);
    await client.connect(b);
    const result = await client.callTool({ name: "metric_flow", arguments: { metric: "revenue" } });
    await client.close();
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("Ziffr asks to wait 30 seconds before trying again");
  });
});
