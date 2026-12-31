// An n8n workflow that sends one value to a Feed (GLOSSARY: Feed, Feed Key; docs/guides/feeds.md): a Manual Trigger,
// a Set node with the value and an HTTP Request to /api/v1/feed/observations, with a sticky note saying what it does,
// and a daily Schedule Trigger that is off until someone turns it on. In n8n's own export format, so it can be pasted
// onto a canvas or imported from a file. Pure, so a trial's page for the key builds it in the browser from what it just showed
// and nothing is stored; docs/guides/n8n-feed-workflow.json is the same workflow with placeholders.

import { flowName, flowTags } from "@ziffr/pack/flow-name";
import anyFeed from "../../../docs/automations/any-feed.json";

/** What the workflow needs: this Ziffr's address, the Metric's slug and the Feed Key to send with. */
export type N8nFeedWorkflowInput = { siteUrl: string; metricSlug: string; feedKey: string; names?: { metric: string; workspace: string } };

/** The placeholders of the generic copy in docs/guides. */
export const N8N_PLACEHOLDERS: N8nFeedWorkflowInput = {
  siteUrl: "https://ziffr.example.com", metricSlug: "your-metric-slug", feedKey: "zk_your_feed_key",
};

/** The file name a trial's page for the key offers the workflow under. */
export const N8N_WORKFLOW_FILE = "ziffr-feed-workflow.json";

/** What the workflow's note says about the key it holds. */
export const N8N_NOTE_KEY = "The Feed Key in the Authorization header comes from Ziffr (Try it in a trial, or Connections, then Coming in, then Feeds). For real use, put it in an n8n credential (Header Auth, name `Authorization`, value `Bearer <key>`) instead of the header field.";

// "Ziffr asks", the start by a call, taken from a generated template so there is one version of its check. It joins at
// the value, and holds placeholders until `fillFlowStart` fills a copy for a download.
const START_NODES = ["Ziffr asks", "Start keys", "Check the call", "One ask a minute", "Wait for other asks", "Start the run", "Note Ziffr asks"];
const startNodes = () => structuredClone(anyFeed.nodes.filter((n) => START_NODES.includes(n.name)));
const startConnections = () => {
  const out: Record<string, { main: { node: string; type: string; index: number }[][] }> = {};
  for (let i = 0; i < 5; i++) out[START_NODES[i]] = { main: [[{ node: START_NODES[i + 1], type: "main", index: 0 }]] };
  out["Start the run"] = { main: [[{ node: "Value", type: "main", index: 0 }]] };
  return out;
};

/** The workflow, as n8n exports it. The key sits in the header so the import works at once; the note says that for
 * real use it belongs in an n8n credential (Header Auth). */
export function n8nFeedWorkflow({ siteUrl, metricSlug, feedKey, names }: N8nFeedWorkflowInput) {
  const site = siteUrl.replace(/\/+$/, "");
  // The slug goes into the body as JSON, so any character it might hold stays inside its string.
  const metric = JSON.stringify(metricSlug);
  const note = [
    "## Send a number to Ziffr",
    `Press **Execute workflow**: **Value** picks a number from 1 to 5 and **Send to Ziffr** records it for \`${metricSlug}\` as today's value.`,
    "",
    N8N_NOTE_KEY,
    "",
    "**Every day at 9** sends a value daily once you turn it on.",
  ].join("\n");
  return {
    name: names ? flowName("Send a number to Ziffr", { metrics: [names.metric], workspace: names.workspace }) : "Send a number to Ziffr",
    nodes: [
      { id: "3f0c5a4e-0b1d-4c55-9a1e-6c2f6f0a1001", name: "Execute workflow", type: "n8n-nodes-base.manualTrigger", typeVersion: 1, position: [0, 0], parameters: {} },
      {
        id: "3f0c5a4e-0b1d-4c55-9a1e-6c2f6f0a1002", name: "Every day at 9", type: "n8n-nodes-base.scheduleTrigger", typeVersion: 1.2, position: [0, 200], disabled: true,
        parameters: { rule: { interval: [{ triggerAtHour: 9 }] } },
      },
      {
        id: "3f0c5a4e-0b1d-4c55-9a1e-6c2f6f0a1003", name: "Value", type: "n8n-nodes-base.set", typeVersion: 3.4, position: [240, 100],
        parameters: {
          mode: "manual",
          assignments: { assignments: [{ id: "3f0c5a4e-0b1d-4c55-9a1e-6c2f6f0a1006", name: "value", value: "={{ Math.floor(Math.random() * 5) + 1 }}", type: "number" }] },
          options: {},
        },
      },
      {
        id: "3f0c5a4e-0b1d-4c55-9a1e-6c2f6f0a1004", name: "Send to Ziffr", type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: [480, 100],
        parameters: {
          method: "POST",
          url: `${site}/api/v1/feed/observations`,
          sendHeaders: true,
          headerParameters: { parameters: [
            { name: "Authorization", value: `Bearer ${feedKey}` },
            // One run records once, also when n8n retries the request.
            { name: "Idempotency-Key", value: "={{ $execution.id }}" },
          ] },
          sendBody: true,
          specifyBody: "json",
          jsonBody: `={"items":[{"metric":${metric},"value": {{ $json.value }} }]}`,
          options: {},
        },
      },
      {
        id: "3f0c5a4e-0b1d-4c55-9a1e-6c2f6f0a1005", name: "What this does", type: "n8n-nodes-base.stickyNote", typeVersion: 1, position: [-40, -300],
        parameters: { content: note, height: 260, width: 560 },
      },
      ...startNodes(),
    ],
    connections: {
      "Execute workflow": { main: [[{ node: "Value", type: "main", index: 0 }]] },
      "Every day at 9": { main: [[{ node: "Value", type: "main", index: 0 }]] },
      Value: { main: [[{ node: "Send to Ziffr", type: "main", index: 0 }]] },
      ...startConnections(),
    },
    settings: { executionOrder: "v1" },
    ...(names ? { tags: flowTags("Feed", names.workspace) } : {}),
  };
}
