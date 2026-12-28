// The pure rules of moving an automation (spec 0142, ticket #3812; GLOSSARY: Automation): what an export holds, what an
// overwrite keeps of the live one, what counts as changed by hand, what differs, and where a node sends its data.
import { createHash } from "node:crypto";
import { redact, redactText, REMOVED } from "./redact.js";

/** A node's credential: its type maps to a name and, on a live stack, an id. */
export type Credentials = Record<string, { id?: string; name: string }>;
/** A node of an n8n workflow; fields the helper does not know are kept as they are. */
export type Node = { id?: string; name: string; type: string; typeVersion?: number; position?: number[]; parameters?: Record<string, unknown>; credentials?: Credentials; disabled?: boolean; webhookId?: string; [key: string]: unknown };
/** The parts of an n8n workflow that the helper moves. */
export type Workflow = { name: string; nodes: Node[]; connections: Record<string, unknown>; settings?: Record<string, unknown> };

/** The marker of an export file and its format's version. */
export const EXPORT_MARK = "ziffrStackHelper";

/** A development automation on disk: no secrets and no credential ids. */
export type ExportFile = Workflow & {
  [EXPORT_MARK]: 1;
  /** Which automation this is, the same on every stack's link file. */
  key: string;
  /** What belongs to the development stack and is not taken over once the live one has its own. */
  developmentSettings: { node: string; what: string; names: string[] }[];
  /** Where a secret typed into a node was taken out. */
  removedSecrets: { node: string; field: string }[];
};

const KEPT_SETTINGS = ["errorWorkflow", "timezone", "callerIds", "callerPolicy"];
const SETTINGS_KEYS = [...KEPT_SETTINGS, "executionOrder", "saveExecutionProgress", "saveManualExecutions", "saveDataErrorExecution", "saveDataSuccessExecution", "executionTimeout", "timeSavedPerExecution", "availableInMCP"];
const NODE_KEYS = ["id", "name", "type", "typeVersion", "position", "parameters", "credentials", "disabled", "webhookId", "notes", "notesInFlow", "executeOnce", "alwaysOutputData", "retryOnFail", "maxTries", "waitBetweenTries", "onError", "continueOnFail"];

/** The node whose values belong to the stack it runs on: the Set node named "Settings". */
export const isSettings = (n: Node) => n.type === "n8n-nodes-base.set" && /^settings$/i.test(n.name.trim());
/** A node that says when an automation runs. */
export const isSchedule = (n: Node) => n.type === "n8n-nodes-base.scheduleTrigger" || n.type === "n8n-nodes-base.cron";

type Assignment = { name: string; value: unknown };
const assignments = (n: Node) => (n.parameters?.assignments as { assignments?: Assignment[] } | undefined)?.assignments ?? [];

const pick = (object: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(object).filter(([k]) => keys.includes(k)));

/** The body n8n's API takes to create or update a workflow: it refuses any other field. */
export function apiBody(w: Workflow) {
  return { name: w.name, nodes: w.nodes.map((n) => pick(n, NODE_KEYS)), connections: w.connections, settings: pick(w.settings ?? {}, SETTINGS_KEYS) };
}

/** An export of a live automation: credential ids gone, typed secrets replaced, the development settings named. */
export function exportAutomation(live: Workflow, key: string): ExportFile {
  const removedSecrets: ExportFile["removedSecrets"] = [];
  const developmentSettings: ExportFile["developmentSettings"] = [];
  const nodes = live.nodes.map((node) => {
    const copy = pick(node, NODE_KEYS) as Node;
    const clean = redact(copy.parameters ?? {});
    for (const field of clean.removed) removedSecrets.push({ node: node.name, field });
    const notes = typeof copy.notes === "string" ? redact({ notes: copy.notes }).value.notes : undefined;
    if (isSettings(node)) developmentSettings.push({ node: node.name, what: "values", names: assignments(node).map((a) => a.name) });
    if (isSchedule(node)) developmentSettings.push({ node: node.name, what: "schedule", names: [] });
    return {
      ...copy,
      parameters: clean.value,
      ...(notes === undefined ? {} : { notes }),
      ...(copy.credentials ? { credentials: Object.fromEntries(Object.entries(copy.credentials).map(([type, c]) => [type, { name: c.name }])) } : {}),
    };
  });
  const settings = pick(live.settings ?? {}, SETTINGS_KEYS);
  // The id of an automation of this stack means nothing on another.
  delete settings.errorWorkflow;
  delete settings.callerIds;
  return { [EXPORT_MARK]: 1, key, name: live.name, nodes, connections: live.connections, settings, developmentSettings, removedSecrets };
}

/** Which live node a node of the file is: the same id and type, else the same name and type. Each live node once. */
export function matchNodes(incoming: Node[], live: Node[]): Map<Node, Node> {
  const matched = new Map<Node, Node>();
  const taken = new Set<Node>();
  for (const same of [(a: Node, b: Node) => a.id !== undefined && a.id === b.id, (a: Node, b: Node) => a.name === b.name]) {
    for (const node of incoming) {
      if (matched.has(node)) continue;
      const found = live.find((l) => !taken.has(l) && l.type === node.type && same(node, l));
      if (found) {
        matched.set(node, found);
        taken.add(found);
      }
    }
  }
  return matched;
}

/** The credential types a node needs, as far as the file or its parameters say. */
export function neededCredentials(node: Node): string[] {
  const types = new Set(Object.keys(node.credentials ?? {}));
  const p = node.parameters ?? {};
  const auth = p.authentication;
  if (auth === "genericCredentialType" && typeof p.genericAuthType === "string") types.add(p.genericAuthType);
  if (auth === "predefinedCredentialType" && typeof p.nodeCredentialType === "string") types.add(p.nodeCredentialType);
  const webhook: Record<string, string> = { headerAuth: "httpHeaderAuth", basicAuth: "httpBasicAuth", jwtAuth: "jwtAuth" };
  if (node.type === "n8n-nodes-base.webhook" && typeof auth === "string" && webhook[auth]) types.add(webhook[auth]!);
  return [...types];
}

/** Puts the live value back where the file says a secret was taken out; records what was kept and what stays empty. */
function restoreRemoved(value: unknown, live: unknown, path: string, kept: string[], missing: string[]): unknown {
  if (value === REMOVED) {
    if (typeof live === "string" && live !== REMOVED) {
      kept.push(path);
      return live;
    }
    missing.push(path);
    return value;
  }
  if (Array.isArray(value)) {
    const items = Array.isArray(live) ? live : [];
    // Pairs are found by their name, so a header added in front does not move a secret into another field.
    return value.map((item, i) => {
      const name = (item as { name?: unknown } | null)?.name;
      const other = typeof name === "string" ? items.find((l) => (l as { name?: unknown } | null)?.name === name) : items[i];
      return restoreRemoved(item, other, `${path}[${i}]`, kept, missing);
    });
  }
  if (value === null || typeof value !== "object") return value;
  const other = (live ?? {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restoreRemoved(v, other[k], path ? `${path}.${k}` : k, kept, missing)]));
}

/** The live values of a Settings node laid over the file's: by name, or the whole JSON of a raw one. */
function keepSettings(node: Node, live: Node, notes: string[]): Node {
  if (node.parameters?.mode === "raw" || live.parameters?.mode === "raw") return { ...node, parameters: live.parameters };
  const liveValues = new Map(assignments(live).map((a) => [a.name, a]));
  const merged = assignments(node).map((a) => {
    const kept = liveValues.get(a.name);
    if (!kept) notes.push(`Settings "${a.name}" is new and has the development value: check it on the target.`);
    return kept ? { ...a, value: kept.value } : a;
  });
  for (const [name, a] of liveValues) if (!merged.some((m) => m.name === name)) merged.push(a);
  return { ...node, parameters: { ...node.parameters, assignments: { assignments: merged } } };
}

/** What an overwrite or create will write, and what the person has to know about it. */
export type Plan = {
  body: Workflow;
  /** Nodes that need a credential they do not have, so the automation stays off. */
  needCredentials: { node: string; type: string }[];
  /** Fields whose secret is neither in the file nor on the target, so the automation stays off. */
  emptySecrets: { node: string; field: string }[];
  /** Matched nodes that keep a credential or a typed secret of the target. */
  keepsSecret: { node: Node; before: Node }[];
  /** Whether Settings values of the target are kept: they may hold an address or a key. */
  keepsValues: boolean;
  notes: string[];
};

/** Lays what an overwrite keeps of the live automation over the incoming one (`live` undefined: a new one). */
export function plan(incoming: Workflow, live: Workflow | undefined): Plan {
  const matched = matchNodes(incoming.nodes, live?.nodes ?? []);
  const result: Plan = { body: { ...incoming, nodes: [] }, needCredentials: [], emptySecrets: [], keepsSecret: [], keepsValues: false, notes: [] };
  result.body.nodes = incoming.nodes.map((original) => {
    const before = matched.get(original);
    let node: Node = { ...original };
    if (before && isSettings(node)) {
      node = keepSettings(node, before, result.notes);
      result.keepsValues = true;
    }
    if (before && isSchedule(node)) node = { ...node, parameters: before.parameters, disabled: before.disabled };
    const kept: string[] = [];
    const missing: string[] = [];
    node.parameters = restoreRemoved(node.parameters ?? {}, before?.parameters, "", kept, missing) as Record<string, unknown>;
    for (const field of missing) result.emptySecrets.push({ node: node.name, field });
    const credentials: Credentials = {};
    for (const type of new Set([...neededCredentials(node), ...Object.keys(before?.credentials ?? {})])) {
      const has = before?.credentials?.[type];
      if (has) credentials[type] = has;
      else result.needCredentials.push({ node: node.name, type });
    }
    delete node.credentials;
    if (Object.keys(credentials).length) node.credentials = credentials;
    // The live webhook id is the address other systems already call.
    if (before?.webhookId) node.webhookId = before.webhookId;
    if (before && (node.credentials || kept.length)) result.keepsSecret.push({ node, before });
    return node;
  });
  if (live) {
    result.body.settings = { ...incoming.settings, ...pick(live.settings ?? {}, KEPT_SETTINGS) };
    const stays = new Set(matched.values());
    for (const node of live.nodes) if (!stays.has(node)) result.notes.push(`The node "${node.name}" of the target is not in the new version and goes.`);
  }
  const placeholders = result.body.nodes.filter((n) => JSON.stringify(n.parameters ?? {}).includes("REPLACE-WITH-")).map((n) => n.name);
  if (placeholders.length) result.notes.push(`Still to fill in (REPLACE-WITH-...): ${placeholders.join(", ")}.`);
  return result;
}

const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical)
    : v !== null && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)]))
      : v;

/** A short fingerprint of any JSON, the same whatever the order of its keys. */
export const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(canonical(v)) ?? "").digest("hex").slice(0, 24);

/** What an overwrite would replace: all but what it keeps (Settings values, schedule, credentials, on/off) and positions. */
function replaceable(w: Workflow) {
  const nodes = w.nodes.map((n) => {
    const kept = isSettings(n) ? { names: assignments(n).map((a) => a.name) } : isSchedule(n) ? {} : (n.parameters ?? {});
    return { name: n.name, type: n.type, typeVersion: n.typeVersion, parameters: kept, disabled: isSchedule(n) ? false : n.disabled === true, onError: n.onError };
  });
  const settings = pick(w.settings ?? {}, SETTINGS_KEYS.filter((k) => !KEPT_SETTINGS.includes(k)));
  return { name: w.name, nodes: nodes.sort((a, b) => (a.name < b.name ? -1 : 1)), connections: w.connections, settings };
}

/** The fingerprint the link file keeps of what the helper wrote, to tell a change by hand. */
export const fingerprint = (w: Workflow) => hash(replaceable(w));

/** The differences between what is on the target and what would replace it, secrets hidden, at most 40 lines. */
export function differences(live: Workflow, next: Workflow): string[] {
  const lines: string[] = [];
  const show = (v: unknown) => (v === undefined ? "(none)" : JSON.stringify(v, (_, x: unknown) => (typeof x === "string" ? redactText(x) : x)).slice(0, 120));
  const walk = (a: unknown, b: unknown, path: string) => {
    if (hash(a ?? null) === hash(b ?? null)) return;
    if (a && b && typeof a === "object" && typeof b === "object") {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
    } else lines.push(`${path}: ${show(a)} -> ${show(b)}`);
  };
  const clean = (w: Workflow) => {
    const r = replaceable(w);
    return redact({ ...r, nodes: Object.fromEntries(r.nodes.map((n) => [n.name, n])) }).value;
  };
  const [a, b] = [clean(live), clean(next)];
  for (const k of Object.keys(a) as (keyof typeof a)[]) walk(a[k], b[k], k);
  if (!lines.length && fingerprint(live) !== fingerprint(next)) lines.push("A hidden value changed.");
  return lines.length > 40 ? [...lines.slice(0, 40), `and ${lines.length - 40} more`] : lines;
}

const DESTINATION_FIELD = /(url|uri|host|hostname|server|domain|endpoint|site|proxy)$/i;
// Only a plain reference, or with the one form that trims trailing slashes. Any other code around the value could change
// where it points, so it is not put in.
const SETTINGS_REFERENCE = /\{\{\s*\$\(\s*(?:'Settings'|"Settings")\s*\)(?:\.first\(\)|\.item)\.json\.(\w+)(\.replace\(\/\\\/\+\$\/,\s*''\))?\s*\}\}/g;
/** A scheme and a host written out, and nothing that runs before or inside the host. */
const KNOWN_START = /^[a-z][a-z0-9+.-]*:\/\/([^/?#\s"'`\\{}$]+)(?=[/?#]|$)/i;
const EMBEDDED = /(?:https?|wss?|s?ftp|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/([^/?#\s"'`\\]*)/gi;
const CODE_NODE = /\.(code|function|functionItem|executeCommand|ssh)$/i;

/** The values a plain reference stands for. None when it is not certain which node or value n8n would take. */
function settingsValues(w: Workflow): Map<string, string> {
  const nodes = w.nodes.filter(isSettings);
  const [only] = nodes;
  if (nodes.length !== 1 || !only || only.name !== "Settings" || only.disabled) return new Map();
  const list = assignments(only);
  if (new Set(list.map((a) => a.name)).size !== list.length) return new Map();
  return new Map(list.filter((a) => ["string", "number"].includes(typeof a.value)).map((a) => [a.name, String(a.value).replace(/^=/, "")] as const));
}

/** A host as it is compared and shown: never with a user name or password. */
const hostOf = (authority: string) => authority.slice(authority.lastIndexOf("@") + 1).toLowerCase();

/** Where a node sends, as what is compared mapped to what is shown: the hosts written in its parameters, with `Settings`
 * values put in. What cannot be read before it runs is compared by a hash of the whole text and shown with "?" and its
 * secrets hidden. */
export function destinations(node: Node, workflow: Workflow): Map<string, string> {
  const settings = settingsValues(workflow);
  const found = new Map<string, string>();
  const host = (h: string) => found.set(h, h);
  const unreadable = (about: unknown, label: string) => found.set(`? ${hash(about)}`, `? ${label}`);
  const read = (raw: string, isField: boolean) => {
    const expression = raw.startsWith("=");
    const filled = expression
      ? raw.slice(1).replace(SETTINGS_REFERENCE, (all, name: string, trim?: string) => {
          const value = settings.get(name);
          return value === undefined ? all : trim ? value.replace(/\/+$/, "") : value;
        })
      : raw;
    const text = filled.trim();
    const runs = text.includes("{{");
    if (!isField && !text.includes("://")) return;
    const start = KNOWN_START.exec(text);
    if (runs && !start) return void unreadable([raw, text], redactText(raw));
    if (start) host(hostOf(start[1]!));
    for (const match of text.matchAll(EMBEDDED)) {
      const h = hostOf(match[1]!);
      if (/[{}$]/.test(h)) {
        // A part that runs later in the path of a known address does not move it.
        if (!start) unreadable([raw, text], redactText(raw));
      } else if (h) host(h);
    }
    if (isField && !text.includes("://") && text) host(redactText(hostOf(text)));
  };
  const walk = (v: unknown, name: string) => {
    if (typeof v === "string") read(v, DESTINATION_FIELD.test(name));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k === "value" && typeof x === "string" ? name : k);
  };
  walk(node.parameters ?? {}, "");
  // Code can send anywhere, so it is never readable.
  if (CODE_NODE.test(node.type)) unreadable(node.parameters ?? {}, `code in ${node.name}`);
  return found;
}

/** A kept credential, secret or Settings value that would now go somewhere the target did not send it, per node and for
 * the automation as a whole. `changed` is whether any node's work changes: then an address only known while running may be
 * another one, though it reads the same. */
export function newHosts(p: Plan, live: Workflow, changed: boolean): { node: string; before: string[]; after: string[] }[] {
  const result: { node: string; before: string[]; after: string[] }[] = [];
  const reported = new Set<string>();
  const moved = (was: Map<string, string>, now: Map<string, string>) => [...now.keys()].filter((k) => !was.has(k) || (changed && k.startsWith("? ")));
  for (const { node, before } of p.keepsSecret) {
    const was = destinations(before, live);
    const now = destinations(node, p.body);
    const found = moved(was, now);
    if (!found.length) continue;
    for (const key of now.keys()) reported.add(key);
    result.push({ node: node.name, before: [...was.values()], after: [...now.values()] });
  }
  if (!p.keepsValues && !p.keepsSecret.length) return result;
  const all = (w: Workflow) => new Map(w.nodes.flatMap((n) => [...destinations(n, w)]));
  const was = all(live);
  const now = all(p.body);
  const rest = moved(was, now).filter((k) => !reported.has(k));
  if (rest.length) result.push({ node: "The automation as a whole", before: [...was.values()], after: rest.map((k) => now.get(k)!) });
  return result;
}
