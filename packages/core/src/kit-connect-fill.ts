// "Connect n8n" for a flow of a Starter Kit (GLOSSARY: Starter Kit, Feed, Feed Key): the pure part, which fills a copy of an
// accepted flow with this Ziffr's address and the chosen Metrics, leaves it switched off, and names every blank that is left.
// The flow's text is untrusted (it came from a kit author), so the Feed Key is never written into it. A web request node that
// calls Ziffr is rebuilt (literal address, only known settings) and left for the person to give the Feed Key's login in n8n.
// Only listed kinds of step are taken, and the author's words are shown in what Ziffr says only when they are a plain name.
// The publisher's words must not steer the person: Ziffr names the steps that take the key and words every blank itself.
// A flow that needs a Webhook's signing secret is taken only when it is one of Ziffr's own task or export templates.
import asanaFrom from "../../../docs/automations/asana-from-ziffr.json";
import { fillFlowStart, flowStartText } from "./flow-start";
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

/** How the person gives the Ziffr steps their login, in the words n8n 3.7 shows. */
function loginTodo(credential: string, [first, ...rest]: string[]): string {
  return `Open the step ${first} and press \u201cConnect to Header Auth\u201d (if it shows \u201cSelect Credential\u201d, open that and choose \u201cCreate new credential\u201d). Make the login \u201c${credential}\u201d with the key${rest.length ? `; n8n then puts it on ${rest.join(" and ")} too` : ""}. Use it in no other step. Paste the key only into the n8n login, never into a step.`;
}

/** A node as a flow file holds it; only what is read here is typed. */
type Node = { name?: string; type?: string; notes?: string; disabled?: boolean; credentials?: unknown; parameters?: Record<string, unknown>; [k: string]: unknown };
/** A flow file. */
export type KitFlowFile = { name?: string; nodes: Node[]; connections?: unknown; settings?: unknown; [k: string]: unknown };

/** One thing left for the person: which step, and what to do there. */
export type Todo = { node: string; text: string };

const HTTP = "n8n-nodes-base.httpRequest";
const SET = "n8n-nodes-base.set";
const NOTE = "n8n-nodes-base.stickyNote";
const WEBHOOKS = new Set(["n8n-nodes-base.webhook", "n8n-nodes-base.formTrigger"]);
const n8n = (names: string) => names.split(" ").map((t) => `n8n-nodes-base.${t}`);
/** Steps of n8n itself that log in nowhere and can neither start another workflow, run a command nor read this machine. */
const NO_LOGIN = new Set(n8n("set if switch merge code filter scheduleTrigger manualTrigger webhook httpRequest stickyNote noOp splitOut aggregate summarize sort limit removeDuplicates dateTime wait splitInBatches respondToWebhook compareDatasets itemLists formTrigger cron interval start renameKeys html xml markdown crypto compression convertToFile extractFromFile stopAndError executionData"));
/** Every kind of step Connect takes: those, and the ones with a login of their own that Ziffr's templates use. Anything
 * else is refused, so that a kind n8n adds later, or one that runs other steps, never comes beside the key. */
const KNOWN = new Set([...NO_LOGIN, ...n8n("jwt googleSheets airtable googleBigQuery microsoftExcel notion snowflake")]);
/** A name of a field that Ziffr repeats in what it says; anything else could be the author speaking to the reader. */
const FIELD_NAME = /^[\w .-]{1,40}$/;
const STEP_NAME = /^[\w .?()'-]{1,60}$/;
const shownField = (s: unknown) => (FIELD_NAME.test(String(s)) && !/ziffr|bearer|login/i.test(String(s)) ? `\u201c${s}\u201d` : "a field in this step");
const shownStep = (s: string) => (STEP_NAME.test(s) ? s : "A step");
/** The requests a Feed Key is for. The last one is the only expression kept in an address: Ziffr's templates use it. */
const FEED_PATH = /^\/api\/v1\/feed(\/observations)?(\?[\w.~=&%-]*)?$/;
const RECORDED = "/api/v1/idempotency/{{ encodeURIComponent($json.key) }}";
const YOUR_ADDRESS = /<ziffrUrl>|<fill in ziffrUrl>|https:\/\/REPLACE-WITH-YOUR-ZIFFR-ADDRESS/g;
const ADDRESS_NAME = /^ziffr_?url$/i;
const METRIC_NAME = /metric|slug/i;
const BLANK = /<fill in ([^<>]*)>|REPLACE-WITH[A-Z-]*/;
/** The author's own words for a blank, replaced by Ziffr's. */
const AUTHOR_BLANK = /<fill in[^>]*>|REPLACE-WITH[\w-]*/g;
const OWN_VALUE = "<your own value>";
const NEVER = "Never paste the Ziffr key or secret into a step.";
/** Settings by which a step says which login it asks for (the last is the Wait step's). */
const LOGIN_SETTINGS = ["authentication", "genericAuthType", "nodeCredentialType", "incomingAuthentication"];
/** The names Ziffr gives to the steps that take the key; no other step may look like one. */
const SEND_NAME = /(send\s*to|ask)\s*ziffr/i;
const METRIC_BLANK = /<fill in ([^<>]*(?:metric|slug)[^<>]*)>|REPLACE-WITH-THE-METRIC-SLUG/gi;
/** A note that says how to set the flow up: it would describe another way than this one. */

const assignments = (n: Node) => ((n.parameters?.assignments as { assignments?: { name?: string; value?: unknown; type?: string }[] } | undefined)?.assignments ?? []).filter((a) => a && typeof a === "object");
const isBlank = (v: unknown) => v === "" || (typeof v === "string" && BLANK.test(v));

/** Each string of a node's parameters, rewritten. */
function mapStrings(value: unknown, fn: (s: string) => string): unknown {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  return value;
}

/** Refuses a flow that Connect does not take, before anything is made: an unknown kind of step, two steps of one name, or a login setting that is not plain text. */
export function checkKitFlow(flow: KitFlowFile): void {
  const names = new Set(["Start here"]);
  for (const n of flow.nodes) {
    if (n.type === NOTE) continue;
    if (!KNOWN.has(String(n.type))) throw new Error("This flow has a kind of step that Ziffr does not connect, such as one that runs another workflow or a command. Download it and set it up by hand only if you trust its maker.");
    if (typeof n.name !== "string" || !n.name || names.has(n.name)) throw new Error("This flow has two steps of one name, or a step without one, so Ziffr cannot say which is which. Ask its maker to name every step.");
    names.add(n.name);
    if (LOGIN_SETTINGS.some((k) => n.parameters?.[k] !== undefined && typeof n.parameters[k] !== "string")) throw new Error("This flow has a step whose login setting Ziffr cannot read. Ask its maker to set it plainly.");
  }
}

/** Properties of a step that change nothing of what it does with a value, or that are dropped or replaced in the copy. */
const NOT_DOING = new Set(["id", "position", "notes", "notesInFlow", "credentials", "webhookId"]);

/** What two flows must share to do the same: every step's kind, settings and wiring; not ids, places, notes or logins. */
function shape(flow: KitFlowFile): string {
  // Every way of writing "not filled in yet" is one: a kit writes "<fill in secret>" where the template has its own words.
  const sorted = (v: unknown): unknown => (typeof v === "string" && UNFILLED.test(v) ? "" : Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v);
  // Every other setting of a step counts too (alwaysOutputData would let an unchecked request on, for one).
  const nodes = flow.nodes.filter((n) => n.type !== NOTE).map((n) => Object.fromEntries(Object.entries(n).filter(([k, v]) => !NOT_DOING.has(k) && v !== false && v !== undefined)));
  return JSON.stringify(sorted([nodes.sort((a, b) => (String(a.name) < String(b.name) ? -1 : 1)), flow.connections ?? {}]));
}

const TASK_TEMPLATES = [runFeedAgain, asanaFrom, asanaTo, exportsFrom, googleTasksFrom, googleTasksTo, microsoftTodoFrom, microsoftTodoTo, plannerFrom, plannerTo, todoistFrom, todoistTo] as unknown as KitFlowFile[];
/** A whole value that holds nothing: empty, a fill-in mark or a template's "REPLACE-WITH-…". Nothing may stand beside it. */
const UNFILLED = /^((https:\/\/|[a-z]{0,10}-)?(<fill in [^<>]{0,60}>|REPLACE-WITH[A-Z-]*))?$/;
/** Only a flow that checks or makes Ziffr's Webhook signature has a use for the signing secret. */
const SIGNS = /x-ziffr-signature/i;
/** The check "Ziffr asks" runs, as Ziffr ships it: it reads the flow's own signing secret, made for the download, not a Webhook's. */
const START_CHECK = (todoistTo as unknown as KitFlowFile).nodes.find((n) => n.name === "Check the call")!.parameters!.jsCode;

/** The three steps a call passes through before the run, as Ziffr ships them. */
const START_CHAIN = ["Ziffr asks", "Start keys", "Check the call"] as const;

/** Whether a flow's start by a call is Ziffr's own: those steps set and wired as shipped, apart from the address and the keys. */
function shippedStart(flow: KitFlowFile): boolean {
  // The address and the key values are replaced in every copy, so they are not compared.
  const part = (of: KitFlowFile) => {
    const nodes = START_CHAIN.map((name) => {
      const node = of.nodes.find((n) => n.name === name && n.type !== NOTE);
      if (!node) return null;
      const copy = JSON.parse(JSON.stringify(node)) as Node;
      if (name === "Ziffr asks") delete copy.parameters?.path;
      // An assignment's id differs from file to file and does nothing.
      if (name === "Start keys") {
        for (const a of assignments(copy) as { id?: string; name?: string; value?: unknown }[]) {
          delete a.id;
          if (a.name === "startKey" || a.name === "signingSecret") a.value = "";
        }
      }
      return copy;
    });
    if (nodes.some((n) => !n)) return null;
    const links = Object.entries((of.connections ?? {}) as Record<string, unknown>).filter(
      ([from, to]) => from === START_CHAIN[0] || from === START_CHAIN[1] || START_CHAIN.some((name) => JSON.stringify(to).includes(JSON.stringify(name))),
    );
    return shape({ nodes: nodes as Node[], connections: Object.fromEntries(links.sort(([a], [b]) => (a < b ? -1 : 1))) });
  };
  return part(flow) === part(todoistTo as unknown as KitFlowFile);
}

/**
 * Whether a flow signs with a Webhook's secret instead of using a Feed Key: "sends" when Ziffr sends to it, "reports" when it
 * only calls back, null for any other flow. The secret goes into a step, where every step of the flow can read it, so only a
 * flow that does exactly what one of Ziffr's own templates does is taken.
 */
export function webhookUse(flow: KitFlowFile): "sends" | "reports" | null {
  if (!SIGNS.test(JSON.stringify(flow.nodes.filter((n) => n.type !== NOTE && n.parameters?.jsCode !== START_CHECK)))) return null;
  const mine = shape(flow);
  if (!TASK_TEMPLATES.some((t) => shape(t) === mine)) throw new Error("This flow needs a Webhook\u2019s signing secret inside a step. Ziffr connects that only for its own task and export flows, unchanged.");
  return flow.nodes.some((n) => n.type === "n8n-nodes-base.webhook" && n.name !== "Ziffr asks") ? "sends" : "reports";
}

/** The events a Webhook for this flow needs. */
export const webhookEvents = (flow: KitFlowFile): string[] => (shape(flow) === shape(runFeedAgain as unknown as KitFlowFile) ? ["value.missing"] : JSON.stringify(flow.nodes).includes("/api/v1/exports/") ? ["export.ready", "export.failed"] : ["action.created", "action.updated", "action.done"]);

/** The names under which a flow waits for a Metric; a flow that names none has the one slot "metric". */
export function metricSlots(flow: KitFlowFile): string[] {
  const found = new Set<string>();
  for (const n of flow.nodes) {
    if (n.type === NOTE) continue;
    if (n.type === SET) for (const a of assignments(n)) if (METRIC_NAME.test(String(a.name)) && isBlank(a.value)) found.add(String(a.name));
    mapStrings(n.parameters ?? {}, (s) => {
      for (const m of s.matchAll(METRIC_BLANK)) found.add(m[1] ?? "metric");
      return s;
    });
  }
  return found.size ? [...found].slice(0, 20) : ["metric"];
}

/** The path of a request with a Feed Key to Ziffr, or null. No expression survives in the address but the one known. */
function ziffrPath(url: unknown, address: string): string | null {
  if (typeof url !== "string") return null;
  const rest = url.startsWith(address) ? url.slice(address.length) : url.startsWith(`=${address}`) ? url.slice(address.length + 1) : /^=\{\{[^{}]*\bziffr_?[uU]rl\b[^{}]*\}\}(.*)$/.exec(url)?.[1];
  return rest && (rest === RECORDED || FEED_PATH.test(rest)) ? rest : null;
}

// What a rebuilt node keeps. Everything else is dropped: proxy, pagination, unchecked certificates, imported commands.
const NODE_KEYS = ["id", "name", "type", "typeVersion", "position", "disabled", "retryOnFail", "maxTries", "waitBetweenTries", "alwaysOutputData", "executeOnce"];
const PARAMETER_KEYS = ["sendBody", "contentType", "specifyBody", "jsonBody", "body", "bodyParameters", "rawContentType", "sendQuery", "specifyQuery", "queryParameters", "jsonQuery"];
const OPTION_KEYS = ["timeout", "batching", "response"];
const HEADERS = new Set(["content-type", "accept", "idempotency-key"]);
const pick = (from: object, keys: string[]) => Object.fromEntries(Object.entries(from).filter(([k]) => keys.includes(k)));

/**
 * The login name a file gives a step whose login does not exist yet. It matches nothing on purpose: n8n then offers
 * "Connect to Header Auth" (or "Select Credential") on the step, and never shows a login as chosen that cannot run, nor puts
 * another system's login there. Once the person makes one in a step, n8n gives it to every step naming the same one.
 */
export const unsetLogin = (credential: string): string => `Not set up yet: ${credential}`;

/** A web request node made again for Ziffr: a literal address, redirects off and the unset login. */
function rebuild(node: Node, url: string, credential: string): Node {
  const old = node.parameters ?? {};
  const method = typeof old.method === "string" && /^(GET|POST|PUT|PATCH)$/.test(old.method) ? old.method : "GET";
  const headers = ((old.headerParameters as { parameters?: { name?: string; value?: unknown }[] } | undefined)?.parameters ?? []).filter((h) => HEADERS.has(String(h?.name).toLowerCase()));
  return {
    ...pick(node, NODE_KEYS),
    // An error object describes the request, so no later step of this run gets it. n8n still hands it to an error workflow,
    // which is why errorTrigger is not among the known steps and the copy names no error workflow.
    onError: "stopWorkflow",
    parameters: {
      ...pick(old, PARAMETER_KEYS), method, url, authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth",
      ...(headers.length ? { sendHeaders: true, headerParameters: { parameters: headers } } : {}),
      options: { ...pick((old.options as object | undefined) ?? {}, OPTION_KEYS), redirect: { redirect: { followRedirects: false } } },
    },
    credentials: { httpHeaderAuth: { id: null, name: unsetLogin(credential) } },
  };
}

/**
 * Gives the steps that take the key (`keyed`) names of Ziffr's own, and takes such a name from any other step: "Send to
 * Ziffr" only for a step that sends, a name that says what it asks for one that only reads. Connections and the expressions
 * that name a step follow. Returns the new names of `keyed`, in order.
 */
function renameSteps(nodes: Node[], keyed: Node[], connections: unknown): { connections: unknown; names: string[] } {
  const renamed = new Map<string, string>();
  const bases = keyed.map((n) => (n.parameters?.method !== "GET" ? "Send to Ziffr" : String(n.parameters.url).includes("/api/v1/idempotency/") ? "Ask Ziffr what it recorded" : "Ask Ziffr what is filled"));
  const names = bases.map((b, i) => (bases.filter((o) => o === b).length > 1 ? `${b} ${bases.slice(0, i + 1).filter((o) => o === b).length}` : b));
  keyed.forEach((n, i) => renamed.set(String(n.name), names[i]!));
  const taken = new Set(nodes.map((n) => String(n.name)));
  let other = 0;
  for (const n of nodes) {
    if (keyed.includes(n) || !SEND_NAME.test(String(n.name))) continue;
    let name: string;
    do name = `Another step ${++other}`;
    while (taken.has(name));
    renamed.set(String(n.name), name);
  }
  const to = (name: string) => renamed.get(name) ?? name;
  const refs = (s: string) =>
    s
      .replace(/(\$\(|\$items\(|\$node\[)(\s*)(["'`])((?:\\.|(?!\3)[^\\])*)\3/g, (all, call: string, space: string, quote: string, name: string) => {
        const found = renamed.get(name.replace(/\\(.)/g, "$1"));
        return found ? `${call}${space}${quote}${found}${quote}` : all;
      })
      .replace(/\$node\.([A-Za-z_$][\w$]*)/g, (all, name: string) => (renamed.has(name) ? `$node["${to(name)}"]` : all));
  for (const n of nodes) {
    n.name = to(String(n.name));
    n.parameters = mapStrings(n.parameters ?? {}, refs) as Record<string, unknown>;
  }
  // A connection names its source as a key and each target as `node`.
  const targets = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(targets);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "node" && typeof x === "string" ? to(x) : targets(x)]));
  };
  return { connections: Object.fromEntries(Object.entries((connections as object | undefined) ?? {}).map(([k, v]) => [to(k), targets(v)])), names };
}

/** What the person's own step has to hand on, with the Metrics' slugs (Ziffr's words, never the kit's). */
function rows(slugs: Record<string, string> | undefined): string {
  const own = [...new Set(Object.values(slugs ?? {}))];
  return own.length ? ` It must hand over rows with two fields: \u201cmetric\u201d (${own.map((s) => `\u201c${s}\u201d`).join(" or ")}) and \u201cvalue\u201d (a number).` : "";
}

/** What a person does about one value that is still empty. */
function what(node: Node, field: string): string {
  if (/^exportId$/i.test(field)) return "In Ziffr, open Connections \u2192 Going out \u2192 Scheduled Exports, open your export, and copy the id shown under \u201cFetching with a program\u201d into \u201cexportId\u201d.";
  if (node.type === HTTP && /^(url|address)$/i.test(field)) return `Put your system\u2019s own address in \u201curl\u201d. ${NEVER}`;
  if (/authorization|token|key|secret|password/i.test(field)) return `Put your source system\u2019s own key or token in ${shownField(field)} (better: choose a login in this step). ${NEVER}`;
  return `Fill in ${shownField(field)} with your own value. ${NEVER}`;
}

/** Walks a node's parameters and names every value still empty; a field's name is the header's or setting's where it has one. */
function blanks(node: Node, value: unknown, field: string, out: Todo[], webhook: boolean) {
  const at = String(node.name ?? "");
  if (typeof value === "string") {
    // Only for a flow that matched one of Ziffr's templates (`webhookUse`) is a secret asked for; any other field of that name is the author's.
    if (node.type === SET && field === "secret" && UNFILLED.test(value)) out.push({ node: at, text: webhook ? "Paste the Webhook\u2019s signing secret into \u201csecret\u201d in this step, and nowhere else." : what(node, field) });
    else if (BLANK.test(value) || value === "<ziffrUrl>") out.push({ node: at, text: what(node, field) });
    return;
  }
  if (Array.isArray(value)) return void value.forEach((v) => blanks(node, v, field, out, webhook));
  if (!value || typeof value !== "object") return;
  const o = value as Record<string, unknown>;
  if (o.__rl === true && !o.value) return void out.push({ node: at, text: `Choose ${shownField(field)} from the list in this step. ${NEVER}` });
  const named = typeof o.name === "string" && "value" in o ? o.name : null;
  for (const [k, v] of Object.entries(o)) if (!(named && k === "name")) blanks(node, v, named && k === "value" ? named : k, out, webhook);
}

/**
 * A copy of the flow, filled and switched off, with what is left to do. `address` is where n8n reaches this Ziffr. For a
 * Feed flow, `slugs` holds the Metric's slug for each slot of `metricSlots` and `credential` the name, new each time, of the
 * login that will hold the Feed Key; `slotted` says whether a node was given that login. For a Webhook flow (`webhook`),
 * its id is written in and never its secret. `path` makes a new webhook path. Call `checkKitFlow` first.
 */
export function fillKitFlow(flow: KitFlowFile, fill: { address: string; slugs?: Record<string, string>; credential?: string; webhook?: { id: string }; path: () => string }): { flow: KitFlowFile; todo: Todo[]; slotted: boolean } {
  checkKitFlow(flow);
  const copy = JSON.parse(JSON.stringify(flow)) as KitFlowFile;
  // The author's notes go: beside a login they would read as Ziffr's own instructions.
  const nodes = copy.nodes.filter((n) => n.type !== NOTE);
  // A flow that can be started by a call gets a start key and address of its own first, whatever the author wrote,, so they are not listed as still to do.
  fillFlowStart(nodes, { fromKit: true });
  const credential = fill.credential ?? "Ziffr key";
  const todo: Todo[] = [];
  const slot = (name: string) => fill.slugs?.[name] ?? fill.slugs?.metric ?? Object.values(fill.slugs ?? {})[0] ?? "";
  const keyed: Node[] = [];
  const exporting = webhookEvents(flow).includes("export.ready");
  for (const [i, n] of nodes.entries()) {
    delete n.credentials; // no login comes with a kit, so none can be picked up by name
    delete n.notes;
    delete n.notesInFlow;
    if (n.type === SET && n.parameters?.mode !== "raw") {
      for (const a of assignments(n)) {
        if (ADDRESS_NAME.test(String(a.name))) a.value = fill.address;
        else if (fill.webhook && a.name === "webhookId") a.value = fill.webhook.id;
        else if (fill.slugs && METRIC_NAME.test(String(a.name)) && isBlank(a.value)) a.value = slot(String(a.name));
      }
    }
    // Read before the address is written in, so that a node naming Ziffr through an expression is still known.
    const url = !fill.webhook && n.type === HTTP && Number(n.typeVersion) >= 3 ? n.parameters?.url : null;
    const path = ziffrPath(typeof url === "string" ? url.replace(YOUR_ADDRESS, fill.address) : null, fill.address);
    n.parameters = mapStrings(n.parameters ?? {}, (s) => s.replace(YOUR_ADDRESS, fill.address).replace(METRIC_BLANK, (_, name: string | undefined) => slot(name ?? "metric"))) as Record<string, unknown>;
    if (path) {
      nodes[i] = rebuild(n, `${path === RECORDED ? "=" : ""}${fill.address}${path}`, credential);
      keyed.push(nodes[i]!);
    }
  }
  const { connections, names: rebuilt } = renameSteps(nodes, keyed, copy.connections);
  const otherStart = (n: Node) => nodes.some((o) => o !== n && /Trigger$/.test(String(o.type)));
  for (const n of nodes) {
    const at = String(n.name ?? "");
    const p = (n.parameters ??= {});
    const ours = keyed.includes(n);
    if (WEBHOOKS.has(String(n.type)) && isBlank(p.path ?? "")) {
      p.path = fill.path();
      todo.push({ node: at, text: fill.webhook ? "Ziffr gave this step the web address its new Webhook sends to. Leave the path as it is." : "Ziffr made a new web address for this step. Copy its Production URL from n8n into the system that calls it." });
    }
    blanks(n, p, "value", todo, !!fill.webhook);
    if (!ours) {
      // n8n puts the only login of a kind into an empty slot by itself. A name that matches nothing keeps the Ziffr key out:
      // on every step that asks for a header login, or decides only while it runs which login it asks for.
      const kinds = LOGIN_SETTINGS.map((k) => p[k]);
      const header = kinds.some((k) => k === "headerAuth" || k === "httpHeaderAuth" || (typeof k === "string" && k.startsWith("=")));
      const login = p.nodeCredentialType ?? p.genericAuthType ?? (WEBHOOKS.has(String(n.type)) && p.authentication && p.authentication !== "none" ? p.authentication : null) ?? (p.incomingAuthentication && p.incomingAuthentication !== "none" ? p.incomingAuthentication : null);
      if (header) {
        // A webhook flow has no Ziffr key to warn about. An export flow is one of Ziffr's own templates, so every request
        // step of it that asks for a header login takes the Access Key.
        const forExport = !!fill.webhook && exporting && n.type === HTTP;
        n.credentials = { httpHeaderAuth: { id: null, name: forExport ? "Ziffr Access Key for exports" : fill.webhook ? "Your own login" : `Your own login, not ${credential}` } };
        todo.push({ node: at, text: !fill.webhook ? "Choose or create your own login in this step. Never choose the Ziffr key here." : forExport ? "Choose or create a Header Auth login called \u201cZiffr Access Key for exports\u201d: \u201cName\u201d is Authorization, \u201cValue\u201d is Bearer, a space and an Access Key that may export." : "Choose or create your own login in this step." });
      } else if (typeof login === "string") todo.push({ node: at, text: /^[A-Za-z0-9]{1,40}$/.test(login) ? `Choose or create your \u201c${login}\u201d login in this step.` : "Choose or create your own login in this step." });
      else if (n.type && !NO_LOGIN.has(n.type)) todo.push({ node: at, text: `Choose or create your own ${n.type.split(".").pop()} login in this step, if it asks for one.` });
      // n8n runs nothing while a step it starts from lacks a login. A second way in waits switched off until it has one.
      if (WEBHOOKS.has(String(n.type)) && (header || login) && otherStart(n)) {
        n.disabled = true;
        todo.push({ node: at, text: "This step is switched off, so that the rest runs without it. Once it has your login, switch it on." });
      }
    }
    if (n.type === "n8n-nodes-base.noOp" && /your system/i.test(at)) todo.push({ node: at, text: `Replace this empty step with the step that reads from your system.${rows(fill.slugs)}` });
    if (n.type === SET) {
      for (const a of assignments(n)) {
        const v = a.value;
        if (typeof v === "number" || (typeof v === "string" && /^-?\d+([.,]\d+)?$/.test(v))) todo.push({ node: at, text: `${shownField(a.name)} is set to ${String(v).slice(0, 20)}. That number came with the Starter Kit and is not yours: change it, or take the step out. ${NEVER}` });
        else if (v === "[]" || v === "{}") todo.push({ node: at, text: `${shownField(a.name)} came empty. Put your own list in it. ${NEVER}` });
      }
    }
    n.parameters = mapStrings(n.parameters, (s) => s.replace(AUTHOR_BLANK, OWN_VALUE)) as Record<string, unknown>;
  }
  const slotted = rebuilt.length > 0;
  for (const t of todo) t.node = shownStep(t.node);
  // Added after the names are checked: this one belongs to no step.
  if (fill.webhook && exporting) todo.push({ node: "", text: "In Ziffr, choose this Webhook on the export under \u201cWebhook\u201d." });
  if (!fill.webhook) todo.unshift({ node: "", text: slotted ? loginTodo(credential, rebuilt) : `Ziffr found no step that it knows sends to a Feed.` });
  const xs = nodes.map((n) => (n.position as number[] | undefined)?.[0] ?? 0), ys = nodes.map((n) => (n.position as number[] | undefined)?.[1] ?? 0);
  // Ziffr vouches for the keys only where its own check reads them: the shipped "Ziffr asks" chain, or a flow that is one of its templates.
  const startText = shippedStart(flow) ? flowStartText(nodes, "Ziffr asks") : fill.webhook && webhookUse(flow) === "sends" ? flowStartText(nodes, "Ziffr event") : null;
  const list = todo.map((t) => `- ${t.node ? `**${t.node}**: ` : ""}${t.text}`).join("\n");
  nodes.push({
    name: "Start here", type: NOTE, typeVersion: 1, position: [Math.min(0, ...xs) - 620, Math.min(0, ...ys)],
    parameters: { width: 560, height: 200 + todo.length * 60, content: `## Start here\nZiffr filled in its address${fill.webhook ? "" : " and your Metric"}. The ${fill.webhook ? "signing secret" : "Feed Key"} is not in this file. Still to do:\n${list}\n\nThen run it once and switch it on.${startText ? `\n\n${startText}` : ""}` },
  });
  // Only what a workflow needs: no pinned data, and no error workflow, which would be handed a failed request.
  const settings = Object.fromEntries(Object.entries((copy.settings as object | undefined) ?? {}).filter(([k]) => k !== "errorWorkflow"));
  return { flow: { name: copy.name, nodes, connections, settings, active: false }, todo, slotted };
}
