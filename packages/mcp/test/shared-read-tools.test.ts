// Drift test (ticket #3292): the read tools the MCP server shares with Ask Ziffr in chat come from one definition (the SDK's
// SHARED_READ_TOOLS); every other read tool of the server is on a written list with a reason. Its twin,
// ee/ask-ziffr/src/shared-tools.test.ts, checks the chat side against the same definitions.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CHAT_ONLY_TOOLS, mcpDescription, mcpProperties, MCP_READ_TOOLS_NOT_IN_CHAT, SHARED_READ_TOOLS, Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

type Listed = { name: string; description?: string; inputSchema: { properties?: Record<string, Record<string, unknown>>; required?: string[] }; annotations?: { readOnlyHint?: boolean } };

async function listed(): Promise<Listed[]> {
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new Ziffr({ url: "http://ziffr.invalid", accessKey: "zk_test" })).connect(a);
  await client.connect(b);
  const tools = (await client.listTools()).tools as Listed[];
  await client.close();
  return tools;
}

describe("shared read tools", () => {
  it("are registered with the shared name, description, inputs and required list", async () => {
    const tools = new Map((await listed()).map((t) => [t.name, t]));
    for (const def of SHARED_READ_TOOLS) {
      const t = tools.get(def.name);
      expect(t, `${def.name} is missing in MCP`).toBeDefined();
      expect(t?.description, def.name).toBe(mcpDescription(def));
      const props = mcpProperties(def);
      expect(Object.keys(t?.inputSchema.properties ?? {}).sort(), def.name).toEqual(Object.keys(props).sort());
      expect([...(t?.inputSchema.required ?? [])].sort(), def.name).toEqual([...def.required].sort());
      for (const [key, schema] of Object.entries(props)) {
        const got = t?.inputSchema.properties?.[key] ?? {};
        for (const field of ["type", "pattern", "minLength", "maxLength", "maxItems", "minimum", "description"]) if (field in schema) expect(got[field], `${def.name}.${key}.${field}`).toEqual(schema[field]);
      }
    }
  });
  it("leave no read tool of the server out: each is shared or on the list with a reason", async () => {
    const shared = new Set(SHARED_READ_TOOLS.map((t) => t.name));
    for (const t of (await listed()).filter((x) => x.annotations?.readOnlyHint === true)) {
      expect(shared.has(t.name) || t.name in MCP_READ_TOOLS_NOT_IN_CHAT, `${t.name} is a read tool of MCP only: share it with the chat or list it in MCP_READ_TOOLS_NOT_IN_CHAT with a reason`).toBe(true);
    }
  });
  it("name no tool that MCP lacks on the exceptions lists", async () => {
    const names = new Set((await listed()).map((t) => t.name));
    // list_workspaces and set_workspace exist only on a connection of several Workspaces.
    for (const name of Object.keys(MCP_READ_TOOLS_NOT_IN_CHAT)) if (name !== "list_workspaces" && name !== "set_workspace") expect(names.has(name), `${name} is on the list but not registered`).toBe(true);
    for (const name of Object.keys(CHAT_ONLY_TOOLS)) expect(names.has(name), `${name} is chat only but MCP has it`).toBe(false);
  });
});
