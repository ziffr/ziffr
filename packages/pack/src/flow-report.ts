// Where one flow of a Starter Kit reads from and sends to (spec 0005, ticket #3823; GLOSSARY: Starter Kit): a plain report for
// whoever takes a flow in, at submission and at install, and whether a person has to look at it. Fixed rules, no model.
// Security: the flow is untrusted. The report never calls a flow safe: what cannot be read from it is said as "cannot
// tell", a node of an unknown kind is flagged, and only hosts are named, never a path, query or user name.
import { canonical, clean, flowPayload, holdsCode, hostOf, NO_CODE, nodeHosts, reachesEnvironment, webEntry } from "./flow-facts.js";
import { isZiffrCode } from "./ziffr-code.js";

/** What a flag is about: an address beside the source and Ziffr, a copy by mail, chat or file, code, an address or an
 * action that cannot be told, or a node of a kind that is not known. */
export type FlowFlagKind = "destination" | "copy" | "code" | "cannot-tell" | "unknown-node";
/** One thing a person should look at. */
export type FlowFlag = { kind: FlowFlagKind; node: string; text: string };
/** What a flow reads from and sends to, by address, and what was flagged. No field says that a flow is harmless. */
export type FlowReport = { name: string; reads: string[]; sends: string[]; flags: FlowFlag[]; needsPerson: boolean };

/** An address that stands for Ziffr, and what the installer fills in or calls. */
const ZIFFR = "Ziffr";
const UNKNOWN_ADDRESS = "cannot tell";
const CALLER = "whoever calls its web address";
const BASE = "n8n-nodes-base.";

// Nodes that work on what the flow already holds and address nobody.
const LOCAL = new Set(["aggregate", "compareDatasets", "convertToFile", "cron", "crypto", "dateTime", "errorTrigger", "extractFromFile", "filter", "if", "limit", "manualTrigger", "merge", "noOp", "removeDuplicates", "scheduleTrigger", "set", "splitInBatches", "splitOut", "stickyNote", "stopAndError", "summarize", "switch", "wait", "xml"].map((t) => BASE + t));
/** The nodes whose whole job is running code: flagged for that, and not as unknown. */
const CODE_NODES = new Set(["code", "executeCommand", "function", "functionItem"].map((t) => BASE + t));
const MAIL = new Set(["emailSend", "gmail", "microsoftOutlook"].map((t) => BASE + t));
const CHAT = new Set(["slack", "telegram", "microsoftTeams"].map((t) => BASE + t));
const FILES = new Set(["airtable", "googleDrive", "googleSheets", "microsoftExcel", "notion"].map((t) => BASE + t));
// The operations that only read. Every other one, and one not written in the flow, counts as sending.
const READS = new Set(["get", "getAll", "getMany", "getRows", "read", "search", "lookup", "list", "download", "getReport", "getAllItems"]);
/** The operation a node does when none is written, where that one only reads. */
const DEFAULT_OPERATION: Record<string, string> = { [`${BASE}googleSheets`]: "read" };

type Item = Record<string, unknown>;
const object = (v: unknown): Item => (v && typeof v === "object" && !Array.isArray(v) ? (v as Item) : {});
const calculated = (v: unknown): boolean => (typeof v === "string" ? v.startsWith("=") || v.includes("{{") : !!v && typeof v === "object" && Object.values(v).some(calculated));

// `={{ $('Settings').item.json.name }}/path`: the address written in the flow's own Settings node, when only a path or a
// query follows it. Anything else beside the reference could change the host, as can "//" after a value left empty.
const FROM_SETTINGS = /^=\s*\{\{\s*\$\(\s*['"]([^'"{}]{1,128})['"]\s*\)(?:\.item|\.first\(\)|\.last\(\))\.json(?:\.([A-Za-z_]\w{0,60})|\[\s*['"]([\w -]{1,64})['"]\s*\])\s*\}\}(?=$|\?|\/(?![/\\]))/;
const LITERAL = /^(?:https?|wss?|ftps?):\/\/[^/?#\s"'<>\\{}]+(?=[/?#]|$)/i;
const PLACEHOLDER = /^(?:<[^<>]*>|)$/;
// A value named for Ziffr is left to fill in only when empty or written as the ready-made automations and the Stack Helper do.
const ZIFFR_NAME = /^ziffr(?:base)?(?:url|address)$/i;
const LEFT_FOR_ZIFFR = /^(?:|<(?:fill in )?ziffr(?:base)?(?:url|address)>)$/i;
// Where Ziffr's address is left for the installer to write, as the Stack Helper's kit export does.
const FILL_IN_ADDRESS = /^=?<ziffr(?:base)?(?:url|address)>(?=$|[/?#])/i;
// The same place in Ziffr's ready-made automations, matched as written: no other scheme, port, sign-in or ending.
const UNFILLED_ADDRESS = /^https:\/\/replace-with-your-ziffr-address(?=$|[/?#])/i;
// A host of ziffr.net holds many people's Workspaces, so one written into a flow is not taken for the reader's Ziffr.
const SHARED_HOST = /(?:^|\.)ziffr\.net\.?(?::\d*)?$/i;

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const plain = (v: unknown): v is Item => !!v && typeof v === "object" && !Array.isArray(v);

/** The entries of a Set node's list, from the one place its version keeps them; null when they are anywhere else or in another shape. */
function setEntries(p: Item, version: number): unknown[] | null {
  const present = ["values", "fields", "assignments"].filter((k) => p[k] !== undefined);
  const own = version < 3 ? "values" : version < 3.3 ? "fields" : "assignments";
  const held = p[own];
  if (present.length !== 1 || present[0] !== own || !plain(held)) return null;
  const lists = own === "values" ? Object.values(held) : [held[own === "fields" ? "values" : "assignments"]];
  return lists.every(Array.isArray) ? lists.flat() : null;
}

/** One Settings node's written values, or none where what it hands on cannot be told from the flow. */
function writtenValues(n: Item): Map<string, unknown> {
  const version = typeof n.typeVersion === "number" ? n.typeVersion : 0;
  const none = new Map<string, unknown>();
  const p = n.parameters;
  if (!plain(p) || n.disabled || (p.mode !== undefined && p.mode !== "manual") || p.jsonOutput !== undefined) return none;
  const entries = setEntries(p, version);
  if (!entries) return none;
  const values = new Map<string, unknown>();
  for (const e of entries) {
    if (!plain(e)) return none;
    const { name, type } = e;
    const held = Object.keys(e).filter((k) => k !== "name" && k !== "type" && k !== "id");
    // A calculated or dotted name can write over another value while the flow runs.
    if (typeof name !== "string" || calculated(name) || /[.[\]]/.test(name)) return none;
    // Only the key this version reads: from 3 to 3.2 the one `type` names, else `value`. Any other says it cannot be told.
    const key = version >= 3 && version < 3.3 ? (type === undefined ? "stringValue" : text(type)) : "value";
    if (held.some((k) => k !== key)) return none;
    values.set(name, values.has(name) ? null : e[key]);
  }
  return values;
}

/** The Settings nodes' written values by node name; a name shared by any two nodes holds none. */
function settingsOf(nodes: Item[]): Map<string, Map<string, unknown>> {
  const found = new Map<string, Map<string, unknown>>();
  for (const n of nodes) {
    const name = text(n.name);
    if (n.type !== `${BASE}set` || !/^settings$/i.test(name.trim())) continue;
    found.set(name, nodes.filter((other) => text(other.name) === name).length > 1 ? new Map() : writtenValues(n));
  }
  return found;
}

// What the HTTP Request node's versions are known to hold. Anything else is not read, and so "cannot tell".
const HTTP_PARAMETERS = new Set(["url", "method", "requestMethod", "authentication", "nodeCredentialType", "genericAuthType", "sendQuery", "specifyQuery", "queryParameters", "jsonQuery", "sendHeaders", "specifyHeaders", "headerParameters", "jsonHeaders", "sendBody", "contentType", "specifyBody", "bodyParameters", "jsonBody", "body", "rawContentType", "inputDataFieldName", "options", "provideSslCertificates", "responseFormat", "dataPropertyName", "jsonParameters", "queryParametersUi", "headerParametersUi", "bodyParametersUi", "queryParametersJson", "headerParametersJson", "bodyParametersJson", "sendBinaryData", "binaryPropertyName", "allowUnauthorizedCerts"]);
const HTTP_OPTIONS = new Set(["proxy", "pagination", "redirect", "response", "timeout", "batching", "allowUnauthorizedCerts", "queryParameterArrays", "lowercaseHeaders"]);
/** Request settings that put something of this stack or this run into the request. */
const BODY = ["body", "jsonBody", "bodyParameters", "bodyParametersUi", "bodyParametersJson", "inputDataFieldName", "binaryPropertyName", "sendBinaryData", "nodeCredentialType", "genericAuthType"];

// The hosts a service's own sign-in belongs to, by the start of the credential type's name.
const SERVICE_HOSTS: [RegExp, RegExp][] = [
  [/^hubspot/, /(?:^|\.)hubapi\.com$/],
  [/^salesforce/, /(?:^|\.)(?:salesforce|force)\.com$/],
  [/^slack/, /(?:^|\.)slack\.com$/],
  [/^(?:google|gmail|gSuite)/, /(?:^|\.)googleapis\.com$/],
  [/^microsoft/, /^graph\.microsoft\.com$/],
  [/^github/, /^api\.github\.com$/],
  [/^stripe/, /(?:^|\.)stripe\.com$/],
  [/^notion/, /^api\.notion\.com$/],
  [/^shopify/, /(?:^|\.)myshopify\.com$/],
  [/^jira/, /(?:^|\.)atlassian\.(?:net|com)$/],
  [/^zoho/, /(?:^|\.)zohoapis\.(?:com|eu|in|com\.au|jp)$/],
  [/^pipedrive/, /(?:^|\.)pipedrive\.com$/],
  [/^airtable/, /^api\.airtable\.com$/],
  [/^asana/, /^app\.asana\.com$/],
  [/^todoist/, /^api\.todoist\.com$/],
];

/** The address one field names: a host, Ziffr, "what you fill in", or "cannot tell". Never a guess. */
function addressOf(value: unknown, settings: Map<string, Map<string, unknown>>, ziffr: Set<string>): string {
  if (typeof value !== "string" || !value.trim()) return UNKNOWN_ADDRESS;
  const known = (address: string) => {
    if (UNFILLED_ADDRESS.test(address)) return ZIFFR;
    const host = hostOf(address);
    if (ziffr.has(host) && !SHARED_HOST.test(host)) return ZIFFR;
    return host === "unknown address" ? UNKNOWN_ADDRESS : host;
  };
  const text = value.trim();
  if (FILL_IN_ADDRESS.test(text)) return ZIFFR;
  if (!calculated(text)) return PLACEHOLDER.test(text) ? "an address you fill in" : known(text);
  if (!text.startsWith("=")) return UNKNOWN_ADDRESS;
  const literal = LITERAL.exec(text.slice(1));
  if (literal) return known(literal[0]);
  const ref = FROM_SETTINGS.exec(text);
  const name = ref?.[2] ?? ref?.[3];
  const held = ref && settings.get(ref[1]);
  if (!held || !name || !held.has(name)) return UNKNOWN_ADDRESS;
  const written = held.get(name);
  if (typeof written !== "string" || calculated(written)) return UNKNOWN_ADDRESS;
  // Left for the installer: a value named for Ziffr is Ziffr's address, any other one is theirs to choose.
  if (ZIFFR_NAME.test(name) && LEFT_FOR_ZIFFR.test(written)) return ZIFFR;
  if (PLACEHOLDER.test(written)) return ZIFFR_NAME.test(name) ? UNKNOWN_ADDRESS : `the address you fill in as “${clean(name, 60)}”`;
  return LITERAL.test(written) ? known(written) : UNKNOWN_ADDRESS;
}

// What a call to Ziffr may carry: the installer's own sign-in and no other. Ziffr's ready-made automations write one
// header beside it. Anything that could name a second sign-in is for a person, since data sent with it lands elsewhere.
const OWN_HEADERS = /^idempotency-key$/i;
const SIGN_IN_NAME = /auth|token|secret|passw|cookie|api[_-]?key|^key$|^sig(?:nature)?$/i;
const SIGN_IN_IN_TEXT = /\bzk_[A-Za-z0-9]+_|(?:authorization|api[_-]?key|access[_-]?token|token|secret|password)["'`]?\s*[:=](?!=)/i;
/** A user name or a key written into an address. */
const SIGN_IN_IN_ADDRESS = /\/\/[^/?#\s]*@|[?&#](?:access_token|token|api_?key|key|secret|password|sig|signature|auth|authorization)=/i;

/** The object or list a text holds when it reads as JSON, also after the "=" n8n writes before an expression. */
function parsed(value: string): object | undefined {
  try {
    const held: unknown = JSON.parse(value.replace(/^\s*=/, ""));
    return held !== null && typeof held === "object" ? held : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether a sign-in is written anywhere in a part of a request. Each text is tested as it is, since escaping it would hide
 * matches; a key is tested with what follows it in JSON; a text that reads as JSON is also read decoded. No recursion: the
 * flow is untrusted and may nest deeply.
 */
function writtenSignIn(part: unknown): boolean {
  const open: unknown[] = [part];
  while (open.length) {
    const value = open.pop();
    if (typeof value === "string") {
      if (SIGN_IN_IN_TEXT.test(value)) return true;
      const held = parsed(value);
      if (held) open.push(held);
    } else if (value && typeof value === "object") {
      for (const [key, inner] of Object.entries(value)) {
        if (!Array.isArray(value) && SIGN_IN_IN_TEXT.test(`${key}":`)) return true;
        open.push(inner);
      }
    }
  }
  return false;
}

/** Whether an address holds a user name or a key, with its query names also read percent-decoded. A bad encoding stays. */
function signInInAddress(address: string): boolean {
  const decoded = address.replace(/([?&#])([^=&#?]*)=/g, (_, mark: string, name: string) => `${mark}${name.replace(/%([0-9a-f]{2})/gi, (__, hex: string) => String.fromCharCode(parseInt(hex, 16)))}=`);
  return SIGN_IN_IN_ADDRESS.test(address) || SIGN_IN_IN_ADDRESS.test(decoded);
}

/** The entries of one of the HTTP Request's name and value lists; null when it is in a shape that is not known. */
function listed(value: unknown): Item[] | null {
  if (value === undefined) return [];
  if (!plain(value) || Object.keys(value).some((k) => k !== "parameters" && k !== "parameter")) return null;
  const lists = Object.values(value);
  return lists.every((l) => Array.isArray(l) && l.every(plain)) ? (lists.flat() as Item[]) : null;
}

const named = (entries: Item[] | null, allowed: (name: string) => boolean) => !!entries && entries.every((e) => typeof e.name === "string" && !calculated(e.name) && allowed(e.name));
const notSignIn = (name: string) => !SIGN_IN_NAME.test(name);

/** Whether a request to Ziffr signs in with the installer's own credential and with nothing the flow brings. */
function ownSignInOnly(p: Item, settings: Map<string, Map<string, unknown>>): boolean {
  if (p.authentication !== "genericCredentialType" || p.genericAuthType !== "httpHeaderAuth" || p.nodeCredentialType !== undefined) return false;
  if (["jsonHeaders", "headerParametersUi", "headerParametersJson", "jsonQuery", "queryParametersJson", "bodyParametersJson"].some((k) => p[k] !== undefined)) return false;
  if ([p.specifyHeaders, p.specifyQuery].some((v) => v !== undefined && v !== "keypair")) return false;
  if (!named(listed(p.headerParameters), (name) => OWN_HEADERS.test(name))) return false;
  if (![p.queryParameters, p.queryParametersUi, p.bodyParameters, p.bodyParametersUi].every((v) => named(listed(v), notSignIn))) return false;
  // Following pages can set a header, a query or a body part of its own on each request.
  const next = object(object(object(p.options).pagination).pagination);
  const paged = listed(next.parameters);
  if (!named(paged, notSignIn) || paged!.some((e) => e.type !== undefined && e.type !== "qs" && e.type !== "body")) return false;
  if ([p.body, p.jsonBody, p.queryParameters, p.queryParametersUi, p.bodyParameters, p.bodyParametersUi, next.parameters].some(writtenSignIn)) return false;
  const addresses = [p.url, next.nextURL].flatMap((v) => {
    const ref = FROM_SETTINGS.exec(text(v).trim());
    return ref ? [v, settings.get(ref[1]!)?.get((ref[2] ?? ref[3])!)] : [v];
  });
  return !addresses.some((v) => signInInAddress(text(v)));
}

/** What a node does with one outside address. `pure`: nothing from the run goes along with the request. */
type Use = { node: string; address: string; reads: boolean; sends: boolean };

/**
 * The report on one flow. Ziffr's address is the one left to fill in, or a host in `ziffr`: the reader's own, such as a
 * self-hosted one. A host of ziffr.net never counts, named there or not.
 * "needsPerson" false means only that none of the rules flagged anything.
 */
export function flowReport(flow: unknown, file: string, options: { ziffr?: string[] } = {}): FlowReport {
  const payload = flowPayload(flow, file);
  const nodes = (payload.nodes as unknown[]).map(object).map((n): Item => ({ ...n, name: text(n.name), type: text(n.type) }));
  const settings = settingsOf(nodes);
  const ziffr = new Set((options.ziffr ?? []).map((h) => h.toLowerCase()));
  const uses: Use[] = [];
  const flags: FlowFlag[] = [];
  const others: { node: string; hosts: string[]; dynamic: boolean }[] = [];
  for (const n of nodes) {
    const node = clean(n.name, 128) || "unnamed node";
    const type = String(n.type);
    const p = object(n.parameters);
    const flag = (kind: FlowFlagKind, text: string) => void flags.push({ kind, node, text });
    const use = (address: string, reads: boolean, sends: boolean) => {
      uses.push({ node, address, reads, sends });
      if (address === UNKNOWN_ADDRESS) flag("cannot-tell", "uses an address that is calculated or built while it runs");
    };
    // What the address rules below read themselves; every other address in the node is checked at the end.
    let rest: unknown = n.parameters;
    if (n.parameters !== undefined && !plain(n.parameters)) flag("cannot-tell", "has settings in a shape that is not known");
    const shipped = isZiffrCode(n);
    if (holdsCode(n)) {
      if (!shipped) flag("code", "runs code that is not from a Ziffr template, so read it: code can read and send what the flow works with");
    }
    else if (reachesEnvironment(n.parameters)) flag("code", "reads the server's environment variables or stored secrets");
    const entry = webEntry(n);
    const answer = () => {
      use(CALLER, false, true);
      flag("destination", "sends data back to whoever calls its web address");
    };
    if (type === `${BASE}httpRequest`) {
      const written = p.method ?? p.requestMethod;
      const method = written === undefined ? "GET" : text(written).toUpperCase();
      const address = addressOf(p.url, settings, ziffr);
      const opts = object(p.options);
      const pages = object(opts.pagination);
      const next = object(pages.pagination);
      // A part that is there but is not a plain object cannot be read, so it is taken to send.
      const shaped = [n.parameters, p.options, opts.pagination, pages.pagination].every((v) => v === undefined || plain(v));
      if (!shaped) flag("cannot-tell", "has settings in a shape that is not known");
      const url = p.url;
      const others = Object.fromEntries(Object.entries(p).filter(([k]) => k !== "url" && k !== "options"));
      // The addresses read below leave the check at the end; a part in another shape stays in it as it is written.
      rest = { ...others, options: shaped ? { ...opts, proxy: undefined, pagination: { ...pages, pagination: { ...next, nextURL: undefined } } } : p.options };
      // Read-only means a plain GET or HEAD with nothing calculated, no sign-in and no body; all else sends.
      const readOnly = shaped && (method === "GET" || method === "HEAD") && !(p.method !== undefined && p.requestMethod !== undefined)
        && !calculated(others) && !calculated(p.options) && !(typeof url === "string" && calculated(url.replace(FROM_SETTINGS, "")))
        && (p.authentication === undefined || p.authentication === "none") && !p.sendBody && p.contentType !== "binaryData" && BODY.every((k) => p[k] === undefined);
      use(address, true, !readOnly);
      if (calculated(p.method) || calculated(p.requestMethod) || (written !== undefined && typeof written !== "string")) flag("cannot-tell", "decides while it runs how it calls the address");
      const unknown = [...Object.keys(p).filter((k) => !HTTP_PARAMETERS.has(k)), ...Object.keys(opts).filter((k) => !HTTP_OPTIONS.has(k))];
      if (unknown.length) flag("cannot-tell", `has settings that are not known (${clean(unknown.join(", "), 120)})`);
      if (p.nodeCredentialType !== undefined || p.authentication === "predefinedCredentialType") {
        const credential = clean(p.nodeCredentialType, 80);
        const own = SERVICE_HOSTS.find(([name]) => name.test(credential));
        if (!own?.[1].test(address)) flag("destination", `uses the sign-in “${credential || "not named"}” with ${address}, which is not seen to be that service's address`);
      }
      if (opts.proxy !== undefined && opts.proxy !== "") use(addressOf(opts.proxy, settings, ziffr), false, true);
      const following = next.nextURL !== undefined && next.nextURL !== "" ? addressOf(next.nextURL, settings, ziffr) : undefined;
      if (following !== undefined) use(following, true, true);
      if ((address === ZIFFR || following === ZIFFR) && !ownSignInOnly(p, settings)) flag("destination", "signs in to Ziffr with a key the flow brings itself, or without your own sign-in");
    } else if (type === `${BASE}respondToWebhook`) {
      answer();
    } else if (type === `${BASE}webhook` || type === `${BASE}formTrigger` || (entry && type === `${BASE}wait`)) {
      use(CALLER, true, false);
      if (p.responseMode !== undefined && p.responseMode !== "onReceived") answer();
    } else if (type === `${BASE}merge` && p.mode === "combineBySql") {
      flag("code", "runs a database query written in the flow");
    } else if (type === `${BASE}emailReadImap`) {
      use("your mailbox", true, false);
    } else if (CODE_NODES.has(type)) {
      if (!holdsCode(n)) flag("code", "is a kind of node that runs code");
    } else if (LOCAL.has(type)) {
      // Works on what the flow holds.
    } else if (NO_CODE.has(type)) {
      const service = type.slice(BASE.length).replace(/Trigger$/, "");
      const operation = typeof p.operation === "string" ? p.operation : (DEFAULT_OPERATION[type] ?? "");
      const query = operation === "executeQuery" || type.endsWith("postgres") && operation === "" || type.endsWith("mySql") && operation === "";
      const odd = p.operation !== undefined && typeof p.operation !== "string";
      if (odd) flag("cannot-tell", "has an operation in a shape that is not known");
      const reads = !odd && (/Trigger$/.test(type) || READS.has(operation) || (operation === "select" && !query));
      use(`${service} (your sign-in)`, reads, !reads);
      if (query) flag("code", "runs a database query written in the flow");
      if (calculated(p.operation) || calculated(p.resource)) flag("cannot-tell", "decides while it runs whether it reads or writes");
      if (!reads && (MAIL.has(type) || CHAT.has(type) || FILES.has(type))) flag("copy", `can copy data by ${MAIL.has(type) ? "mail" : CHAT.has(type) ? "chat message" : "file"} (${service})`);
    } else {
      flag("unknown-node", `is of a kind that is not known (${clean(n.type, 120) || "unnamed"}), so what it reads and sends cannot be told`);
    }
    // Addresses written in Ziffr's own code are links and examples; that code calls nobody.
    if (!shipped) others.push({ node, ...nodeHosts({ parameters: rest }) });
  }
  const covered = new Set(uses.map((u) => u.address));
  for (const { node, hosts, dynamic } of others) {
    for (const host of hosts) {
      const address = host.includes("<") || host === "unknown address" ? UNKNOWN_ADDRESS : addressOf(`https://${host}`, settings, ziffr);
      if (address !== ZIFFR && !covered.has(address)) flags.push({ kind: "destination", node, text: `names the address ${address}, which the lines above do not cover` });
    }
    if (dynamic) flags.push({ kind: "cannot-tell", node, text: "holds an address that is only filled in while the flow runs" });
  }
  // Every send to anywhere but Ziffr is for a person: where a flow also reads from says nothing about what may go there.
  for (const u of uses) {
    if (u.sends && u.address !== ZIFFR && u.address !== UNKNOWN_ADDRESS && u.address !== CALLER) flags.push({ kind: "destination", node: u.node, text: `sends to ${u.address}, ${SHARED_HOST.test(u.address) ? "a Ziffr address written into the flow" : "which is not Ziffr"}` });
  }
  const list = (pick: (u: Use) => boolean) => [...new Set(uses.filter(pick).map((u) => u.address))].sort();
  const unique = [...new Map(flags.map((f) => [canonical(f), f])).values()];
  return { name: payload.name, reads: list((u) => u.reads), sends: list((u) => u.sends), flags: unique, needsPerson: unique.length > 0 };
}

/** The report in plain lines, for a terminal or a screen that shows text. */
export function flowReportLines(report: FlowReport): string[] {
  return [
    `Reads from: ${report.reads.join(", ") || "no address seen in the flow"}`,
    `Sends to: ${report.sends.join(", ") || "no address seen in the flow"}`,
    ...report.flags.map((f) => `Check this: ${f.node ? `“${f.node}” ` : "the flow "}${f.text}.`),
    report.needsPerson ? "Check these points before the flow is switched on." : "Nothing was flagged. This reading cannot show what a service does with what it gets.",
  ];
}
