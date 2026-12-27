// Every tool marked as reaching outside Ziffr (openWorldHint) needs at least one scope the consent screen's "Select all" leaves out
// (OUTWARD_SCOPES in core), so an assistant is never given a way to message people by one click. A new such tool must be added here.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { AFTER_YES_SCOPES, OUTWARD_SCOPES, type Scope } from "@ziffr/core/actor";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

/** The scopes each open-world tool needs (any one of the listed suffices for the check; it names what the API requires). */
const NEEDS: Record<string, Scope[]> = {
  reply_to_action: ["actions:write"],
  ask_person: ["actions:ask"],
  send_prepared_deck_mail: ["decks:send"],
  set_submitters: ["metrics:edit"],
  set_metric_workflow: ["metrics:edit"],
  change_metrics: ["metrics:edit"],
  create_workflow_from_template: ["workflows:write"],
  run_workflow: ["workflows:run"],
  propose_invitation: ["people:invite"],
  propose_workspace: ["workspaces:create"],
  propose_figures: ["figures:send"],
  propose_deck_mail: ["addresses:new"],
  confirm_proposal: ["people:invite", "shares:confirm", "figures:send", "addresses:new"],
};

describe("tools that reach outside Ziffr", () => {
  it("each needs a scope that Select all leaves out", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(new Ziffr({ url: "http://localhost:1", accessKey: "zk_test" })).connect(a);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(b);
    const open = (await client.listTools()).tools.filter((t) => t.annotations?.openWorldHint === true).map((t) => t.name);
    expect(open.length).toBeGreaterThan(0);
    for (const name of open) {
      expect(NEEDS[name], `${name} needs an entry in NEEDS`).toBeDefined();
      expect(NEEDS[name].some((s) => [...OUTWARD_SCOPES, ...AFTER_YES_SCOPES].includes(s)), name).toBe(true);
    }
    await client.close();
  });

  it("does not offer changing access among many Metrics (the chat does)", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(new Ziffr({ url: "http://localhost:1", accessKey: "zk_test" })).connect(a);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(b);
    const tools = (await client.listTools()).tools.filter((t) => ["change_metrics", "preview_metric_changes"].includes(t.name));
    expect(tools).toHaveLength(2);
    for (const t of tools) {
      const p = t.inputSchema.properties as Record<string, { enum?: string[] }>;
      expect(p.change.enum).toContain("submitters");
      expect(p.change.enum).not.toContain("access");
      expect(Object.keys(p)).not.toContain("group");
      expect(Object.keys(p)).not.toContain("role");
    }
    await client.close();
  });
});
