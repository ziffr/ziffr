// The tools marked read-only (GLOSSARY: MCP Server). On a connection of several Workspaces a read-only tool may leave
// the Workspace out and uses the default; a tool wrongly marked read-only would do a write there. So the list is
// pinned: changing it must be looked at on purpose.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Ziffr } from "@ziffr/sdk";
import { createServer } from "../src/server.js";

// get_deck_file only reads too: the file is written down in the Audit Log as an export.
// delete_metric only answers what deleting would remove (the person deletes in Ziffr); run_analysis saves nothing.
const PINNED: string[] = [
  "check_setup",
  "delete_metric",
  "find", "get_away",
  "get_dashboard",
  "get_deck",
  "get_deck_definition",
  "get_deck_file",
  "get_metric",
  "get_snapshot",
  "get_total",
  "get_starter",
  "get_thread",
  "get_unusual_value_check",
  "get_workflow",
  "get_workspace",
  "list_actions",
  "list_alerts",
  "list_analyses",
  "list_dashboards",
  "list_analysis_recipes",
  "list_decks",
  "list_saved_analyses",
  "feed_proposal_status", "list_feed_templates", "list_feeds", "propose_update_request",
  "list_heads_ups",
  "list_invitations",
  "list_metrics",
  "list_people",
  "list_projections",
  "list_promotions",
  "preview_metric_changes",
  "preview_promotion",
  "list_snapshots",
  "list_submitters",
  "get_hierarchy",
  "list_hierarchies",
  "get_hierarchy_item",
  "list_tags",
  "list_takeaways",
  "list_target_series",
  "list_templates",
  "list_themes",
  "list_template_files",
  "get_template_file", "get_widget_settings", "get_theme_pictures",
  "list_view_designs",
  "list_view_links",
  "list_workflow_templates",
  "list_workflows",
  "my_schedule",
  "metric_flow",
  "period_status",
  "run_analysis",
];

describe("read-only tools", () => {
  it("are exactly the pinned list", async () => {
    const client = new Client({ name: "test", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(new Ziffr({ url: "http://ziffr.invalid", accessKey: "zk_test" })).connect(a);
    await client.connect(b);
    const names = (await client.listTools()).tools.filter((t) => t.annotations?.readOnlyHint === true).map((t) => t.name).sort();
    await client.close();
    expect(names).toEqual([...PINNED].sort());
  });
});
