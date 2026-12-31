// The pure rules of moving an automation (spec 0142, ticket #3812; GLOSSARY: Automation): what an export holds, what an
// overwrite keeps of the live one, what counts as changed by hand, what differs, and where a node sends its data.
import { withoutFlowSuffix } from "../../pack/src/flow-name.js";
import { createHash } from "node:crypto";
import { PAIR_VALUE, redact, REMOVED, shownValue } from "./redact.js";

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
// These name other automations of one stack and say who may call: only the target's own count.
const STACK_SETTINGS = ["errorWorkflow", "callerIds", "callerPolicy"];
const SETTINGS_KEYS = [...KEPT_SETTINGS, "executionOrder", "saveExecutionProgress", "saveManualExecutions", "saveDataErrorExecution", "saveDataSuccessExecution", "executionTimeout", "timeSavedPerExecution", "availableInMCP"];
const NODE_KEYS = ["id", "name", "type", "typeVersion", "position", "parameters", "credentials", "disabled", "webhookId", "notes", "notesInFlow", "executeOnce", "alwaysOutputData", "retryOnFail", "maxTries", "waitBetweenTries", "onError", "continueOnFail"];

/** The node whose values belong to the stack it runs on: the Set node named "Settings". */
export const isSettings = (n: Node) => n.type === "n8n-nodes-base.set" && /^settings$/i.test(n.name.trim());
/** The node of a shipped flow that holds its start key and signing secret. */
const isStartKeys = (n: Node) => n.type === "n8n-nodes-base.set" && /^start keys$/i.test(n.name.trim());
/** A node that says when an automation runs. */
const isSchedule = (n: Node) => n.type === "n8n-nodes-base.scheduleTrigger" || n.type === "n8n-nodes-base.cron";

type Assignment = { name: string; value: unknown };
const assignments = (n: Node) => (n.parameters?.assignments as { assignments?: Assignment[] } | undefined)?.assignments ?? [];

const pick = (object: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(object).filter(([k]) => keys.includes(k)));
const omit = (object: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(object).filter(([k]) => !keys.includes(k)));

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

/** What stands in a kit's flow where the customer puts their own; the kit check takes it for an empty value. */
const fillIn = (what: string) => `<fill in ${what.replace(/[^A-Za-z]+/g, " ").trim().slice(0, 40) || "this"}>`;

// An expression that only reads another value: `$json.x`, `$('Node').item.json.y`, `$env.Z`. Field names in brackets are
// names; a node name must be one of the flow's.
const SEGMENT = String.raw`(?:\.[A-Za-z_]\w{0,60}(?:\(\))?|\[\s*(?:\d{1,4}|'[\w -]{1,64}'|"[\w -]{1,64}")\s*\])`;
const HEAD = String.raw`\$(?:json|binary|input|env|vars|now|today|workflow|execution|node|runIndex|itemIndex|\(\s*(?:'[^'{}\\]{1,128}'|"[^"{}\\]{1,128}")\s*\))`;
const PURE = new RegExp(String.raw`^=(?:\s*\{\{\s*${HEAD}${SEGMENT}*\s*\}\})+\s*$`);
const NODE_NAMED = /(?:\$\(\s*|\$node\[\s*)(?:'([^']*)'|"([^"]*)")/g;

/** Whether a text is an expression with nothing of its own written in it, apart from node and field names. */
function pureReference(value: unknown, nodes: Set<string>): boolean {
  if (typeof value !== "string" || !PURE.test(value)) return false;
  return [...value.matchAll(NODE_NAMED)].every((m) => nodes.has(m[1] ?? m[2]!));
}

/** Where a kit's flow is being made: the names of its nodes and the places the installer fills in. */
type Kit = { nodes: Set<string>; toFill: string[]; web: boolean };

// Keys that hold a thing picked in the builder's accounts, also where the node keeps a plain text.
const PICKED = /(?:[a-z](?:Id|ID|Ids|IDs)|^(?:channel|calendar|sheetName))$/;
// The nodes with a web address of their own, and the settings that write it.
const WEB_NODE = /(?:^|\.)(?:webhook|wait|form|formTrigger|chatTrigger|mcpTrigger)$/;
const WEB_PATH = /^(?:path|webhookPath|webhookSuffix)$/;

const join = (path: string, k: string) => (path ? `${path}.${k}` : k);

/** A value that is the builder's unless it only refers to another one: emptied, and named to be filled in. */
function own(value: unknown, field: string, path: string, kit: Kit): unknown {
  if (value === "" || value === null || value === undefined || pureReference(value, kit.nodes)) return value;
  kit.toFill.push(path);
  return Array.isArray(value) ? [] : fillIn(field);
}

/** A table mapping: the cached columns and the matched ones go, and so does every value that is not a reference. */
function mapper(o: Record<string, unknown>, path: string, kit: Kit): Record<string, unknown> {
  const out: Record<string, unknown> = { ...o };
  if ("schema" in out) out.schema = [];
  if ("matchingColumns" in out) out.matchingColumns = [];
  const value = out.value;
  if (value && typeof value === "object") out.value = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, own(v, k, join(path, `value.${k}`), kit)]));
  return out;
}

/** Takes out of one parameter value what belongs to the stack it was built on; records each place to fill in. */
function forOthers(value: unknown, field: string, path: string, kit: Kit): unknown {
  if (value === REMOVED) {
    kit.toFill.push(path);
    return fillIn(field);
  }
  if ((PICKED.test(field) && field !== "webhookId") || (kit.web && WEB_PATH.test(field))) {
    if (Array.isArray(value) || typeof value !== "object") return typeof value === "boolean" ? value : own(value, field, path, kit);
  }
  if (Array.isArray(value)) return value.map((v, i) => forOthers(v, field, `${path}[${i}]`, kit));
  if (value === null || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  // A picked resource (a sheet, a channel, a list) names a thing in the builder's own accounts, with its title and address.
  if (o.__rl === true) return { __rl: true, mode: o.mode, value: pureReference(o.value, kit.nodes) ? o.value : own(o.value || fillIn(field), field, path, kit) };
  if ("mappingMode" in o) return mapper(o, path, kit);
  return Object.fromEntries(
    Object.entries(o)
      // What n8n remembered of a picked thing: its title, address and columns.
      .filter(([k]) => !k.startsWith("cachedResult"))
      .map(([k, v]) => [k, k === "schema" && Array.isArray(v) ? [] : forOthers(v, k, join(path, k), kit)]),
  );
}

// What a Set node holds, in any of its versions. Anything else is refused rather than passed on unread.
const SET_PARAMETERS = new Set(["mode", "jsonOutput", "values", "fields", "assignments", "options", "includeOtherFields", "keepOnlySet", "duplicateItem", "duplicateCount", "include", "includeFields", "excludeFields"]);
const ENTRY_KEYS = new Set(["id", "name", "type"]);

/** The Settings node with no value of the builder's: a text is filled in by whoever installs, a number or a switch stays. */
function emptySettings(node: Node, kit: Kit): Record<string, unknown> {
  const unknown = (what: string): never => {
    throw new Error(`The node "${node.name}" has settings in a shape the helper does not know (${what}), so it cannot be emptied. Set it up again in a current Set node.`);
  };
  const group = (v: unknown, what: string) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : unknown(what));
  const entry = (raw: unknown, what: string) => {
    const e = group(raw, what);
    if (typeof e.name !== "string") unknown(what);
    const name = e.name as string;
    return Object.fromEntries(
      Object.entries(e).map(([k, v]) => {
        if (ENTRY_KEYS.has(k)) return [k, v];
        if (!PAIR_VALUE.test(k)) return unknown(`${what}.${k}`);
        if (typeof v === "number" || typeof v === "boolean" || v === null || v === "" || pureReference(v, kit.nodes)) return [k, v];
        kit.toFill.push(name);
        const list = k === "arrayValue" || Array.isArray(v) || e.type === "array" || e.type === "arrayValue";
        const object = k === "objectValue" || (typeof v === "object" && !list) || e.type === "object" || e.type === "objectValue";
        return [k, list ? (typeof v === "string" ? "[]" : []) : object ? (typeof v === "string" ? "{}" : {}) : fillIn(name)];
      }),
    );
  };
  const list = (v: unknown, what: string) => (Array.isArray(v) ? v.map((e, i) => entry(e, `${what}[${i}]`)) : unknown(what));
  const p = node.parameters ?? {};
  for (const k of Object.keys(p)) if (!SET_PARAMETERS.has(k)) unknown(k);
  if (p.mode !== undefined && p.mode !== "manual" && p.mode !== "raw") unknown("mode");
  if (p.options !== undefined && Object.values(group(p.options, "options")).some((v) => typeof v !== "boolean")) unknown("options");
  const out: Record<string, unknown> = { ...p };
  if (p.jsonOutput !== undefined) {
    kit.toFill.push("jsonOutput");
    out.jsonOutput = "{}";
  }
  // A Set node up to version 2 keeps its values by kind, 3.0 to 3.2 as `fields.values`, later ones as `assignments`.
  if (p.values !== undefined) out.values = Object.fromEntries(Object.entries(group(p.values, "values")).map(([kind, v]) => [kind, list(v, `values.${kind}`)]));
  for (const [key, inner] of [["fields", "values"], ["assignments", "assignments"]] as const) {
    if (p[key] === undefined) continue;
    const held = group(p[key], key);
    if (Object.keys(held).some((k) => k !== inner)) unknown(key);
    if (held[inner] !== undefined) out[key] = { [inner]: list(held[inner], `${key}.${inner}`) };
  }
  return out;
}

/** The flow with the builder's own Ziffr address, wherever it is written, replaced by a place to fill in: a ziffr.net
 * address too, as the flow report takes no written one for the installer's Ziffr. */
function withoutOwnZiffr(flow: Workflow, ziffrUrls: (string | undefined)[], toFill: { node: string; field: string }[]): Workflow {
  const hosts = ziffrUrls.flatMap((url) => {
    try {
      return [new URL(url ?? "").host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")];
    } catch {
      return [];
    }
  });
  if (!hosts.length) return flow;
  const own = new RegExp(String.raw`(?:https?://|(?<![\w.@-]))(?:` + hosts.join("|") + String.raw`)(?![\w-]|\.\w|:\d)`, "gi");
  let found = false;
  const clean = (value: unknown): unknown => {
    if (typeof value === "string") {
      const out = value.replace(own, "<ziffrUrl>");
      found ||= out !== value;
      return out;
    }
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [clean(k) as string, clean(v)]));
    return value;
  };
  const nodes = flow.nodes.map((node) => {
    found = false;
    const out = clean(node) as Node;
    if (found) toFill.push({ node: out.name, field: "ziffrUrl" });
    return out;
  });
  return { ...(clean({ ...flow, nodes: [] }) as Workflow), nodes };
}

/** What the person is asked about a name that still has Ziffr's separator. */
export const nameQuestion = (name: string, before: string) => `The name of the workflow, “${name}”, may hold the name of a Metric or Workspace. Change it in the file if it does, before ${before}.`;

/** An exported automation as a flow of a Starter Kit, for other people's stacks: no credential, not even its name, no
 * Settings text, nothing picked in the builder's accounts, no web address of its own. It does not replace the kit check,
 * which also refuses what this cannot recognise, nor reading the file: other written text stays. */
export function kitFlow(exported: Workflow, ziffrUrls: (string | undefined)[] = []): { flow: Workflow; toFill: { node: string; field: string }[]; logins: { node: string; type: string }[]; confirm: string[] } {
  const toFill: { node: string; field: string }[] = [];
  const logins: { node: string; type: string }[] = [];
  const names = new Set(exported.nodes.map((n) => n.name));
  const nodes = exported.nodes.map((original) => {
    for (const type of neededCredentials(original)) logins.push({ node: original.name, type });
    const node = pick(original, NODE_KEYS) as Node;
    delete node.credentials;
    // The id in a web address is this stack's: whoever has it can call it.
    delete node.webhookId;
    const kit: Kit = { nodes: names, toFill: [], web: WEB_NODE.test(node.type) };
    // "Start keys" holds what a call is checked against: emptied like Settings.
    node.parameters = isSettings(node) || isStartKeys(node)
      ? emptySettings(node, kit)
      : (forOthers(node.parameters ?? {}, "", "", kit) as Record<string, unknown>);
    for (const field of kit.toFill) toFill.push({ node: node.name, field });
    return node;
  });
  const settings = omit(pick(exported.settings ?? {}, SETTINGS_KEYS), STACK_SETTINGS);
  const flow = withoutOwnZiffr({ name: withoutFlowSuffix(exported.name, { nodes: exported.nodes }), nodes, connections: exported.connections, settings }, ziffrUrls, toFill);
  // A name that is not one of Ziffr's and still has its separator may hold a Metric or Workspace name (the note that
  // tells a connected flow apart can be deleted), so the builder is asked about it.
  const confirm = flow.name.includes(" · ") ? [nameQuestion(flow.name, "you publish")] : [];
  return { flow, toFill, logins, confirm };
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
  // A placeholder of the file never replaces what the target has filled in (a signing secret, a sheet id).
  if (typeof value === "string" && value.startsWith("REPLACE-WITH-") && typeof live === "string" && live !== REMOVED && !live.startsWith("REPLACE-WITH-")) {
    kept.push(path);
    return live;
  }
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

/** A node another system calls: its path and whether it is on belong to the stack it runs on. */
const isWebhook = (n: Node) => n.type === "n8n-nodes-base.webhook";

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
    if (isWebhook(node)) {
      // Other systems call the target's address: it and the switch stay. A new one has to be entered in the source.
      if (before && isWebhook(before)) node = { ...node, parameters: { ...node.parameters, path: before.parameters?.path }, disabled: before.disabled };
      else result.notes.push(`"${node.name}" is a new webhook here: enter the target's address in the system that calls it.`);
    }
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
  if (!live) result.body.settings = omit(incoming.settings ?? {}, STACK_SETTINGS);
  else {
    // What is kept comes from the target alone: a setting it does not have is not filled in by the file.
    result.body.settings = { ...omit(incoming.settings ?? {}, KEPT_SETTINGS), ...pick(live.settings ?? {}, KEPT_SETTINGS) };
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
    const kept = isSettings(n) ? { names: assignments(n).map((a) => a.name) } : isSchedule(n) ? {} : isWebhook(n) ? { ...n.parameters, path: undefined } : (n.parameters ?? {});
    return { name: n.name, type: n.type, typeVersion: n.typeVersion, parameters: kept, disabled: isSchedule(n) || isWebhook(n) ? false : n.disabled === true, onError: n.onError };
  });
  const settings = pick(w.settings ?? {}, SETTINGS_KEYS.filter((k) => !KEPT_SETTINGS.includes(k)));
  return { name: w.name, nodes: nodes.sort((a, b) => (a.name < b.name ? -1 : 1)), connections: w.connections, settings };
}

/** The fingerprint the link file keeps of what the helper wrote, to tell a change by hand. */
export const fingerprint = (w: Workflow) => hash(replaceable(w));

const isGroup = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && Object.keys(v).length > 0;

/** Every place where two values differ, one line each, found on the raw values and masked only for showing. */
function changes(before: unknown, after: unknown, root: string): string[] {
  const lines: string[] = [];
  // A header or assignment is a pair of `name` and `value`: the name says what the value is.
  const nameOf = (side: unknown, key: string, outer: string) => {
    const pair = (side as { name?: unknown } | undefined)?.name;
    return Array.isArray(side) ? outer : PAIR_VALUE.test(key) && typeof pair === "string" ? pair : key;
  };
  const walk = (a: unknown, b: unknown, path: string, nameA: string, nameB: string) => {
    if (a !== undefined && b !== undefined && hash(a) === hash(b)) return;
    const step = (x: unknown, y: unknown) => {
      for (const k of new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {})])) {
        const next = Array.isArray(x ?? y) ? `${path}[${k}]` : path ? `${path}.${k}` : k;
        const name = (side: unknown, outer: string) => (Array.isArray(side) ? outer : nameOf(side, k, outer));
        walk((x as Record<string, unknown> | undefined)?.[k], (y as Record<string, unknown> | undefined)?.[k], next, name(x, nameA), name(y, nameB));
      }
    };
    if (isGroup(a) && (isGroup(b) || b === undefined)) return step(a, b);
    if (isGroup(b) && a === undefined) return step(a, b);
    if (isGroup(a) || isGroup(b)) {
      lines.push(`${path}: ${isGroup(a) ? "(a group)" : shownValue(nameA, a)} -> ${isGroup(b) ? "(a group)" : shownValue(nameB, b)}`);
      return isGroup(a) ? step(a, undefined) : step(undefined, b);
    }
    const [was, now] = [shownValue(nameA, a), shownValue(nameB, b)];
    lines.push(`${path}: ${was} -> ${now}${was === now ? " (it changed where it is not shown)" : ""}`);
  };
  walk(before, after, root, root, root);
  return lines;
}

const byName = (nodes: Node[], value: (n: Node) => unknown) => {
  const out: Record<string, unknown> = {};
  for (const [i, n] of nodes.entries()) out[n.name in out ? `${n.name} (${i})` : n.name] = value(n);
  return out;
};

/** A node's parameters for a question, one line each. */
export const parameterLines = (n: Node) => changes(undefined, n.parameters ?? {}, n.name).map((line) => line.replace(": (none) -> ", ": "));

/** The differences between what is on the target and what would replace it, secrets hidden. */
export function differences(live: Workflow, next: Workflow): string[] {
  const view = (w: Workflow) => {
    const r = replaceable(w);
    return { ...r, nodes: byName(r.nodes as Node[], (n) => n) };
  };
  const lines = changes(view(live), view(next), "");
  if (!lines.length && fingerprint(live) !== fingerprint(next)) lines.push("A hidden value changed.");
  return lines;
}

/** Everything putting a saved version back would change, with what an overwrite keeps: on or off, credentials by name,
 * Settings values, schedule and workflow settings. The first line always says whether it will be on. */
export function putBackChanges(live: Workflow & { active: boolean }, saved: Workflow & { active: boolean }): string[] {
  const onOff = (on: boolean) => (on ? "on" : "off");
  const first = live.active === saved.active ? `It stays ${onOff(live.active)}.` : `It is ${onOff(live.active)} now and will be switched ${onOff(saved.active)}.`;
  const view = (w: Workflow) => ({
    name: w.name,
    "workflow settings": pick(w.settings ?? {}, SETTINGS_KEYS),
    nodes: byName(w.nodes, (n) => ({
      ...omit(pick(n, NODE_KEYS), ["id", "name", "position", "credentials"]),
      ...(n.credentials ? { credentials: Object.fromEntries(Object.entries(n.credentials).map(([type, c]) => [type, `${c.name}${c.id ? ` (id ${c.id})` : ""}`])) } : {}),
    })),
    connections: w.connections,
  });
  return [first, ...changes(view(live), view(saved), "")];
}

// The only nodes that may be added beside something kept without a yes, and only unwired: they run no code and address
// nobody. With an expression anywhere in them they are not exempt either.
const LOCAL_ONLY = new Set(["n8n-nodes-base.noOp", "n8n-nodes-base.manualTrigger", "n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.limit"]);
const STICKY = "n8n-nodes-base.stickyNote";

const runs = (v: unknown): boolean =>
  typeof v === "string" ? v.startsWith("=") || v.includes("{{") : v !== null && typeof v === "object" && Object.values(v).some(runs);
const localOnly = (n: Node) => LOCAL_ONLY.has(n.type) && !runs(n.parameters ?? {});

/** Whether any connection starts or ends at the node. */
function wired(name: string, connections: Record<string, unknown>): boolean {
  const names = (v: unknown): boolean => v !== null && typeof v === "object" && ((v as { node?: unknown }).node === name || Object.values(v).some(names));
  return Object.hasOwn(connections, name) || names(connections);
}

/** What a node does: everything but where it is drawn, its notes and its ids. */
const IGNORED = new Set(["id", "position", "notes", "notesInFlow", "webhookId"]);
const work = (n: Node) => ({ parameters: {}, ...Object.fromEntries(Object.entries(pick(n, NODE_KEYS)).filter(([k, v]) => !IGNORED.has(k) && v !== false && v !== undefined)) });

/** What needs a yes because the target keeps a sign-in or a Settings value: any change to a node that is there, any
 * removed node, any new node that is wired or not local only, and any change to the connections, the workflow settings or
 * the name. Nothing here reads addresses: what a node does with what is kept cannot be told from its parameters, so every
 * difference is asked. Empty when nothing is kept or nothing differs. */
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
    if (old ? hash(work(old)) === hash(work(node)) : localOnly(node) && !wired(node.name, p.body.connections)) continue;
    if (!old) note(node.name, `${node.name} is new (${node.type})`, ...changes(undefined, node.parameters ?? {}, node.name));
    else note(node.name, ...changes(work(old), work(node), node.name));
  }
  for (const node of was) if (!after.has(node.name)) note(node.name, `${node.name} is removed (${node.type})`);
  if (hash(live.connections) !== hash(p.body.connections)) note("(connections)", ...changes(live.connections, p.body.connections, "Connections"));
  const settings = (w: Workflow) => pick(w.settings ?? {}, SETTINGS_KEYS);
  if (hash(settings(live)) !== hash(settings(p.body))) note("(workflow settings)", ...changes(settings(live), settings(p.body), "Workflow settings"));
  if (live.name !== p.body.name) note("(name)", ...changes(live.name, p.body.name, "Name"));
  return names.length ? [`Nodes concerned: ${names.join(", ")}`, ...details] : [];
}
