// The ready-made n8n workflows offered where a Webhook is added (GLOSSARY: Automation Template, Webhook, Personal
// The ready-made n8n workflows offered where a Webhook is added (GLOSSARY: Automation Template, Webhook, Personal
// Webhook): the task pairs, the Scheduled Export one and the one that runs a Feed's workflow again, shipped in
// docs/automations. Security: the files are a fixed list imported into the build; what the browser names is only ever
// looked up in it, never used as a path. The shipped files hold no secret and no key; a download gets this
// Installation's own address and a new random path, start key and signing secret (flow-start.ts), which go only into
// that file.
import { flowName, flowTags } from "@ziffr/pack/flow-name";
import { workspaceName } from "./workspace-settings";
import asanaFrom from "../../../docs/automations/asana-from-ziffr.json";
import asanaTo from "../../../docs/automations/asana-to-ziffr.json";
import exportsFrom from "../../../docs/automations/exports-from-ziffr.json";
import googleTasksFrom from "../../../docs/automations/google-tasks-from-ziffr.json";
import googleTasksTo from "../../../docs/automations/google-tasks-to-ziffr.json";
import microsoftTodoFrom from "../../../docs/automations/microsoft-todo-from-ziffr.json";
import microsoftTodoTo from "../../../docs/automations/microsoft-todo-to-ziffr.json";
import plannerFrom from "../../../docs/automations/planner-from-ziffr.json";
import plannerTo from "../../../docs/automations/planner-to-ziffr.json";
import runFeedAgain from "../../../docs/automations/run-feed-again-from-ziffr.json";
import todoistFrom from "../../../docs/automations/todoist-from-ziffr.json";
import todoistTo from "../../../docs/automations/todoist-to-ziffr.json";
import { Forbidden, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { fillFlowStart, flowStartText } from "./flow-start";

/** One system's workflows, as the page lists them. `tried` follows the guide's own "Tried against" line. */
export type WebhookWorkflow = { system: string; tried: boolean; guide: string; files: { file: string; label: string }[] };

const FILES: Record<string, unknown> = {
  "todoist-from-ziffr.json": todoistFrom, "todoist-to-ziffr.json": todoistTo,
  "asana-from-ziffr.json": asanaFrom, "asana-to-ziffr.json": asanaTo,
  "google-tasks-from-ziffr.json": googleTasksFrom, "google-tasks-to-ziffr.json": googleTasksTo,
  "microsoft-todo-from-ziffr.json": microsoftTodoFrom, "microsoft-todo-to-ziffr.json": microsoftTodoTo,
  "planner-from-ziffr.json": plannerFrom, "planner-to-ziffr.json": plannerTo,
  "exports-from-ziffr.json": exportsFrom,
  "run-feed-again-from-ziffr.json": runFeedAgain,
};

const DOCS = "https://docs.ziffr.net/webhooks/automation-";
const pair = (system: string, slug: string, tried = false): WebhookWorkflow => ({
  system, tried, guide: `${DOCS}${slug}/`,
  files: [{ file: `${slug}-from-ziffr.json`, label: `Ziffr to ${system}` }, { file: `${slug}-to-ziffr.json`, label: `${system} to Ziffr` }],
});

const TASKS: WebhookWorkflow[] = [
  pair("Todoist", "todoist", true),
  pair("Asana", "asana"),
  pair("Google Tasks", "google-tasks"),
  pair("Microsoft To Do", "microsoft-todo"),
  pair("Microsoft Planner", "planner"),
];
// An export's events are the Workspace's: a Personal Webhook cannot get them.
const EXPORTS: WebhookWorkflow = { system: "Scheduled Exports", tried: false, guide: `${DOCS}exports/`, files: [{ file: "exports-from-ziffr.json", label: "Fetch the files" }] };

// A Feed's late number names the Feed: only the Workspace's Webhooks are for looking after Feeds.
const AGAIN: WebhookWorkflow = { system: "Missing numbers", tried: false, guide: `${DOCS}run-feed-again/`, files: [{ file: "run-feed-again-from-ziffr.json", label: "Run the Feed\u2019s workflow again" }] };

/** The workflows to list; the Scheduled Export and the Feed ones only where a Workspace Webhook can be added. */
export const webhookWorkflows = (forWorkspace: boolean): WebhookWorkflow[] => (forWorkspace ? [...TASKS, EXPORTS, AGAIN] : TASKS);

const PLACEHOLDER = "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS";

/** One workflow file, named after the Workspace, with this Installation's address in its Settings, for a signed-in Owner, Admin or Member. */
export async function webhookWorkflowFile(actor: Actor, file: string, siteUrl: string | null): Promise<{ fileName: string; workflow: string }> {
  refuseInDemo(actor);
  if (actor.key || actor.role === "guest") throw new Forbidden("Your role does not include Webhooks.");
  if (!Object.hasOwn(FILES, file)) throw new Error("There is no such workflow.");
  // A copy: the values made here are this download's own.
  const shipped = JSON.parse(JSON.stringify(FILES[file])) as { name: string; nodes: (Parameters<typeof fillFlowStart>[0][number] & { position?: number[] })[] };
  fillFlowStart(shipped.nodes);
  const xs = shipped.nodes.map((n) => n.position?.[0] ?? 0), ys = shipped.nodes.map((n) => n.position?.[1] ?? 0);
  const start = flowStartText(shipped.nodes);
  if (start) shipped.nodes.push({ name: "Start here", type: "n8n-nodes-base.stickyNote", typeVersion: 1, position: [Math.min(...xs) - 620, Math.min(...ys)], parameters: { content: start, height: 320, width: 560, color: 4 } } as (typeof shipped.nodes)[number]);
  const workspace = await workspaceName(actor);
  const tags = flowTags(file === "exports-from-ziffr.json" ? "Export" : file === "run-feed-again-from-ziffr.json" ? "Feed" : "Tasks", workspace);
  let workflow = JSON.stringify({ ...shipped, name: flowName(shipped.name, { workspace }), tags }, null, 2);
  // Only a whole quoted value: the words of the file's own notes stay as written.
  if (siteUrl) workflow = workflow.replaceAll(JSON.stringify(PLACEHOLDER), () => JSON.stringify(siteUrl.replace(/\/+$/, "")));
  return { fileName: `ziffr-${file}`, workflow };
}
