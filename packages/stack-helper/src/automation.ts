// The pure rules of moving an automation (spec 0142, ticket #3812; GLOSSARY: Automation): what an export holds, what an
// overwrite keeps of the live one, what counts as changed by hand, what differs, and where a node sends its data.
import { createHash } from "node:crypto";
import { redact, redactText, REMOVED } from "./redact.js";

/** A node's credential: its type maps to a name and, on a live stack, an id. */
type Credentials = Record<string, { id?: string; name: string }>;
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
const isSchedule = (n: Node) => n.type === "n8n-nodes-base.scheduleTrigger" || n.type === "n8n-nodes-base.cron";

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
function matchNodes(incoming: Node[], live: Node[]): Map<Node, Node> {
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

/** The target's own Settings node, with only the settings the file adds: its version and every other parameter stay. */
function keepSettings(node: Node, live: Node, notes: string[]): Node {
  const kept: Node = { ...node, typeVersion: live.typeVersion, parameters: live.parameters, disabled: live.disabled, onError: live.onError };
  if (node.parameters?.mode === "raw" || live.parameters?.mode === "raw") return kept;
  const names = new Set(assignments(live).map((a) => a.name));
  const added = assignments(node).filter((a) => !names.has(a.name));
  for (const a of added) notes.push(`Settings "${a.name}" is new and has the development value: check it on the target.`);
  if (!added.length) return kept;
  return { ...kept, parameters: { ...live.parameters, assignments: { ...(live.parameters?.assignments as object | undefined), assignments: [...assignments(live), ...added] } } };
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

// The only nodes that may be added or changed beside something kept without a yes: they run no code and address nobody.
// With an expression anywhere in them they are not exempt either.
const LOCAL_ONLY = new Set(["n8n-nodes-base.noOp", "n8n-nodes-base.manualTrigger", "n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.limit"]);
const STICKY = "n8n-nodes-base.stickyNote";

const runs = (v: unknown): boolean =>
  typeof v === "string" ? v.startsWith("=") || v.includes("{{") : v !== null && typeof v === "object" && Object.values(v).some(runs);
const localOnly = (n: Node | undefined) => n === undefined || (LOCAL_ONLY.has(n.type) && !runs(n.parameters ?? {}));

/** What a node does: everything but where it is drawn, its notes and its ids. */
const IGNORED = new Set(["id", "position", "notes", "notesInFlow", "webhookId"]);
const work = (n: Node) => ({ parameters: {}, ...Object.fromEntries(Object.entries(pick(n, NODE_KEYS)).filter(([k, v]) => !IGNORED.has(k) && v !== false && v !== undefined)) });

/** A node's parameters on their way into a question: secrets hidden, long ones cut and said to be. */
export function shown(value: unknown): string {
  if (value === undefined) return "(none)";
  const text = JSON.stringify(value, (_, x: unknown) => (typeof x === "string" ? redactText(x) : x));
  return text.length > 300 ? `${text.slice(0, 300)}... (cut, ${text.length} characters)` : text;
}

/** The changed places between two values, secrets hidden. */
function changedPlaces(before: unknown, after: unknown): string[] {
  const lines: string[] = [];
  const walk = (a: unknown, b: unknown, path: string) => {
    if (hash(a ?? null) === hash(b ?? null)) return;
    if (a && b && typeof a === "object" && typeof b === "object") {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
    } else lines.push(`${path}: ${shown(a)} -> ${shown(b)}`);
  };
  walk(redact(before).value, redact(after).value, "");
  return lines.length ? lines : ["A hidden value changed."];
}

/** What needs a yes because the target keeps a sign-in or a Settings value: any new, changed or removed node that is not
 * local only, and any change to how nodes are connected. Nothing here reads addresses: what a node does with what is kept
 * cannot be told from its parameters, so every difference is asked. Empty when nothing is kept or nothing differs. */
export function changesBesideKept(p: Plan, live: Workflow): string[] {
  if (!p.keepsValues && !p.keepsSecret.length) return [];
  const nodesOf = (w: Workflow) => w.nodes.filter((n) => n.type !== STICKY);
  const [was, now] = [nodesOf(live), nodesOf(p.body)];
  const before = new Map(was.map((n) => [n.name, n]));
  const after = new Set(now.map((n) => n.name));
  const names: string[] = [];
  const details: string[] = [];
  const note = (name: string, ...lines: string[]) => {
    names.push(name);
    details.push(...lines);
  };
  if (after.size !== now.length) note("(two nodes share a name)");
  for (const node of now) {
    const old = before.get(node.name);
    if ((old && hash(work(old)) === hash(work(node))) || (localOnly(old) && localOnly(node))) continue;
    if (!old) note(node.name, `${node.name} is new (${node.type}): ${shown(redact(node.parameters ?? {}).value)}`);
    else note(node.name, ...changedPlaces(work(old), work(node)).map((l) => `${node.name}: ${l}`));
  }
  for (const node of was) if (!after.has(node.name) && !localOnly(node)) note(node.name, `${node.name} is removed (${node.type})`);
  if (hash(live.connections) !== hash(p.body.connections)) note("(connections)", ...changedPlaces(live.connections, p.body.connections).map((l) => `Connections: ${l}`));
  if (!names.length) return [];
  const head = `Nodes concerned: ${names.join(", ")}`;
  return [head, ...(details.length > 40 ? [...details.slice(0, 40), `and ${details.length - 40} more`] : details)];
}
