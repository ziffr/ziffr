// The name and tags of a downloaded n8n workflow (GLOSSARY: Automation Template, Feed, Metric, Workspace), so that flows
// can be told apart after import: "<template name> · <Metric> · <Workspace>". Pure, so the browser can use it too.
// Visibility: the caller passes only Metrics the downloading person may see. Security: names are untrusted text.

/** The most characters n8n takes for a workflow's name. */
export const FLOW_NAME_MAX = 128;
const SEP = " · ";

/** The names of the workflows Ziffr ships. A test holds the list to the files under docs/automations. */
export const SHIPPED_FLOW_NAMES: readonly string[] = [
  ...["Airtable", "Any system", "Attio forecast", "BigQuery", "Google Forms", "Google Sheets", "HubSpot", "HubSpot forecast", "Microsoft Excel", "NetSuite", "Notion", "Pipedrive forecast", "Salesforce forecast", "ServiceNow", "Shopify", "Snowflake", "Stripe", "Zendesk", "Zoho CRM forecast", "Zuora"].map((s) => `${s} to Ziffr (values)`),
  ...["Asana", "Google Tasks", "Microsoft To Do", "Planner", "Todoist"].flatMap((s) => [`Ziffr to ${s}`, `${s} to Ziffr`]),
  ...["OneDrive", "SharePoint", "Google Drive"].map((s) => `${s} spreadsheet to Ziffr`),
  "Fetch a Ziffr Scheduled Export", "Send a number to Ziffr", "Ziffr: run a Feed again",
];

/** The most characters n8n takes for a tag's name. */
export const TAG_NAME_MAX = 24;
// How the note Connect n8n adds to a flow begins (core's kit-connect-fill).
const CONNECTED_NOTE = "## Start here\nZiffr filled in its address";

// "·" is what separates the parts, so none may stand inside one: cutting the suffix off again relies on it.
const part = (s: string) => s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").replaceAll("·", "-").trim();
const shortened = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…`);

/** `base`, then the first Metric (with "+N more" for further ones) if the flow is about Metrics, then the Workspace. Too
 * long for n8n, the Metric and Workspace are shortened, never the base. */
export function flowName(base: string, { metrics = [], workspace }: { metrics?: readonly string[]; workspace: string }): string {
  const name = part(base);
  const more = metrics.length > 1 ? ` +${metrics.length - 1} more` : "";
  const parts = [...(metrics.length ? [{ text: part(metrics[0]!), tail: more }] : []), { text: part(workspace), tail: "" }].filter((p) => p.text);
  let room = FLOW_NAME_MAX - name.length - parts.reduce((n, p) => n + SEP.length + p.tail.length, 0);
  if (room < parts.length * 2) return shortened(name, FLOW_NAME_MAX);
  // The shorter part takes what it needs first, so the longer one gets all that is left.
  const max = new Map<object, number>();
  [...parts].sort((a, b) => a.text.length - b.text.length).forEach((p, i, all) => {
    const n = Math.min(p.text.length, Math.floor(room / (all.length - i)));
    max.set(p, n);
    room -= n;
  });
  return [name, ...parts.map((p) => shortened(p.text, max.get(p)!) + p.tail)].join(SEP);
}

/** What a downloaded flow is for, as its third tag says. */
export type FlowKind = "Feed" | "Tasks" | "Export";

/** The n8n tags of a downloaded flow: "Ziffr", the Workspace's name (cut to n8n's limit) and the kind. */
export function flowTags(kind: FlowKind, workspace: string): { name: string }[] {
  const names = ["Ziffr", shortened(part(workspace), TAG_NAME_MAX), kind];
  return [...new Set(names.filter(Boolean))].map((name) => ({ name }));
}

/**
 * A workflow's name without what Ziffr added, for a flow that is to be published: no Metric or Workspace name goes with
 * it. Cut after a name Ziffr ships, and where Ziffr added to a publisher's name: the flow's `nodes` carry the note of
 * Connect n8n, or the name ends with the publisher's own `workspace`. A publisher's own name otherwise stays as it is.
 */
export function withoutFlowSuffix(name: string, { nodes = [], workspace }: { nodes?: readonly unknown[]; workspace?: string } = {}): string {
  const at = name.indexOf(SEP);
  if (at < 0) return name;
  const base = name.slice(0, at);
  // The last part is the publisher's Workspace, whole or as `shortened` cut it for n8n's limit.
  const last = name.slice(name.lastIndexOf(SEP) + SEP.length);
  const mine = workspace ? part(workspace) : "";
  const own = !!mine && (last === mine || (last.length > 1 && last.endsWith("…") && mine.startsWith(last.slice(0, -1))));
  const connected = nodes.some((n) => {
    const content = (n as { parameters?: { content?: unknown } } | null)?.parameters?.content;
    return typeof content === "string" && content.startsWith(CONNECTED_NOTE);
  });
  return connected || own || SHIPPED_FLOW_NAMES.includes(base) ? base : name;
}
