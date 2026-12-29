// What one n8n flow of a Starter Kit holds and does (spec 0005; GLOSSARY: Starter Kit): the part of it that is installed, what
// a person is shown before accepting it, and the hashes by which a changed one is recognised. Pure: no Node, no network.
// Security: the flow is untrusted. Only the listed fields are installed, never a credential, and what is shown is read from
// exactly those fields. Run it on a flow the kit check (kit-check.ts) has passed.
import { isZiffrCode } from "./ziffr-code.js";

/** The fields of a node that are installed. A credential is never among them. */
const NODE = ["id", "name", "webhookId", "disabled", "notesInFlow", "notes", "type", "typeVersion", "executeOnce", "alwaysOutputData", "retryOnFail", "maxTries", "waitBetweenTries", "continueOnFail", "onError", "position", "parameters"] as const;
/** The settings that are installed. None that lets anything else reach the workflow, such as callers or AI access. */
const SETTINGS = ["executionOrder", "timezone", "executionTimeout", "saveExecutionProgress", "saveManualExecutions", "saveDataErrorExecution", "saveDataSuccessExecution"] as const;
/** Fields n8n fills in itself or that only place a node on the canvas, so a difference in them is no change. */
const NOT_COMPARED = new Set(["id", "webhookId", "position"]);
/** Node types of n8n's own that are known not to run code written into them. Every other type, a community node among them,
 * is taken to run code: what is not listed is warned about. */
export const NO_CODE = new Set([
  "aggregate", "airtable", "asana", "compareDatasets", "convertToFile", "cron", "crypto", "dateTime", "emailReadImap", "emailSend",
  "errorTrigger", "extractFromFile", "filter", "formTrigger", "github", "gmail", "gmailTrigger", "googleAnalytics", "googleBigQuery",
  "googleCalendar", "googleDrive", "googleSheets", "googleSheetsTrigger", "httpRequest", "hubspot", "if", "jira", "limit",
  "manualTrigger", "microsoftExcel", "microsoftOutlook", "microsoftTeams", "mySql", "noOp", "notion", "pipedrive", "postgres",
  "removeDuplicates", "respondToWebhook", "salesforce", "scheduleTrigger", "set", "shopify", "slack", "splitInBatches", "splitOut",
  "stickyNote", "stopAndError", "stripe", "summarize", "switch", "telegram", "wait", "webhook", "xml", "zohoCrm",
].map((t) => `n8n-nodes-base.${t}`));
/** Settings whose content is run, whatever the node. */
const CODE_FIELDS = new Set(["jsCode", "pythonCode", "functionCode", "command", "code"]);
/** What an expression or a code names to reach the server's environment variables and stored secrets. */
const ENVIRONMENT = /\$(?:env|secrets|evaluateExpression)(?![A-Za-z0-9_])/;
/** A unicode escape can spell any of those names unseen, so a text that holds one counts as reaching them. */
const ESCAPED = /\\u/;
/** Node types of n8n's own, beside NO_CODE, that are triggers with no web address: they run by time, by hand or by asking. */
const NO_INBOUND_TRIGGERS = new Set([
  "n8n-nodes-base.executeWorkflowTrigger", "n8n-nodes-base.googleCalendarTrigger", "n8n-nodes-base.googleDriveTrigger",
  "n8n-nodes-base.microsoftOutlookTrigger", "n8n-nodes-base.n8nTrigger", "@n8n/n8n-nodes-langchain.manualChatTrigger",
]);
/** Settings that hold an address to call. */
const ADDRESS_FIELD = /(?:url|uri|endpoint|host|hostname|proxy|server|domain)s?$/i;
/** Shown for an address that cannot be read, so that it is never shown as nothing. */
const UNKNOWN = "unknown address";

/** What is sent to n8n to create or change a workflow. */
export type FlowPayload = { name: string; nodes: Record<string, unknown>[]; connections: Record<string, unknown>; settings: Record<string, unknown> };
/** What a person is shown of a flow. `dynamicHosts`: an address is only filled in when the flow runs. `runsCode`: a node runs code.
 * `readsEnvironment`: an expression reaches the server's environment variables or stored secrets, or a node holds code, which may. `startsFromOutside`:
 * a call over the web can start or continue it, or may. `openWebhook`: one of those web addresses is not seen to ask for
 * authentication. */
export type FlowSummary = { name: string; nodeTypes: string[]; hosts: string[]; dynamicHosts: boolean; runsCode: boolean; readsEnvironment: boolean; startsFromOutside: boolean; openWebhook: boolean };

const object = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const pick = (from: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
/** Control and direction characters would let a name read as something it is not. */
export const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, "").trim().slice(0, max) : "");

/** The part of a flow that is installed; `file` (such as "weekly.json") names it when it has no name of its own. */
export function flowPayload(flow: unknown, file: string): FlowPayload {
  const f = object(flow);
  return {
    name: clean(f.name, 128) || clean(file.replace(/\.json$/, ""), 128),
    nodes: (Array.isArray(f.nodes) ? f.nodes : []).map((n) => ({ parameters: {}, ...pick(object(n), NODE) })),
    connections: object(f.connections),
    settings: pick(object(f.settings), SETTINGS),
  };
}

/** JSON with every object's fields in one order, so that the same content always gives the same text. */
export const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`
  : JSON.stringify(v) ?? "null";

async function sha256(text: string) {
  const bytes = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The hash of what a person accepts: everything that is sent to n8n. */
export const flowHash = (flow: unknown, file: string) => sha256(canonical(flowPayload(flow, file)));

/** The hash of a workflow as n8n holds it, without credentials and placement, so that signing in or tidying is no change. */
export function installedHash(workflow: unknown): Promise<string> {
  const p = flowPayload(workflow, "");
  return sha256(canonical({ ...p, nodes: p.nodes.map((n) => Object.fromEntries(Object.entries(n).filter(([k]) => !NOT_COMPARED.has(k)))) }));
}

/** The host of one address, as a browser would read it; never nothing. */
export function hostOf(address: string): string {
  try {
    const written = address.replaceAll("\\", "/");
    const url = new URL(/^(?:(?:https?|wss?|ftp):|[a-z][a-z0-9+.-]*:\/\/)/i.test(written) ? written : /^[/?#]/.test(written) ? "" : `http://${written}`);
    return clean(url.host.toLowerCase(), 253) || UNKNOWN;
  } catch {
    return UNKNOWN;
  }
}

/** The web hosts written into one value; `dynamic` when an address is only filled in while the flow runs. */
function addresses(value: unknown, field: string, hosts: Set<string>, found: { dynamic: boolean }) {
  if (typeof value === "string") {
    const isAddress = ADDRESS_FIELD.test(field);
    if (!value.trim() || (!isAddress && !value.includes("://"))) return;
    if (value.startsWith("=")) {
      // Only a scheme and a whole host written out before anything that is filled in count; all else is decided at run time.
      const literal = /^(?:https?|wss?|ftp):\/\/[^/?#\s"'<>\\{}]+(?=[/?#]|$)/i.exec(value.slice(1));
      if (literal) hosts.add(hostOf(literal[0]));
      else found.dynamic = true;
    } else if (isAddress) hosts.add(hostOf(value.trim()));
    else {
      for (const [address] of value.matchAll(/(?:https?|wss?|ftp):\/\/[^/?#\s"'<>]*/gi)) hosts.add(hostOf(address));
    }
  } else if (Array.isArray(value)) value.forEach((v) => addresses(v, field, hosts, found));
  // A picked-or-typed value ({ mode, value }) is an address where the setting it belongs to is one.
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) addresses(v, k === "value" && ADDRESS_FIELD.test(field) ? field : k, hosts, found);
}

/** The web hosts one node's settings call, and whether one of them is only known while the flow runs. */
export function nodeHosts(node: unknown): { hosts: string[]; dynamic: boolean } {
  const hosts = new Set<string>();
  const found = { dynamic: false };
  addresses(object(node).parameters, "", hosts, found);
  return { hosts: [...hosts].sort(), dynamic: found.dynamic };
}

const hasCodeField = (value: unknown): boolean => !!value && typeof value === "object" && Object.entries(value).some(([k, v]) => CODE_FIELDS.has(k) || hasCodeField(v));

/** Code cannot be judged by reading it, so any code setting or command counts. Elsewhere only what n8n evaluates counts: an expression (a text starting with "="). */
export const reachesEnvironment = (value: unknown): boolean =>
  typeof value === "string" ? value.startsWith("=") && (ENVIRONMENT.test(value) || ESCAPED.test(value))
  : !!value && typeof value === "object" && Object.values(value).some(reachesEnvironment);
/** Whether a node holds code or runs a command. */
export const holdsCode = (node: Record<string, unknown>) => node.type === "n8n-nodes-base.executeCommand" || hasCodeField(node.parameters);
/** Holds code, or is of a kind that is not known not to run any: a community node or one that is not listed. Ziffr's
 * own Code nodes, unchanged, are not counted: what they do is known. */
const mayRunCode = (node: Record<string, unknown>) => !isZiffrCode(node) && (!NO_CODE.has(String(node.type)) || holdsCode(node));

// The literal values that mean "authentication is asked for". Anything else, an expression among them, is open.
const WEBHOOK_AUTH = ["basicAuth", "headerAuth", "jwtAuth"];
const CHAT_AUTH = ["basicAuth", "n8nUserAuth"];
const MCP_AUTH = ["bearerAuth", "headerAuth"];

/** How a node is reached from the web: whether it is open there, or null when it is not reached from there. A type that is
 * not known to have no web address (a trigger of a service, a community node) counts as reached and open. */
export function webEntry(node: Record<string, unknown>): { open: boolean } | null {
  const p = object(node.parameters);
  const type = String(node.type);
  const asks = (allowed: string[], value: unknown) => ({ open: !allowed.includes(value as string) });
  // "Send and wait for response", or an operation only known while the flow runs, waits for a call from outside.
  if (p.operation === "sendAndWait" || (typeof p.operation === "string" && p.operation.startsWith("="))) return { open: true };
  const version = typeof node.typeVersion === "number" ? node.typeVersion : 0;
  if (type === "n8n-nodes-base.webhook") return asks(WEBHOOK_AUTH, p.authentication);
  if (type === "n8n-nodes-base.formTrigger") return version > 1 ? asks(version >= 2.6 ? ["basicAuth", "n8nUserAuth"] : ["basicAuth"], p.authentication) : { open: true };
  if (type === "n8n-nodes-base.wait") {
    if (p.resume === undefined || p.resume === "timeInterval" || p.resume === "specificTime") return null;
    return asks(p.resume === "webhook" ? WEBHOOK_AUTH : p.resume === "form" && version > 1 ? ["basicAuth"] : [], p.incomingAuthentication);
  }
  if (type === "@n8n/n8n-nodes-langchain.chatTrigger") return p.public === undefined || p.public === false ? null : asks(CHAT_AUTH, p.authentication);
  if (type === "@n8n/n8n-nodes-langchain.mcpTrigger") return asks(MCP_AUTH, p.authentication);
  const own = type.startsWith("n8n-nodes-base.") || type.startsWith("@n8n/n8n-nodes-langchain.");
  // A form page is reached over the web too, and says nothing of its own about authentication.
  const known = NO_CODE.has(type) || NO_INBOUND_TRIGGERS.has(type) || (own && !/Trigger$/.test(type) && type !== "n8n-nodes-base.form");
  return known ? null : { open: true };
}

/** What a person is shown before accepting a flow. */
export function flowSummary(flow: unknown, file: string): FlowSummary {
  const p = flowPayload(flow, file);
  // Addresses written in Ziffr's own code are links and examples; that code calls nobody.
  const nodes = p.nodes.filter((n) => !isZiffrCode(n)).map(nodeHosts);
  const web = p.nodes.flatMap((n) => webEntry(n) ?? []);
  const nodeTypes = [...new Set(p.nodes.map((n) => clean(n.type, 200) || "unknown"))].sort();
  return {
    name: p.name,
    nodeTypes,
    hosts: [...new Set(nodes.flatMap((n) => n.hosts))].sort(),
    dynamicHosts: nodes.some((n) => n.dynamic),
    runsCode: p.nodes.some(mayRunCode),
    readsEnvironment: p.nodes.some((n) => mayRunCode(n) || reachesEnvironment(n.parameters)),
    startsFromOutside: web.length > 0,
    openWebhook: web.some((w) => w.open),
  };
}
