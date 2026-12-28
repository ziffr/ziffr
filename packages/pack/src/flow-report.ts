// Where one flow of a Starter Kit reads from and sends to (spec 0005, ticket #3823; GLOSSARY: Starter Kit): a plain report for
// whoever takes a flow in, at submission and at install, and whether a person has to look at it. Fixed rules, no model.
// Security: the flow is untrusted. The report never calls a flow safe: what cannot be read from it is said as "cannot
// tell", a node of an unknown kind is flagged, and only hosts are named, never a path, query or user name.
import { canonical, clean, flowPayload, holdsCode, hostOf, NO_CODE, reachesEnvironment, webEntry } from "./flow-facts.js";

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
// query follows it. Anything else beside the reference could change the host.
const FROM_SETTINGS = /^=\s*\{\{\s*\$\(\s*['"]([^'"{}]{1,128})['"]\s*\)(?:\.item|\.first\(\)|\.last\(\))\.json(?:\.([A-Za-z_]\w{0,60})|\[\s*['"]([\w -]{1,64})['"]\s*\])\s*\}\}(?=$|[/?])/;
const LITERAL = /^(?:https?|wss?|ftps?):\/\/[^/?#\s"'<>\\{}]+(?=[/?#]|$)/i;
const PLACEHOLDER = /^(?:<[^<>]*>|)$/;

/** The Settings nodes' written values by node name; a name two nodes share, or a calculated value, is left out. */
function settingsOf(nodes: Item[]): Map<string, Map<string, unknown>> {
  const found = new Map<string, Map<string, unknown>>();
  for (const n of nodes) {
    if (n.type !== `${BASE}set` || !/^settings$/i.test(String(n.name).trim())) continue;
    const p = object(n.parameters);
    const values = new Map<string, unknown>();
    if (p.mode !== "raw") {
      const lists = [object(p.assignments).assignments, object(p.fields).values, ...Object.values(object(p.values))];
      for (const list of lists) {
        for (const e of Array.isArray(list) ? list : []) {
          const { name, value, stringValue } = object(e);
          if (typeof name === "string") values.set(name, values.has(name) ? null : (value ?? stringValue));
        }
      }
    }
    found.set(String(n.name), found.has(String(n.name)) ? new Map() : values);
  }
  return found;
}

/** The address one field names: a host, Ziffr, "what you fill in", or "cannot tell". Never a guess. */
function addressOf(value: unknown, settings: Map<string, Map<string, unknown>>, ziffr: Set<string>): string {
  if (typeof value !== "string" || !value.trim()) return UNKNOWN_ADDRESS;
  const known = (host: string) => (host === "ziffr.net" || host.endsWith(".ziffr.net") || ziffr.has(host) ? ZIFFR : host === "unknown address" ? UNKNOWN_ADDRESS : host);
  const text = value.trim();
  if (!calculated(text)) return PLACEHOLDER.test(text) ? "an address you fill in" : known(hostOf(text));
  if (!text.startsWith("=")) return UNKNOWN_ADDRESS;
  const literal = LITERAL.exec(text.slice(1));
  if (literal) return known(hostOf(literal[0]));
  const ref = FROM_SETTINGS.exec(text);
  const name = ref?.[2] ?? ref?.[3];
  const held = ref && settings.get(ref[1]);
  if (!held || !name || !held.has(name)) return UNKNOWN_ADDRESS;
  const written = held.get(name);
  if (typeof written !== "string" || calculated(written)) return UNKNOWN_ADDRESS;
  // Left for the installer: a value named for Ziffr is Ziffr's address, any other one is theirs to choose.
  if (PLACEHOLDER.test(written)) return /^ziffr(?:base)?(?:url|address)$/i.test(name) ? ZIFFR : `the address you fill in as “${clean(name, 60)}”`;
  return LITERAL.test(written) ? known(hostOf(written)) : UNKNOWN_ADDRESS;
}

/** What a node does with one outside address. `pure`: nothing from the run goes along with the request. */
type Use = { node: string; address: string; reads: boolean; sends: boolean };

/**
 * The report on one flow. `ziffr` names hosts that are this Ziffr besides ziffr.net, such as a self-hosted one.
 * "needsPerson" false means only that none of the rules flagged anything.
 */
export function flowReport(flow: unknown, file: string, options: { ziffr?: string[] } = {}): FlowReport {
  const payload = flowPayload(flow, file);
  const nodes = payload.nodes as Item[];
  const settings = settingsOf(nodes);
  const ziffr = new Set((options.ziffr ?? []).map((h) => h.toLowerCase()));
  const uses: Use[] = [];
  const flags: FlowFlag[] = [];
  for (const n of nodes) {
    const node = clean(n.name, 128) || "unnamed node";
    const type = String(n.type);
    const p = object(n.parameters);
    const flag = (kind: FlowFlagKind, text: string) => void flags.push({ kind, node, text });
    const use = (address: string, reads: boolean, sends: boolean) => void uses.push({ node, address, reads, sends });
    if (holdsCode(n)) flag("code", "runs code, which can read and send anything the flow can reach");
    else if (reachesEnvironment(n.parameters)) flag("code", "reads the server's environment variables or stored secrets");
    const entry = webEntry(n);
    const answer = () => {
      use(CALLER, false, true);
      flag("destination", "sends data back to whoever calls its web address");
    };
    if (type === `${BASE}httpRequest`) {
      const method = typeof p.method === "string" ? p.method.toUpperCase() : typeof p.requestMethod === "string" ? p.requestMethod.toUpperCase() : "GET";
      const address = addressOf(p.url, settings, ziffr);
      // Data of the run can leave in any part of a request, a read's query and headers too.
      const carries = calculated(Object.fromEntries(Object.entries(p).filter(([k]) => k !== "url"))) || (typeof p.url === "string" && calculated(p.url.replace(FROM_SETTINGS, "")));
      const reads = method === "GET" || method === "HEAD";
      use(address, true, !reads || carries);
      if (calculated(p.method)) flag("cannot-tell", "decides while it runs how it calls the address");
      if (address === UNKNOWN_ADDRESS) flag("cannot-tell", "calls an address that is calculated or built while it runs");
      const options = object(p.options);
      if (options.proxy !== undefined && options.proxy !== "") use(addressOf(options.proxy, settings, ziffr), false, true);
      const next = object(object(options.pagination).pagination);
      if (calculated(next.nextURL)) flag("cannot-tell", "takes the next page's address from an answer");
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
      if (!holdsCode(n)) flag("code", "is a node that runs code");
    } else if (LOCAL.has(type)) {
      // Works on what the flow holds.
    } else if (NO_CODE.has(type)) {
      const service = type.slice(BASE.length).replace(/Trigger$/, "");
      const operation = typeof p.operation === "string" ? p.operation : (DEFAULT_OPERATION[type] ?? "");
      const query = operation === "executeQuery" || type.endsWith("postgres") && operation === "" || type.endsWith("mySql") && operation === "";
      const reads = /Trigger$/.test(type) || READS.has(operation) || (operation === "select" && !query);
      use(`${service} (your sign-in)`, reads, !reads);
      if (query) flag("code", "runs a database query written in the flow");
      if (calculated(p.operation) || calculated(p.resource)) flag("cannot-tell", "decides while it runs whether it reads or writes");
      if (!reads && (MAIL.has(type) || CHAT.has(type) || FILES.has(type))) flag("copy", `can copy data by ${MAIL.has(type) ? "mail" : CHAT.has(type) ? "chat message" : "file"} (${service})`);
    } else {
      flag("unknown-node", `is of a kind that is not known (${clean(n.type, 120) || "unnamed"}), so what it reads and sends cannot be told`);
    }
  }
  // Ziffr is expected. One other place to read from is the flow's source; more than one, or a send to another, is not.
  const outside = uses.filter((u) => u.address !== ZIFFR && u.address !== UNKNOWN_ADDRESS && u.address !== CALLER);
  const sources = new Set(outside.filter((u) => u.reads).map((u) => u.address));
  const several = new Set(outside.map((u) => u.address)).size > 1;
  for (const u of outside) {
    if (u.sends && !sources.has(u.address)) flags.push({ kind: "destination", node: u.node, text: `sends to ${u.address}, which is neither the flow's source nor Ziffr` });
    else if (u.sends && several) flags.push({ kind: "destination", node: u.node, text: `sends to ${u.address}, and the flow uses more than one address beside Ziffr` });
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
    ...report.flags.map((f) => `Look at this: ${f.node ? `“${f.node}” ` : "the flow "}${f.text}.`),
    report.needsPerson ? "A person has to look at this flow." : "Nothing was flagged. This reading cannot show what a service does with what it gets.",
  ];
}
