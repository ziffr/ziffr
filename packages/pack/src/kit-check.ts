// The kit check (spec 0005; GLOSSARY: Starter Kit, Pack): what a Starter Kit's folder must pass before it is pushed to
// Ziffr: the Starter Kit's own checks, the demo file's schema, the shape of each n8n flow, and in every file no secret,
// no person's own data and no real address. Pure: it is given the files' texts, so a program can run it anywhere.
// Security: every file is untrusted. Size, depth and counts are limited before anything is walked, nothing is run, and
// no message repeats what was found.
import { checkDemoFile, DEMO_FILE_LIMITS, type DemoFile } from "./demo-file.js";
import { withoutFlowSuffix } from "./flow-name.js";
import { key, parseJson, type Problem } from "./json-check.js";
import { printedFile, printedMessage, printedPath, refusedIn, type TextPlace } from "./kit-secrets.js";
import { checkPack, PACK_LIMITS, type Pack } from "./pack.js";

/** The limits a kit folder is held to. */
export const KIT_LIMITS = { files: 40, flows: 30, flowBytes: 524_288, flowDepth: 40, nodes: 200, textBytes: 131_072, problems: 100 } as const;

/** A problem of one file of the kit. */
export type KitProblem = Problem & { file: string };
/** What checking a kit gives. */
export type KitCheck = { ok: true; pack: Pack; demo: DemoFile | null; flows: string[]; warnings?: KitProblem[] } | { ok: false; problems: KitProblem[] };

const FLOW = /^flows\/[A-Za-z0-9][A-Za-z0-9._ -]{0,79}\.json$/;
const TEXTS = ["guide.md", "README.md"];

/** The most bytes a file of a kit may have, or null when the kit holds no file of that name. */
export function kitFileLimit(name: string): number | null {
  if (name === "pack.json") return PACK_LIMITS.bytes;
  if (name === "demo.json") return DEMO_FILE_LIMITS.bytes;
  if (TEXTS.includes(name)) return KIT_LIMITS.textBytes;
  return FLOW.test(name) ? KIT_LIMITS.flowBytes : null;
}

// The fields of a Starter Kit that are a web address by their nature, held to their own rules by the Pack check.
const ADDRESS_FIELD = /^(?:listing\.|(?:workspaces\[\d+\]\.)?setUp\.next\[\d+\]\.link$|partner_links\[\d+\]\.url$)/;

type Add = (file: string, message: string, path?: string, line?: number | null) => void;

// Settings of a node whose value is a credential when written out: n8n keeps those in its own store, never in a flow.
const SECRET_FIELD = /(?:password|passwd|passphrase|secret|token|api[_-]?key|start[_-]?key|authorization|private[_-]?key|cookie)$/i;
// A reference to a value held elsewhere ($env.TOKEN, $('Sign in').item.json.token), with no literal of its own.
const REF = String.raw`\$(?:env|vars|secrets|json|binary|input|node|credentials|workflow|execution|\(\s*(?:'[^'{}]{1,80}'|"[^"{}]{1,80}")\s*\))(?:\.[A-Za-z_]\w{0,60}(?:\(\))?|\[\s*(?:\d{1,4}|'[\w -]{1,64}'|"[\w -]{1,64}")\s*\]){1,12}`;
// A value filled in when the flow runs, with nothing of its own written beside it, or an empty or plainly unfilled one
// ("Bearer zk_your_feed_key").
const FILLED_IN = new RegExp(
  String.raw`^(?:=?\s*(?:(?:Bearer|Basic|Token)\s+)?\{\{\s*${REF}\s*\}\}|<[A-Za-z _-]{0,60}>|\$\{[A-Za-z_][\w.]{0,60}\}|(?:(?:Bearer|Basic|Token)\s+)?(?:[a-z]{1,6}_)?(?:your[_-][a-z_-]+|x{3,}|\.{3})|)$`,
  "i",
);

// The keys that hold the value of a pair with a `name`, a Set node's in every version.
const PAIR_VALUE = /^(?:value|stringValue|numberValue|booleanValue|arrayValue|objectValue)$/;
// The nodes with a web address of their own; an id in that address is one stack's, and calling it starts the flow.
const WEB_NODE = /(?:^|\.)(?:webhook|wait|form|formTrigger|chatTrigger|mcpTrigger)$/;
// Or a run of 32 hex digits, as in the address a download makes: a live one must not be published.
const HAS_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32}/i;

// A call of Ziffr's API on a written host: only ziffr.net may be written, any other Ziffr is the installer's to fill in.
const URL_RUN = /https?:[\\/]*[^\s"'`?#{}]*/gi;
// A host worked out as a whole: one expression that only reads a value held elsewhere, then at most a path.
const WORKED_OUT_HOST = new RegExp(String.raw`^(?:https?:[\\/]*)?\{\{\s*${REF}\s*\}\}(?:[\\/?#]|$)`, "i");
// The same settings in a JSON text too broken or too filled with expressions to parse: a quoted value, a pure
// expression, or neither.
const ADDRESS_IN_TEXT = new RegExp(String.raw`"ziffr(?:base)?(?:url|address)"\s*:\s*(?:"((?:[^"\\]|\\.){0,2000})"|(\{\{\s*${REF}\s*\}\}))?`, "gi");
// Longer than any real host: not worth parsing, and not Ziffr's.
const LONGEST_HOST = 300;
// A Settings value named for Ziffr's address.
const ADDRESS_NAME = /^ziffr(?:base)?(?:url|address)$/i;
// ziffr.net, or the unfilled placeholder of Ziffr's own automation templates, which names no one.
const isZiffrNet = (host: string) => /(?:^|\.)ziffr\.net$|^replace-with-your-ziffr-address$/i.test(host);
const OWN_ADDRESS = "calls a Ziffr address written into it: use the Settings value for the Ziffr address, which the installer fills in.";

// The first path part after /api/v1 that Ziffr's API has. Other services use /api/v1 too (Todoist's tasks).
const API_RESOURCES = new Set(("actions alerts analyses assistant away dashboards deck-mails decks exports feed feed-proposals feed-templates feeds find groups heads-ups hierarchies idempotency installation " +
  "invitations join-requests kit-offers metric-changes metric-matches metrics observations openapi.json people promotions schedule setups share-proposals shares snapshots tags templates themes totals usage values view-designs view-links workflow-templates workflows workspace workspaces").split(" "));

/** A written address read the way the call reads it (user@host, backslashes, encoded letters); null when it is none,
 * as with a place left to fill in. */
function parsed(address: string): URL | null {
  try {
    return new URL(address);
  } catch {
    return null;
  }
}

/** Whether a text calls Ziffr's API on a written host that is not ziffr.net. The text is untrusted: one pass cuts out
 * the addresses, and each is then parsed. A value that is one address also loses its tabs and line breaks, as the call does. */
function callsOwnZiffr(text: string): boolean {
  // Read as written, and without tabs and line breaks, which a call drops.
  const bare = text.replace(/[\t\r\n]/g, "");
  return (bare === text ? [text] : [text, bare]).some(callsOwnZiffrIn);
}

function callsOwnZiffrIn(read: string): boolean {
  return [...read.matchAll(URL_RUN)].some(([run]) => {
    const long = run.replace(/^https?:[\\/]*/i, "").split(/[\\/]/)[0]!.length > LONGEST_HOST;
    if (long) return true;
    const url = parsed(run);
    if (!url || isZiffrNet(url.hostname)) return false;
    const path = url.pathname.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))).toLowerCase().replace(/[\\/]+/g, "/");
    for (let at = path.indexOf("/api/v1"); at >= 0; at = path.indexOf("/api/v1", at + 1)) {
      const after = path.slice(at + "/api/v1".length, at + "/api/v1".length + 40);
      if (/[\w.-]/.test(after.charAt(0))) continue;
      const [, resource] = /^\/([a-z.-]*)/.exec(after) ?? [];
      if (!resource || API_RESOURCES.has(resource)) return true;
    }
    return false;
  });
}

/** Whether a Ziffr address setting names another host than ziffr.net. Empty, a place left to fill in and a value the
 * flow works out as a whole name none; a host an expression could add to is not taken for ziffr.net. */
function foreignAddress(value: string): boolean {
  const written = value.replace(/^=/, "").replace(/[\t\r\n]/g, "").trim();
  if (!written || /^(?:https?:\/\/)?<[^<>]*>(?:[/?#]|$)/i.test(written)) return false;
  const head = written.split("{{")[0]!;
  // An address quoted inside an expression is written just as much.
  if (head !== written && [...written.matchAll(URL_RUN)].some(([run]) => !isZiffrNet(parsed(run)?.hostname ?? "ziffr.net"))) return true;
  // The whole host worked out: only a value read from elsewhere, with nothing written into the expression.
  if (/^(?:https?:[\\/]*)?$/i.test(head)) return head !== written && !WORKED_OUT_HOST.test(written);
  if (head !== written && !/[\\/?#]/.test(head.replace(/^https?:[\\/]*/i, ""))) return true;
  if (head.length > LONGEST_HOST) return true;
  const url = parsed(/^https?:/i.test(head) ? head : `https://${head}`);
  return !url || !isZiffrNet(url.hostname);
}

/** Whether a node holds a Ziffr address setting with a host written into it, in whatever order its fields come, also
 * in a Set node's JSON text. Code that puts an address together is past what a check can read. */
function holdsOwnAddress(node: unknown): boolean {
  let found = false;
  JSON.stringify(node, (key, raw: unknown) => {
    let value = raw;
    if (key === "jsonOutput" && typeof value === "string") {
      const inner = parseJson(value.replace(/^=/, ""), { maxBytes: KIT_LIMITS.flowBytes, maxDepth: KIT_LIMITS.flowDepth });
      if (inner.ok) value = inner.value;
      else {
        const plainText = value.replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
        found ||= [...plainText.matchAll(ADDRESS_IN_TEXT)].some(([, quoted, ref]) => (quoted === undefined ? !ref : foreignAddress(quoted)));
      }
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const o = value as Record<string, unknown>;
      const pair = typeof o.name === "string" && ADDRESS_NAME.test(o.name);
      found ||= Object.entries(o).some(([k, v]) => ((pair && PAIR_VALUE.test(k)) || ADDRESS_NAME.test(k)) && typeof v === "string" && foreignAddress(v));
    }
    return value;
  });
  return found;
}

/** What Ziffr's own automation templates write in a field named like a secret, matched whole and never as a pattern:
 * the places to fill in, and the NetSuite header that hands on the token the flow has just asked for. */
const SHIPPED_TEXTS = new Set([
  "REPLACE-WITH-THE-SIGNING-SECRET",
  "REPLACE-WITH-A-LONG-RANDOM-START-KEY",
  "REPLACE-WITH-THE-WEBHOOK-MAC-SECRET",
  "REPLACE-WITH-THE-WEBHOOK-SECRET",
  "REPLACE-WITH-THE-ATTIO-WEBHOOK-SECRET-OR-LEAVE-TO-SKIP-NEAR-TIME-UPDATES",
  "={{ 'Bearer ' + $('Get access token').first().json.access_token }}",
]);

/** The wiring of the NetSuite template's node “Get access token”, whose name reads as a secret field: only what a wire
 * holds is taken, another node of this flow, its kind and its number. */
function shippedLink(path: string, value: string, names: unknown[]): boolean {
  const [, end] = /^connections\["Get access token"\]\.main\[\d{1,3}\]\[\d{1,3}\]\.(node|type|index)$/.exec(path) ?? [];
  return end === "node" ? names.includes(value) : end === "type" ? value === "main" : end === "index" && /^\d{1,3}$/.test(value);
}

type Visit = (path: string, text: string, secret: boolean, isNumber: boolean) => void;

/** Reads every text, number and field name of a JSON value, each with its path; `secret` holds for all below a
 * secret-named field. */
function walk(value: unknown, path: string, visit: Visit, field = "", secret = false) {
  const below = secret || SECRET_FIELD.test(field);
  if (typeof value === "string" || typeof value === "number") visit(path, String(value), below, typeof value === "number");
  else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`, visit, field, below));
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const [k, v] of Object.entries(o)) {
      const p = key(path, k);
      visit(p, k, false, false);
      // n8n writes headers and parameters as pairs: { name: "Authorization", value: "…" }.
      // Only the tail: the pattern is end-anchored, and a huge name over many values would stall the check.
      walk(v, p, visit, (typeof o.name === "string" && PAIR_VALUE.test(k) ? o.name : k).slice(-64), below);
    }
  }
}

/** Scans the texts of a JSON file; `place` says what each path may hold. */
function scan(file: string, value: unknown, lines: Map<string, number>, place: (path: string) => TextPlace, add: Add) {
  walk(value, "", (path, text, _secret, isNumber) => {
    if (!isNumber) for (const why of refusedIn(text, place(path))) add(file, `${why}.`, path, lines.get(path) ?? null);
  });
}

/** An n8n flow: the shape of an export, bounded, with no credential, pinned data or remembered state in it. */
function checkFlow(file: string, text: string, add: Add) {
  const parsed = parseJson(text, { maxBytes: KIT_LIMITS.flowBytes, maxDepth: KIT_LIMITS.flowDepth });
  if (!parsed.ok) return parsed.problems.forEach((p) => add(file, p.message, p.path, p.line));
  const line = (path: string) => parsed.lines.get(path) ?? null;
  const flow = parsed.value as { name?: unknown; tags?: unknown; nodes?: unknown; connections?: unknown; pinData?: unknown; staticData?: unknown } | null;
  if (!flow || typeof flow !== "object" || !Array.isArray(flow.nodes) || !flow.connections || typeof flow.connections !== "object")
    return add(file, "is not an n8n workflow: it needs “nodes” and “connections”.");
  if (flow.nodes.length > KIT_LIMITS.nodes) return add(file, `has ${flow.nodes.length} nodes; at most ${KIT_LIMITS.nodes} are allowed.`, "nodes", line("nodes"));
  const names = flow.nodes.map((node) => (node as { name?: unknown } | null)?.name);
  const twice = names.findIndex((name, i) => names.indexOf(name) !== i);
  if (twice >= 0) add(file, "has two nodes with the same name.", `nodes[${twice}].name`, line(`nodes[${twice}].name`));
  flow.nodes.forEach((node, i) => {
    if (node && typeof node === "object" && "credentials" in node) add(file, "names a credential: remove “credentials”; logins go in on the customer's side.", `nodes[${i}].credentials`, line(`nodes[${i}].credentials`));
  });
  // Everything below, and every reader of an accepted flow, takes a node's name and type as text.
  const unnamed = flow.nodes.findIndex((node) => {
    const { name, type } = (node ?? {}) as { name?: unknown; type?: unknown };
    return typeof name !== "string" || typeof type !== "string";
  });
  if (unnamed >= 0) return add(file, "has a node without a written name and type.", `nodes[${unnamed}]`, line(`nodes[${unnamed}]`));
  flow.nodes.forEach((node, i) => {
    if (!node || typeof node !== "object") return;
    const n = node as { type?: unknown; webhookId?: unknown; parameters?: { path?: unknown; options?: { path?: unknown; webhookSuffix?: unknown }; webhookSuffix?: unknown } };
    const at = `nodes[${i}]`;
    if ("webhookId" in n) add(file, "holds the id of a web address of the stack it was built on: remove “webhookId”.", `${at}.webhookId`, line(`${at}.webhookId`));
    const paths = [n.parameters?.path, n.parameters?.options?.path, n.parameters?.webhookSuffix, n.parameters?.options?.webhookSuffix];
    if (WEB_NODE.test(String(n.type)) && paths.some((p) => typeof p === "string" && HAS_UUID.test(p))) add(file, "has a web address path with an id in it: use a plain name the installer chooses.", `${at}.parameters`, line(`${at}.parameters`));
  });
  if (flow.pinData && Object.keys(flow.pinData).length) add(file, "holds pinned data, which is data of a real run: remove it.", "pinData", line("pinData"));
  if (flow.staticData) add(file, "holds remembered state of a real run: remove it.", "staticData", line("staticData"));
  // What Ziffr puts on a download names a Metric and a Workspace, which a kit never publishes.
  if (flow.tags && !(Array.isArray(flow.tags) && !flow.tags.length)) add(file, "has tags, which can name a Workspace: remove “tags”.", "tags", line("tags"));
  if (typeof flow.name === "string" && withoutFlowSuffix(flow.name, { nodes: flow.nodes }) !== flow.name)
    add(file, "has a Metric or Workspace name in its name: remove the first “ · ” and everything after it from “name”.", "name", line("name"));
  walk(flow, "", (path, value, secret) => {
    if (secret && !FILLED_IN.test(value) && !SHIPPED_TEXTS.has(value) && !shippedLink(path, value, names)) add(file, "has a credential written into it.", path, line(path));
    if (callsOwnZiffr(value)) add(file, OWN_ADDRESS, path, line(path));
  });
  // The same address left in a Settings value, which a call then reads it from.
  if (flow.nodes.some(holdsOwnAddress)) add(file, OWN_ADDRESS, "nodes");
  scan(file, flow, parsed.lines, () => "flow", add);
}

/** The first thing wrong with any of these flows, or null. Each flow has its own list, so that no other file's problems
 * can crowd a flow's out of the capped list, and a flow that cannot be checked is refused. */
export function flowProblem(flows: { file: string; text: string }[]): KitProblem | null {
  for (const { file, text } of flows) {
    const problems: KitProblem[] = [];
    const add = adding(problems);
    const name = `flows/${file}`;
    try {
      checkFlow(name, text, add);
    } catch {
      add(name, "cannot be checked.");
    }
    if (problems[0]) return problems[0];
  }
  return null;
}

// Every problem passes here, so that no name or value from a file is printed as it stands.
const adding = (problems: KitProblem[]): Add => (file, message, path = "", line = null) =>
  void (problems.length < KIT_LIMITS.problems && problems.push({ file: printedFile(file), path: printedPath(path), line, message: printedMessage(message) }));

/** Checks a kit folder, given as each file's path in the folder and its text. `ziffr` also checks the Ziffr needed. */
export function checkKit(files: Record<string, string>, ziffr?: string): KitCheck {
  const problems: KitProblem[] = [];
  const add = adding(problems);
  const names = Object.keys(files).sort();
  if (names.length > KIT_LIMITS.files) return { ok: false, problems: [{ file: "", path: "", line: null, message: `The kit holds ${names.length} files; at most ${KIT_LIMITS.files} are allowed.` }] };
  const flows = names.filter((n) => FLOW.test(n));
  if (flows.length > KIT_LIMITS.flows) add("flows", `holds ${flows.length} flows; at most ${KIT_LIMITS.flows} are allowed.`);

  let pack: Pack | null = null;
  if (!Object.hasOwn(files, "pack.json")) add("pack.json", "is missing: a kit is a Starter Kit.");
  else {
    const res = checkPack(files["pack.json"], ziffr);
    if (res.ok) {
      pack = res.pack;
      // Scanned as written, with its lines; the logo is a picture, not words, and held to its own checks.
      const parsed = parseJson(files["pack.json"], { maxBytes: PACK_LIMITS.bytes, maxDepth: PACK_LIMITS.depth });
      if (parsed.ok) {
        const words = Object.fromEntries(Object.entries(parsed.value as Record<string, unknown>).filter(([k]) => k !== "logo"));
        scan("pack.json", words, parsed.lines, (path) => (ADDRESS_FIELD.test(path) ? "listing" : "words"), add);
      }
    } else res.problems.forEach((p) => add("pack.json", p.message, p.path, p.line));
  }

  let demo: DemoFile | null = null;
  for (const name of names) {
    const text = files[name];
    const limit = kitFileLimit(name);
    if (name === "pack.json") continue;
    if (limit === null) add(name, "is not a file of a kit: it holds pack.json, demo.json, guide.md, README.md and flows/*.json.");
    else if (text.length > limit || new TextEncoder().encode(text).length > limit) add(name, `is larger than ${limit.toLocaleString("en")} bytes.`);
    else if (name === "demo.json") {
      const res = checkDemoFile(text, pack ?? undefined);
      if (res.ok) {
        demo = res.value;
        scan(name, res.value, new Map(), () => "words", add);
      } else res.problems.forEach((p) => add(name, p.message, p.path, p.line));
    } else if (FLOW.test(name)) checkFlow(name, text, add);
    else text.split("\n").forEach((l, i) => refusedIn(l, "words").forEach((why) => add(name, `${why}.`, "", i + 1)));
  }
  if (problems.length || !pack) return { ok: false, problems };
  // A name Ziffr did not certainly add to, but which still has its separator: for the builder to read.
  const warnings: KitProblem[] = [];
  const warn = adding(warnings);
  for (const file of flows) {
    const { name } = JSON.parse(files[file]) as { name?: unknown };
    if (typeof name === "string" && name.includes(" · ")) warn(file, "has “ · ” in its name, which may be followed by the name of a Metric or Workspace: check it before you publish.", "name");
  }
  return { ok: true, pack, demo, flows, ...(warnings.length ? { warnings } : {}) };
}
