// Drift test (ticket #3292): the chat's tool list is built from the SDK's shared read tools plus its own, deliberately chat-only tools.
// Its twin, packages/mcp/test/shared-read-tools.test.ts, checks the MCP side against the same definitions.
import { describe, expect, it } from "vitest";
import { CHAT_ONLY_TOOLS, chatInputSchema, MCP_READ_TOOLS_NOT_IN_CHAT, SHARED_READ_TOOLS } from "@ziffr/sdk";
import { TOOL_DEFS } from "./tools";

describe("the chat's tools", () => {
  it("are the shared read tools, same name, description and schema, then only listed chat-only tools", () => {
    const chat = new Map(TOOL_DEFS.map((t) => [t.name, t]));
    for (const def of SHARED_READ_TOOLS) {
      const t = chat.get(def.name);
      expect(t, `${def.name} is missing in the chat`).toBeDefined();
      expect(t?.description, def.name).toBe(def.description);
      expect(t?.input_schema, def.name).toEqual(chatInputSchema(def));
    }
    const shared = new Set(SHARED_READ_TOOLS.map((t) => t.name));
    for (const name of chat.keys()) expect(shared.has(name) || name in CHAT_ONLY_TOOLS, `${name} is in the chat only: share it with the MCP server or list it as chat-only with a reason`).toBe(true);
  });
  it("keeps every exception with a reason, and no tool both shared and excepted", () => {
    for (const [name, why] of [...Object.entries(MCP_READ_TOOLS_NOT_IN_CHAT), ...Object.entries(CHAT_ONLY_TOOLS)]) {
      expect(why.length, name).toBeGreaterThan(10);
      expect(SHARED_READ_TOOLS.some((t) => t.name === name), `${name} is shared and excepted`).toBe(false);
    }
  });
});
