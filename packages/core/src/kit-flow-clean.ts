// Cleaning a raw n8n export for a Starter Kit (spec 0142; GLOSSARY: Starter Kit): credentials, webhook and instance ids,
// pinned data, the Feed Key, other secrets and the author's Ziffr address are taken out, and every removal is told in
// words that never repeat what was removed. Also lists everything the author wrote into the flow, so none ships unnoticed.
// Security: untrusted input, bounded by the caller. This only tidies; flowProblem stays the gate that refuses what is left.
import { createHash } from "node:crypto";
import { withoutFlowSuffix } from "@ziffr/pack/flow-name";
import { refusedIn } from "@ziffr/pack/kit-secrets";
import { startHereText } from "./feed-template-download";
import { N8N_NOTE_KEY } from "./n8n-workflow";
import { sheetStartHere } from "./sheet-connect-file";

/** What stands where a secret or a private value was. */
export const YOUR_VALUE = "<your value>";
const YOUR_KEY = "zk_your_feed_key";
const ADDRESS = "https://replace-with-your-ziffr-address";

const SECRET_FIELD = /(?:password|passwd|passphrase|secret|start[_-]?key|token|api[_-]?key|authorization|private[_-]?key|cookie)$/i;
const ZIFFR_KEY = /\b(?:zk|zfr|ziffr)_(?!your_)[A-Za-z0-9_-]{8,}/g;
const OUR_API = /https?:\/\/(?![^/?#\s"']*ziffr\.net(?![\w.-]))(?!replace-with-your-ziffr-address)[^/?#\s"'{}]+(?=\/api\/v1\/(?:feed|feeds|observations|metrics|values)(?![\w.-]))/g;
// Or a run of 32 hex digits, as in the address a download makes: it is someone's live address.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32}/i;
const CODE_FIELD = /^(?:jsCode|pythonCode|functionCode|query)$/;
// A value read from elsewhere when the flow runs, as the kit check knows references.
const REF = String.raw`\$(?:env|vars|secrets|json|binary|input|node|credentials|workflow|execution|\(\s*(?:'[^'{}]{1,80}'|"[^"{}]{1,80}")\s*\))(?:\.[A-Za-z_]\w{0,60}(?:\(\))?|\[\s*(?:\d{1,4}|'[\w -]{1,64}'|"[\w -]{1,64}")\s*\]){1,12}`;
// Nothing of the author's own: references only, or exactly one of the blanks Ziffr and its templates write. A text
// that merely looks like a blank ("<Jane Smith>", "replace-with-care") is a value. Never "contains a blank".
const SCHEME = String.raw`(?:(?:[Bb]earer|[Bb]asic|[Tt]oken)\s+)?`;
const BLANK = new RegExp(
  String.raw`^(?:=\s*${SCHEME}(?:\{\{\s*${REF}\s*\}\}\s*)+|${SCHEME}\{\{\s*${REF}\s*\}\}|<your (?:value|key|words)>|<fill in [A-Za-z]{1,40}>|\$\{[A-Z_][A-Z0-9_]{0,60}\}|${SCHEME}(?:zk_your_feed_key|x{3,}|\.{3})|https://replace-with-your-ziffr-address(?:/api/v1/[a-z-]{1,30})?|)$`,
);
const WEBHOOK_NODE = /(?:webhook|wait|form|formTrigger|chatTrigger|mcpTrigger)$/i;
// Header and query pairs carry keys under any name, so only a value under a name known to be harmless stays.
const PAIRS = /header|quer(?:y|ies)/i;
const HARMLESS = /^(?:accept|accept-encoding|accept-language|content-type|limit|offset|page|per[_-]?page|page[_-]?size|sort|order|format)$/i;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);

const read = (text: string): { name?: unknown; id?: unknown } => {
  try {
    return (JSON.parse(text) as { name?: unknown; id?: unknown } | null) ?? {};
  } catch {
    return {};
  }
};
// Short enough for the kit check's file name, with the mark behind it.
const fileBase = (cleaned: string) => String(read(cleaned).name ?? "").split(" · ")[0].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 70).replace(/-+$/, "") || "automation";
const hashMark = (of: string) => createHash("sha256").update(of).digest("hex").slice(0, 6);

/** The short mark at the end of a kept file's name, the same for the same flow whatever it is called; "" for none. */
export const keptMark = (file: string): string => /-([0-9a-f]{6})(?:-\d+)?\.json$/.exec(file)?.[1] ?? "";

/** The file name an uploaded export is kept under: always after the cleaned flow, never the sent file's own name, which
 * n8n takes from the flow and so may name a Metric or Workspace. The short mark of the flow's id (else of the cleaned
 * text) keeps two downloads of one template apart and lets the same one sent again replace itself. */
export function keptFileName(raw: string, cleaned: string): string {
  return `${fileBase(cleaned)}-${hashMark(String(read(raw).id ?? cleaned))}.json`;
}

/** The file name of a kept flow whose workflow name was changed: after the new name by the same rules, the old file's
 * mark staying, so the old name does not travel on. Counted up past a name in `taken`. */
export function renamedFileName(file: string, before: string, after: string, taken: ReadonlySet<string>): string {
  if (read(before).name === read(after).name) return file;
  const stem = `${fileBase(after)}-${keptMark(file) || hashMark(after)}`;
  let next = `${stem}.json`;
  for (let n = 2; taken.has(next); n++) next = `${stem}-${n}.json`;
  return next;
}

/** One raw export, cleaned: the text and what was removed. A text that is not a flow comes back as it is, for the
 * check to say why it is refused. */
export function cleanFlow(text: string, { workspace }: { workspace?: string } = {}): { text: string; removed: string[] } {
  let flow: unknown;
  try {
    flow = JSON.parse(text);
  } catch {
    return { text, removed: [] };
  }
  if (!isObj(flow) || !Array.isArray(flow.nodes)) return { text, removed: [] };
  const removed = new Set<string>();
  const drop = (o: Obj, key: string, words: string) => {
    const v = o[key];
    if (v === undefined) return;
    delete o[key];
    if (v !== null && !(typeof v === "object" && !Object.keys(v).length)) removed.add(words);
  };
  try {
    for (const [key, words] of [["pinData", "Pinned test data"], ["staticData", "Data n8n saved while the flow ran"], ["meta", "Details of your n8n"], ["id", "The flow’s id in your n8n"], ["versionId", "The flow’s version id"], ["shared", "Who the flow is shared with"], ["tags", "Your n8n tags"]] as const) drop(flow, key, words);
    if (isObj(flow.settings)) for (const key of ["errorWorkflow", "callerIds"]) drop(flow.settings, key, "Links to other flows in your n8n");
    if (typeof flow.name === "string") {
      // What Ziffr put behind the name at the download names a Metric and a Workspace: never published.
      const base = withoutFlowSuffix(flow.name, { nodes: flow.nodes, workspace });
      if (base !== flow.name) removed.add("The Metric and Workspace names Ziffr put into the name of the flow");
      flow.name = cleanText(base, "the name of the flow", "the flow", removed);
    }
    if (isObj(flow.settings)) drop(flow.settings, "timezone", "Your time zone");
    const renamed = renameNodes(flow.nodes, removed);
    const keyed: Obj[] = [];
    if (flow.connections !== undefined) flow.connections = connectionsOf(flow.connections, flow.nodes, renamed);
    for (const node of flow.nodes) {
      if (!isObj(node)) continue;
      const name = typeof node.name === "string" ? node.name.slice(0, 80) : "A node";
      drop(node, "credentials", "Links to your credentials (the installer connects their own)");
      drop(node, "webhookId", "Webhook ids");
      drop(node, "id", "Node ids");
      if (typeof node.notes === "string") node.notes = cleanText(node.notes, "a note", name, removed);
      const p = node.parameters;
      if (!isObj(p)) continue;
      if (node.type === STICKY_NOTE && typeof p.content === "string") {
        const content = withoutKeyClaim(p.content);
        if (content !== p.content) removed.add(`Ziffr’s words in the note “${name}” that the file holds your key`);
        p.content = content;
      }
      if (node.type === HTTP_REQUEST && ownKeyHeader(p)) keyed.push(p);
      if (typeof node.type === "string" && WEBHOOK_NODE.test(node.type)) {
        const plain = `ziffr-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "webhook"}`;
        for (const [o, key] of [[p, "path"], [p, "webhookSuffix"], [p.options, "path"], [p.options, "webhookSuffix"]] as const) {
          if (isObj(o) && typeof o[key] === "string" && UUID.test(o[key] as string)) {
            o[key] = plain;
            removed.add(`A random webhook path in “${name}”, now “${plain}”`);
          }
        }
      }
      walk(p, name, removed, 0, false);
    }
    // After every node is cleaned, so a Settings step's address is read as it will be shipped.
    for (const p of keyed) if (callsBlankZiffr(p.url, flow.nodes)) useOwnSignIn(p);
  } catch {
    return { text, removed: [] };
  }
  return { text: JSON.stringify(flow), removed: [...removed] };
}

const HTTP_REQUEST = "n8n-nodes-base.httpRequest";
const STICKY_NOTE = "n8n-nodes-base.stickyNote";

const OWN_KEY_STEP = "open the steps that call Ziffr and give them a Header Auth credential of your own: name Authorization, value the word Bearer, a space and your Feed Key.";
const SHEET_CLAIM = "This file holds your Ziffr key: keep it to yourself. In Ziffr you can cancel the key at any time.";

// Ziffr's own notes that say the file holds a key, each with what is true once it is gone. Only Ziffr's exact words are
// changed: what a publisher wrote is theirs, and is listed for them to read.
function withoutKeyClaim(note: string): string {
  const any = note === startHereText("", true, { ownRows: true });
  if (any || note === startHereText("", true)) {
    return [
      "## Start here",
      "This file holds no Feed Key. Three things are left:",
      `1. Check your Ziffr address in the Settings node, then ${OWN_KEY_STEP}`,
      any ? "2. Replace the empty step Put your system here with your own steps." : "2. Connect the other system: open its nodes and choose or create its login.",
      "3. Press Execute workflow, then switch the workflow on.",
    ].join("\n");
  }
  for (const [tool, signIn] of [["google", "google"], ["excel", "excel"], ["excel", "sharepoint"]] as const) {
    if (note === sheetStartHere(tool, signIn)) return note.replace(SHEET_CLAIM, `This file holds no Ziffr key: ${OWN_KEY_STEP}`);
  }
  return note.startsWith("## Send a number to Ziffr\n") ? note.replace(N8N_NOTE_KEY, `This file holds no Feed Key: ${OWN_KEY_STEP}`) : note;
}
const KEY_HEADER = /^Bearer (?:zk|zfr|ziffr)_[A-Za-z0-9_-]{8,}$/;

const headersOf = (p: Obj): Obj[] => {
  const list = isObj(p.headerParameters) ? p.headerParameters.parameters : undefined;
  return Array.isArray(list) ? list.filter(isObj) : [];
};
const isAuthorization = (h: Obj) => typeof h.name === "string" && h.name.toLowerCase() === "authorization";

// No pagination, or the kind the shipped templates use: the same address again with another query value.
function staysOnAddress(pagination: unknown): boolean {
  if (pagination === undefined) return true;
  const how = isObj(pagination) ? pagination.pagination : undefined;
  if (!isObj(how) || how.paginationMode !== "updateAParameterInEachRequest") return false;
  const list = isObj(how.parameters) ? how.parameters.parameters : undefined;
  return Array.isArray(list) && list.every((x) => isObj(x) && x.type === "qs");
}

// The shape Ziffr's own download writes: one Authorization header holding a Ziffr key and no other sign-in.
function ownKeyHeader(p: Obj): boolean {
  if ((p.authentication !== undefined && p.authentication !== "none") || p.nodeCredentialType !== undefined) return false;
  // A proxy sees the header, and a next page may be any address: neither may carry the installer's key.
  if (p.options !== undefined && (!isObj(p.options) || p.options.proxy !== undefined || !staysOnAddress(p.options.pagination))) return false;
  const auth = headersOf(p).filter(isAuthorization);
  return auth.length === 1 && typeof auth[0]!.value === "string" && KEY_HEADER.test(auth[0]!.value);
}

// Only the address the installer fills in with their own Ziffr: their key must never be offered to any other.
function callsBlankZiffr(url: unknown, nodes: unknown[]): boolean {
  if (typeof url !== "string") return false;
  if (url.replace(/^=/, "").startsWith(`${ADDRESS}/api/v1/`)) return true;
  const ref = /^=\{\{\s*\$\('([^'{}]{1,80})'\)\.(?:first\(\)|item)\.json\.(\w{1,60})\s*\}\}\/api\/v1\//.exec(url);
  if (!ref) return false;
  const held = nodes.filter((n): n is Obj => isObj(n) && n.name === ref[1]);
  const p = held.length === 1 && isPlainSet(held[0]!) ? (held[0]!.parameters as Obj) : undefined;
  const set = p && isObj(p.assignments) ? p.assignments.assignments : undefined;
  const values = Array.isArray(set) ? set.filter((a) => isObj(a) && a.name === ref[2]) : [];
  return values.length === 1 && (values[0] as Obj).value === ADDRESS;
}

// Only an Edit Fields step that hands on exactly what its fields list says.
function isPlainSet(n: Obj): boolean {
  const p = n.parameters;
  return n.type === "n8n-nodes-base.set" && !n.disabled && typeof n.typeVersion === "number" && n.typeVersion >= 3.3 &&
    isObj(p) && (p.mode === undefined || p.mode === "manual") && p.jsonOutput === undefined;
}

// The key is gone, so the step asks for the installer's own credential instead of carrying a blank header.
function useOwnSignIn(p: Obj) {
  const rest = headersOf(p).filter((h) => !isAuthorization(h));
  if (rest.length) p.headerParameters = { parameters: rest };
  else {
    delete p.headerParameters;
    delete p.sendHeaders;
  }
  p.authentication = "genericCredentialType";
  p.genericAuthType = "httpHeaderAuth";
}

// A step's name holding a key or a private value is replaced; answers old and new, for the connections.
function renameNodes(nodes: unknown[], removed: Set<string>): Map<string, string> {
  const renamed = new Map<string, string>();
  for (const [i, node] of nodes.entries()) {
    if (!isObj(node) || typeof node.name !== "string" || !isPrivate(node.name)) continue;
    renamed.set(node.name, `Step ${i + 1}`);
    node.name = `Step ${i + 1}`;
    removed.add(`A private value in the name of step ${i + 1}`);
  }
  return renamed;
}

// The review never lists the connections, so they are built anew from what n8n writes there: nothing but the names of
// steps in this flow, connection types and input numbers. Empty outputs stay, as their place says which output it is.
const LINK = /^(?:main|ai_[A-Za-z]{1,30})$/;
function connectionsOf(connections: unknown, nodes: unknown[], renamed: Map<string, string>): Obj {
  const names = new Set(nodes.flatMap((n) => (isObj(n) && typeof n.name === "string" ? [n.name] : [])));
  const step = (name: unknown) => {
    if (typeof name !== "string") return undefined;
    const now = renamed.get(name) ?? name;
    return names.has(now) ? now : undefined;
  };
  const target = (t: unknown) => {
    const node = isObj(t) ? step(t.node) : undefined;
    if (!node || !isObj(t) || typeof t.type !== "string" || !LINK.test(t.type)) return [];
    const index = Number.isInteger(t.index) && (t.index as number) >= 0 && (t.index as number) < 1000 ? (t.index as number) : 0;
    return [{ node, type: t.type, index }];
  };
  return Object.fromEntries(Object.entries(isObj(connections) ? connections : {}).flatMap(([from, types]) => {
    const source = step(from);
    if (!source || !isObj(types)) return [];
    const outputs = Object.entries(types).flatMap(([type, list]) =>
      LINK.test(type) && Array.isArray(list) ? [[type, list.map((o) => (Array.isArray(o) ? o.flatMap(target) : []))] as const] : []);
    return [[source, Object.fromEntries(outputs)]];
  }));
}

const isPrivate = (text: string) => text.search(ZIFFR_KEY) >= 0 || refusedIn(text, "flow").length > 0;

// JSON written as text for headers or the query: the same rule as for pairs. Anything else is left to be shown.
function blankJson(text: string, node: string, removed: Set<string>): string {
  let v: unknown;
  try {
    v = JSON.parse(text.replace(/^=/, ""));
  } catch {
    return text;
  }
  if (!isObj(v)) return text;
  let blanked = false;
  for (const [name, x] of Object.entries(v)) {
    if (HARMLESS.test(name) || (typeof x === "string" && BLANK.test(x))) continue;
    v[name] = YOUR_VALUE;
    blanked = true;
    removed.add(`A header or query value in “${node}”, field “${name.slice(0, 40)}”`);
  }
  return blanked ? `${text.startsWith("=") ? "=" : ""}${JSON.stringify(v)}` : text;
}

function walk(value: unknown, node: string, removed: Set<string>, depth: number, pairs: boolean) {
  // Deeper than any real flow: left as it is, for the check to refuse.
  if (depth > 40) return;
  if (Array.isArray(value)) {
    value.forEach((item, i) => {
      if (typeof item === "string") value[i] = cleanText(item, "a list", node, removed);
      else walk(item, node, removed, depth + 1, pairs);
    });
    return;
  }
  if (!isObj(value)) return;
  // A document, sheet, channel or flow picked from the author's account: the installer picks their own.
  if (value.__rl === true) {
    delete value.cachedResultName;
    delete value.cachedResultUrl;
    if (value.value !== undefined && !(typeof value.value === "string" && BLANK.test(value.value))) {
      value.value = "";
      removed.add(`Something chosen from your account in “${node}” (the installer chooses their own)`);
    }
    return;
  }
  // A column mapper keeps the columns of the author's own sheet or table beside what is mapped.
  if (typeof value.mappingMode === "string") {
    for (const key of ["schema", "matchingColumns"]) {
      const v = value[key];
      delete value[key];
      if (Array.isArray(v) && v.length) removed.add(`The columns of your sheet or table in “${node}”`);
    }
  }
  const pair = typeof value.name === "string" ? value.name : typeof value.key === "string" ? value.key : "";
  for (const key of Object.keys(value)) {
    if (isPrivate(key)) {
      delete value[key];
      removed.add(`A private value used as a field name in “${node}”`);
      continue;
    }
    let v = value[key];
    const isValue = key === "value" || key === "stringValue";
    const field = (isValue ? pair || key : key).slice(0, 40);
    const secret = SECRET_FIELD.test(key) || (isValue && SECRET_FIELD.test(pair));
    if (pairs && isValue && pair && !secret && !HARMLESS.test(pair) && (typeof v === "number" || (typeof v === "string" && !BLANK.test(v)))) {
      // The Ziffr key and address are told as what they are before the value goes.
      if (typeof v === "string") cleanText(v, `field “${field}”`, node, removed);
      value[key] = YOUR_VALUE;
      removed.add(`A header or query value in “${node}”, field “${field}”`);
      continue;
    }
    if (typeof v !== "string") {
      walk(v, node, removed, depth + 1, pairs || PAIRS.test(key));
      continue;
    }
    if (key === "jsonHeaders" || key === "jsonQuery") v = blankJson(v, node, removed);
    const text = v as string;
    if (secret && !BLANK.test(text)) {
      const bearer = /authorization/i.test(field);
      value[key] = bearer ? `Bearer ${YOUR_KEY}` : YOUR_VALUE;
      removed.add(`${bearer ? "The Feed Key or other sign-in" : "A secret"} in “${node}”, field “${field}”`);
    } else if (isValue && /^ziffr(?:base)?(?:url|address)$/i.test(pair) && /^=?https?:\/\/(?!replace-with)/i.test(text)) {
      value[key] = ADDRESS;
      removed.add(`Your Ziffr address in “${node}”`);
    } else {
      value[key] = cleanText(text, CODE_FIELD.test(key) ? "code" : `field “${field}”`, node, removed);
    }
  }
}

// Keys and the Ziffr address are replaced where they stand; anything else the check would refuse replaces the whole
// value, except in code, which only its author can put right.
function cleanText(text: string, where: string, node: string, removed: Set<string>): string {
  let out = text.replace(ZIFFR_KEY, () => {
    removed.add(`A Feed Key or other Ziffr key in “${node}”`);
    return YOUR_KEY;
  });
  out = out.replace(OUR_API, () => {
    removed.add(`Your Ziffr address in “${node}”`);
    return ADDRESS;
  });
  if (where === "code" || !out || !refusedIn(out, "flow").length) return out;
  removed.add(`A private value in “${node}”, ${where}`);
  return YOUR_VALUE;
}

/** Something the author wrote into a flow, to be read before it is published. `id` names the place, for a replacement;
 * `node` is the step, empty for the flow itself; `fixed` is a name that can only be changed in n8n. */
export type OwnValue = { id: string; file: string; node: string; field: string; value: string; fixed?: boolean };

type Place = { node: string; path: (string | number)[]; field: string; at: Obj; key: string; fixed?: boolean };

// Settings that say how a step works, by their whole path in the parameters (list indices left out), so a column or
// field the author named "resource" or "type" is never taken for one. Left out only when it is one word as n8n writes them.
const CONDITIONS = String.raw`(?:conditions|rules\.(?:values|rules)\.conditions)`;
const SETTING = new RegExp(
  String.raw`^(?:method|httpMethod|operation|resource|mode|authentication|genericAuthType|nodeCredentialType|contentType|specifyBody|specifyHeaders|specifyQuery|responseMode|responseFormat|respondWith|language|options\.response\.response\.responseFormat|(?:columns|workflowInputs)\.mappingMode|${CONDITIONS}\.(?:combinator|options\.(?:typeValidation|version)|conditions\.operator\.(?:type|operation|name))|assignments\.assignments\.type)$`,
);
// Where n8n keeps a switch: a parameter of its own, an option, or a known setting of a condition or column mapper.
const SWITCH = new RegExp(
  String.raw`^(?:[^.]+|options\.[^.]+|options\.response\.response\.[^.]+|(?:columns|workflowInputs)\.(?:attemptToConvertTypes|convertFieldsToString)|${CONDITIONS}\.(?:options\.(?:caseSensitive|leftValue)|conditions\.operator\.singleValue))$`,
);
const ENTRY_ID = new RegExp(String.raw`^(?:${CONDITIONS}\.conditions|assignments\.assignments)\.id$`);
const WORD = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;
// The same for an Edit Fields node, by path.
const SET_SETTINGS = new Set(["duplicateItem", "duplicateCount", "includeOtherFields", "include", "keepOnlySet", "options.dotNotation", "options.ignoreConversionErrors", "options.includeBinary", "options.stripBinary"]);

// Every literal the author could have typed: the flow's name, each step's name and note, and everything in every step's
// parameters. Only what is known to be a setting is left out, so a shape this code does not know is listed.
function places(flow: unknown): Place[] {
  const out: Place[] = [];
  if (!isObj(flow)) return out;
  if (typeof flow.name === "string") out.push({ node: "", path: ["name"], field: "name of the workflow", at: flow, key: "name" });
  for (const [n, node] of (Array.isArray(flow.nodes) ? flow.nodes : []).entries()) {
    if (!isObj(node)) continue;
    const name = typeof node.name === "string" ? node.name : "";
    const set = node.type === "n8n-nodes-base.set";
    if (name) out.push({ node: name, path: ["nodes", n, "name"], field: "name of the step", at: node, key: "name", fixed: true });
    if (typeof node.notes === "string") out.push({ node: name, path: ["nodes", n, "notes"], field: "note", at: node, key: "notes" });
    const visit = (holder: Obj, key: string, path: (string | number)[]) => {
      const v = holder[key];
      const inside = path.slice(3);
      if (v === null || v === undefined || (set && SET_SETTINGS.has(inside.join(".")))) return;
      const words = inside.filter((k) => !/^\d+$/.test(String(k))).map(String);
      const at = words.join(".");
      const pair = typeof holder.name === "string" ? holder.name : typeof holder.key === "string" ? holder.key : "";
      const field = (key === "value" || key === "stringValue") && pair ? pair : words.slice(-2).join(" › ");
      if (typeof v !== "object") {
        // Something picked from a list: how it was picked.
        if (holder.__rl === true && words.length === 2 && (key === "__rl" || (key === "mode" && WORD.test(String(v))))) return;
        if (typeof v === "boolean" && SWITCH.test(at)) return;
        if (SETTING.test(at) && (typeof v === "number" || WORD.test(String(v)))) return;
        // n8n's own ids of the entries of a list, and the names of harmless headers.
        if (ENTRY_ID.test(at) && /^[\w-]{1,40}$/.test(String(v))) return;
        if (/^(?:headerParameters|queryParameters)\.parameters\.name$/.test(at) && HARMLESS.test(String(v))) return;
        out.push({ node: name, path, field, at: holder, key });
        return;
      }
      // Deeper than any real node: listed whole.
      if (path.length > 24) {
        out.push({ node: name, path, field, at: holder, key, fixed: true });
        return;
      }
      for (const k of Object.keys(v)) {
        // The column names of a column mapper are keys, and the author's own.
        if (key === "value" && typeof holder.mappingMode === "string") out.push({ node: name, path: [...path, k, "#"], field: "column name", at: { "#": k }, key: "#", fixed: true });
        visit(v as Obj, k, [...path, k]);
      }
    };
    visit(node, "parameters", ["nodes", n, "parameters"]);
  }
  return out;
}

const idOf = (file: string, path: Place["path"]) => `${file}#${JSON.stringify(path)}`;

// Nothing to confirm: a blank, or references by plain names only. A quoted name, as in $json["Jane Smith"], is the
// author's own words.
const nothingOwn = (v: unknown) => typeof v === "string" && BLANK.test(v) && !/['"]/.test(v);

/** What the author wrote into these flows: not expressions that only refer to something by a plain name, not blanks to fill in. */
export function ownValues(flows: { file: string; text: string }[]): OwnValue[] {
  return flows.flatMap(({ file, text }) => places(JSON.parse(text))
    .filter(({ at, key }) => at[key] !== null && !nothingOwn(at[key]))
    .map(({ node, path, field, at, key, fixed }) => ({ id: idOf(file, path), file, node, field, value: typeof at[key] === "string" ? (at[key] as string) : JSON.stringify(at[key]), ...(fixed ? { fixed } : {}) })));
}

/** The flow with the named values replaced or emptied; names that are `fixed` stay. A number or a switch stays one when the new text is one. */
export function withValues(file: string, text: string, replace: ReadonlyMap<string, string>): string {
  const flow: unknown = JSON.parse(text);
  for (const { path, at, key, fixed } of places(flow)) {
    const next = replace.get(idOf(file, path));
    if (next === undefined || fixed) continue;
    at[key] = typeof at[key] === "number" && next.trim() && Number.isFinite(Number(next)) ? Number(next)
      : typeof at[key] === "boolean" && (next === "true" || next === "false") ? next === "true"
      : next;
  }
  return JSON.stringify(flow);
}
