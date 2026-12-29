// "Connect n8n" for a flow of a Starter Kit (GLOSSARY: Starter Kit, Feed, Feed Key): the pure part, which fills a copy of an
// accepted flow with this Ziffr's address and the chosen Metrics, leaves it switched off, and names every blank that is left.
// The flow's text is untrusted (it came from a kit author), so the Feed Key is never written into it. A web request node that
// calls Ziffr is rebuilt (literal address, only known settings) and given an empty login slot that the person fills in n8n.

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
/** Steps of n8n itself, which log in nowhere. */
const NO_LOGIN = new Set(["set", "if", "switch", "merge", "code", "filter", "scheduleTrigger", "manualTrigger", "webhook", "httpRequest", "stickyNote", "noOp", "splitOut", "aggregate", "summarize", "sort", "limit", "removeDuplicates", "dateTime", "wait", "splitInBatches", "respondToWebhook", "compareDatasets", "itemLists", "function", "functionItem", "executeWorkflowTrigger", "errorTrigger", "formTrigger", "cron", "interval", "start", "renameKeys", "html", "xml", "markdown", "crypto", "compression", "convertToFile", "extractFromFile", "stopAndError", "executionData"].map((t) => `n8n-nodes-base.${t}`));
const YOUR_ADDRESS = /<ziffrUrl>|<fill in ziffrUrl>|https:\/\/REPLACE-WITH-YOUR-ZIFFR-ADDRESS/g;
const ADDRESS_NAME = /^ziffr_?url$/i;
const METRIC_NAME = /metric|slug/i;
const BLANK = /<fill in ([^<>]*)>|REPLACE-WITH[A-Z-]*/;
const METRIC_BLANK = /<fill in ([^<>]*(?:metric|slug)[^<>]*)>|REPLACE-WITH-THE-METRIC-SLUG/gi;
/** A note that says how to set the flow up: it would describe another way than this one. */
const SETUP_NOTE = /credential|header auth|feed key|fill|replace|settings|authori[sz]ation|bearer/i;

const assignments = (n: Node) => ((n.parameters?.assignments as { assignments?: { name?: string; value?: unknown; type?: string }[] } | undefined)?.assignments ?? []).filter((a) => a && typeof a === "object");
const isBlank = (v: unknown) => v === "" || (typeof v === "string" && BLANK.test(v));

/** Each string of a node's parameters, rewritten. */
function mapStrings(value: unknown, fn: (s: string) => string): unknown {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  return value;
}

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

/** The path of a request to Ziffr's API, or null. Only written-out text is kept: no expression survives in the address. */
function ziffrPath(url: unknown, address: string): string | null {
  if (typeof url !== "string") return null;
  const rest = url.startsWith(address) ? url.slice(address.length) : url.startsWith(`=${address}`) ? url.slice(address.length + 1) : /^=\{\{[^{}]*\bziffr_?[uU]rl\b[^{}]*\}\}(.*)$/.exec(url)?.[1];
  return rest && /^\/api\/[\w.~/?=&%-]*$/.test(rest) && !rest.includes("..") ? rest : null;
}

// What a rebuilt node keeps. Everything else is dropped: proxy, pagination, unchecked certificates, imported commands.
const NODE_KEYS = ["id", "name", "type", "typeVersion", "position", "disabled", "retryOnFail", "maxTries", "waitBetweenTries", "alwaysOutputData", "executeOnce"];
const PARAMETER_KEYS = ["sendBody", "contentType", "specifyBody", "jsonBody", "body", "bodyParameters", "rawContentType", "sendQuery", "specifyQuery", "queryParameters", "jsonQuery"];
const OPTION_KEYS = ["timeout", "batching", "response"];
const HEADERS = new Set(["content-type", "accept", "idempotency-key"]);
const pick = (from: object, keys: string[]) => Object.fromEntries(Object.entries(from).filter(([k]) => keys.includes(k)));

/** A web request node made again for Ziffr: a literal address, redirects off and the named login slot. */
function rebuild(node: Node, url: string, credential: string): Node {
  const old = node.parameters ?? {};
  const method = typeof old.method === "string" && /^(GET|POST|PUT|PATCH)$/.test(old.method) ? old.method : "GET";
  const headers = ((old.headerParameters as { parameters?: { name?: string; value?: unknown }[] } | undefined)?.parameters ?? []).filter((h) => HEADERS.has(String(h?.name).toLowerCase()));
  return {
    ...pick(node, NODE_KEYS),
    onError: "stopWorkflow", // an error object describes the request: it must reach no later step
    parameters: {
      ...pick(old, PARAMETER_KEYS), method, url, authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth",
      ...(headers.length ? { sendHeaders: true, headerParameters: { parameters: headers } } : {}),
      options: { ...pick((old.options as object | undefined) ?? {}, OPTION_KEYS), redirect: { redirect: { followRedirects: false } } },
    },
    credentials: { httpHeaderAuth: { id: null, name: credential } },
  };
}

/** What a person does about one value that is still empty. */
function what(node: Node, field: string): string {
  if (node.type === HTTP && /^(url|address)$/i.test(field)) return "Put your system\u2019s own address in \u201curl\u201d.";
  if (/authorization|token|key|secret|password/i.test(field)) return `Put your source system\u2019s own key or token in \u201c${field}\u201d (better: choose a login in this step).`;
  return `Fill in \u201c${field}\u201d with your own value.`;
}

/** Walks a node's parameters and names every value still empty; a field's name is the header's or setting's where it has one. */
function blanks(node: Node, value: unknown, field: string, out: Todo[]) {
  const at = String(node.name ?? "");
  if (typeof value === "string") {
    if (BLANK.test(value) || value === "<ziffrUrl>") out.push({ node: at, text: what(node, field) });
    return;
  }
  if (Array.isArray(value)) return void value.forEach((v) => blanks(node, v, field, out));
  if (!value || typeof value !== "object") return;
  const o = value as Record<string, unknown>;
  if (o.__rl === true && !o.value) return void out.push({ node: at, text: `Choose \u201c${field}\u201d from the list in this step.` });
  const named = typeof o.name === "string" && "value" in o ? o.name : null;
  for (const [k, v] of Object.entries(o)) if (!(named && k === "name")) blanks(node, v, named && k === "value" ? named : k, out);
}

/**
 * A copy of the flow, filled and switched off, with what is left to do. `address` is where n8n reaches this Ziffr, `slugs`
 * the Metric's slug for each slot of `metricSlots`, `credential` the name, new each time, of the login that will hold the
 * Feed Key and `path` makes a new webhook path. `slotted` says whether a node was given that login slot.
 */
export function fillKitFlow(flow: KitFlowFile, fill: { address: string; slugs: Record<string, string>; credential: string; path: () => string }): { flow: KitFlowFile; todo: Todo[]; slotted: boolean } {
  const copy = JSON.parse(JSON.stringify(flow)) as KitFlowFile;
  const nodes = copy.nodes.filter((n) => n.type !== NOTE || !SETUP_NOTE.test(String(n.parameters?.content ?? "")));
  const todo: Todo[] = [];
  const slot = (name: string) => fill.slugs[name] ?? fill.slugs.metric ?? Object.values(fill.slugs)[0];
  let slotted = false;
  for (const [i, n] of nodes.entries()) {
    if (n.type === NOTE) continue;
    delete n.credentials; // no login comes with a kit, so none can be picked up by name
    if (typeof n.notes === "string" && SETUP_NOTE.test(n.notes)) delete n.notes;
    if (n.type === SET && n.parameters?.mode !== "raw") {
      for (const a of assignments(n)) {
        if (ADDRESS_NAME.test(String(a.name))) a.value = fill.address;
        else if (METRIC_NAME.test(String(a.name)) && isBlank(a.value)) a.value = slot(String(a.name));
      }
    }
    // Read before the address is written in, so that a node naming Ziffr through an expression is still known.
    const url = n.type === HTTP && Number(n.typeVersion) >= 3 ? n.parameters?.url : null;
    const path = ziffrPath(typeof url === "string" ? url.replace(YOUR_ADDRESS, fill.address) : null, fill.address);
    n.parameters = mapStrings(n.parameters ?? {}, (s) => s.replace(YOUR_ADDRESS, fill.address).replace(METRIC_BLANK, (_, name: string | undefined) => slot(name ?? "metric"))) as Record<string, unknown>;
    if (path) { nodes[i] = rebuild(n, fill.address + path, fill.credential); slotted = true; }
  }
  for (const n of nodes) {
    if (n.type === NOTE) continue;
    const at = String(n.name ?? "");
    const p = (n.parameters ??= {});
    const ours = !!n.credentials;
    if (WEBHOOKS.has(String(n.type)) && isBlank(p.path ?? "")) {
      p.path = fill.path();
      todo.push({ node: at, text: "Ziffr made a new web address for this step. Copy its Production URL from n8n into the system that calls it." });
    }
    blanks(n, p, "value", todo);
    if (!ours) {
      // n8n puts the only login of a kind into an empty slot by itself. A name that matches nothing keeps the Ziffr key out:
      // on every step that asks for a header login, or decides only while it runs which login it asks for.
      const kinds = [p.authentication, p.genericAuthType, p.nodeCredentialType];
      const header = kinds.some((k) => k === "headerAuth" || k === "httpHeaderAuth" || (typeof k === "string" && k.startsWith("=")));
      const login = p.nodeCredentialType ?? p.genericAuthType ?? (WEBHOOKS.has(String(n.type)) && p.authentication && p.authentication !== "none" ? p.authentication : null);
      if (header) {
        n.credentials = { httpHeaderAuth: { id: null, name: `Your own login, not ${fill.credential}` } };
        todo.push({ node: at, text: "Choose or create your own login in this step. Never choose the Ziffr key here." });
      } else if (typeof login === "string") todo.push({ node: at, text: `Choose or create your \u201c${login}\u201d login in this step.` });
      else if (n.type && !NO_LOGIN.has(n.type)) todo.push({ node: at, text: `Choose or create your own ${n.type.split(".").pop()} login in this step, if it asks for one.` });
    }
    if (n.type === "n8n-nodes-base.noOp" && /your system/i.test(at)) todo.push({ node: at, text: "Replace this empty step with the step that reads from your system." });
    if (n.type === SET) {
      for (const a of assignments(n)) {
        const v = a.value;
        if (typeof v === "number" || (typeof v === "string" && /^-?\d+([.,]\d+)?$/.test(v))) todo.push({ node: at, text: `\u201c${a.name}\u201d is set to ${v}. That number came with the Starter Kit and is not yours: change it, or take the step out.` });
        else if (v === "[]" || v === "{}") todo.push({ node: at, text: `\u201c${a.name}\u201d came empty. Put your own list in it.` });
      }
    }
  }
  todo.unshift({ node: "", text: slotted
    ? `Create the login \u201c${fill.credential}\u201d with the key, then choose it in each step that calls Ziffr.`
    : `Ziffr found no step that it knows calls Ziffr. Create the login \u201c${fill.credential}\u201d with the key and choose it only in your own HTTP Request step that calls ${fill.address}.` });
  const xs = nodes.map((n) => (n.position as number[] | undefined)?.[0] ?? 0), ys = nodes.map((n) => (n.position as number[] | undefined)?.[1] ?? 0);
  const list = todo.map((t) => `- ${t.node ? `**${t.node}**: ` : ""}${t.text}`).join("\n");
  nodes.push({
    name: "Start here", type: NOTE, typeVersion: 1, position: [Math.min(0, ...xs) - 620, Math.min(0, ...ys)],
    parameters: { width: 560, height: 200 + todo.length * 60, content: `## Start here\nZiffr filled in its address and your Metric. The Feed Key is not in this file. Still to do:\n${list}\n\nThen run it once and switch it on.` },
  });
  return { flow: { ...copy, nodes, active: false }, todo, slotted };
}
