// Cleaning a raw n8n export for a Starter Kit (spec 0142; GLOSSARY: Starter Kit): credentials, webhook and instance ids,
// pinned data, the Feed Key, other secrets and the author's Ziffr address are taken out, and every removal is told in
// words that never repeat what was removed. Also finds the values the author wrote into the flow, so none ships unnoticed.
// Security: untrusted input, bounded by the caller. This only tidies; flowProblem stays the gate that refuses what is left.
import { refusedIn } from "@ziffr/pack/kit-secrets";

/** What stands where a secret or a private value was. */
export const YOUR_VALUE = "<your value>";
const YOUR_KEY = "zk_your_feed_key";
const ADDRESS = "https://replace-with-your-ziffr-address";

const SECRET_FIELD = /(?:password|passwd|passphrase|secret|token|api[_-]?key|authorization|private[_-]?key|cookie)$/i;
const ZIFFR_KEY = /\b(?:zk|zfr|ziffr)_(?!your_)[A-Za-z0-9_-]{8,}/g;
const OUR_API = /https?:\/\/(?![^/?#\s"']*ziffr\.net(?![\w.-]))(?!replace-with-your-ziffr-address)[^/?#\s"'{}]+(?=\/api\/v1\/(?:feed|feeds|observations|metrics|values)(?![\w.-]))/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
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

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);

/** One raw export, cleaned: the text and what was removed. A text that is not a flow comes back as it is, for the
 * check to say why it is refused. */
export function cleanFlow(text: string): { text: string; removed: string[] } {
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
    for (const node of flow.nodes) {
      if (!isObj(node)) continue;
      const name = typeof node.name === "string" ? node.name.slice(0, 80) : "A node";
      drop(node, "credentials", "Links to your credentials (the installer connects their own)");
      drop(node, "webhookId", "Webhook ids");
      drop(node, "id", "Node ids");
      if (typeof node.notes === "string") node.notes = cleanText(node.notes, "a note", name, removed);
      const p = node.parameters;
      if (!isObj(p)) continue;
      if (typeof node.type === "string" && WEBHOOK_NODE.test(node.type)) {
        const plain = `ziffr-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "webhook"}`;
        for (const [o, key] of [[p, "path"], [p, "webhookSuffix"], [p.options, "path"], [p.options, "webhookSuffix"]] as const) {
          if (isObj(o) && typeof o[key] === "string" && UUID.test(o[key] as string)) {
            o[key] = plain;
            removed.add(`A random webhook path in “${name}”, now “${plain}”`);
          }
        }
      }
      walk(p, name, removed, 0);
    }
  } catch {
    return { text, removed: [] };
  }
  return { text: JSON.stringify(flow), removed: [...removed] };
}

function walk(value: unknown, node: string, removed: Set<string>, depth: number) {
  // Deeper than any real flow: left as it is, for the check to refuse.
  if (depth > 40) return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, node, removed, depth + 1);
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
  const pair = typeof value.name === "string" ? value.name : typeof value.key === "string" ? value.key : "";
  for (const [key, v] of Object.entries(value)) {
    if (typeof v !== "string") {
      walk(v, node, removed, depth + 1);
      continue;
    }
    const isValue = key === "value" || key === "stringValue";
    const field = (isValue ? pair || key : key).slice(0, 40);
    if ((SECRET_FIELD.test(key) || (isValue && SECRET_FIELD.test(pair))) && !BLANK.test(v)) {
      const bearer = /authorization/i.test(field);
      value[key] = bearer ? `Bearer ${YOUR_KEY}` : YOUR_VALUE;
      removed.add(`${bearer ? "The Feed Key or other sign-in" : "A secret"} in “${node}”, field “${field}”`);
    } else if (isValue && /^ziffr(?:base)?(?:url|address)$/i.test(pair) && /^=?https?:\/\/(?!replace-with)/i.test(v) && !/^=?https?:\/\/(?:[^/]*\.)?ziffr\.net(?![\w.-])/i.test(v)) {
      value[key] = ADDRESS;
      removed.add(`Your Ziffr address in “${node}”`);
    } else {
      value[key] = cleanText(v, CODE_FIELD.test(key) ? "code" : `field “${field}”`, node, removed);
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

/** A value the author wrote into a flow's Edit Fields node. `id` names the place, for a replacement. */
export type OwnValue = { id: string; file: string; node: string; field: string; value: string };

type Assignment = { node: string; path: string; field: string; at: Obj; key: string };

// Settings of an Edit Fields node that say how it works and hold nothing the author typed as data.
const SETTINGS = new Set(["mode", "duplicateItem", "duplicateCount", "includeOtherFields", "include", "includeFields", "excludeFields", "keepOnlySet", "options.dotNotation", "options.ignoreConversionErrors", "options.includeBinary", "options.stripBinary"]);
// The lists of assignments n8n has written, by their path, and what in each entry is no value.
const LIST = /^(?:assignments\.assignments|fields\.values|values\.[a-z]+)$/i;
const ENTRY_LABELS = new Set(["id", "name", "type"]);

// Everything typed into every Edit Fields node, the raw JSON mode included. It walks the whole parameters and leaves
// out only what is known to be a setting, so a shape this code does not know is listed, not passed over.
function assignments(flow: unknown): Assignment[] {
  const out: Assignment[] = [];
  const nodes = isObj(flow) && Array.isArray(flow.nodes) ? flow.nodes : [];
  for (const [n, node] of nodes.entries()) {
    if (!isObj(node) || node.type !== "n8n-nodes-base.set") continue;
    const name = typeof node.name === "string" ? node.name : "";
    const visit = (holder: Obj, key: string, path: string[], field: string) => {
      const v = holder[key];
      const shape = path.join(".");
      if (SETTINGS.has(shape) || v === null || v === undefined) return;
      // Deeper than any real node: listed whole.
      if (typeof v !== "object" || path.length > 20) {
        out.push({ node: name, path: JSON.stringify([n, ...path]), field: field || shape, at: holder, key });
        return;
      }
      const entry = LIST.test(path.slice(0, -1).join("."));
      const label = entry && typeof (v as Obj).name === "string" ? ((v as Obj).name as string) : field;
      for (const k of Object.keys(v)) {
        if (entry && ENTRY_LABELS.has(k)) continue;
        visit(v as Obj, k, [...path, k], label);
      }
    };
    visit(node, "parameters", [], "");
  }
  return out;
}

/** The values the author wrote into these flows: not expressions, not blanks to fill in. */
export function ownValues(flows: { file: string; text: string }[]): OwnValue[] {
  return flows.flatMap(({ file, text }) => assignments(JSON.parse(text))
    .filter(({ at, key }) => at[key] !== null && !(typeof at[key] === "string" && BLANK.test(at[key] as string)))
    .map(({ node, path, field, at, key }) => ({ id: `${file}#${path}`, file, node, field, value: typeof at[key] === "string" ? (at[key] as string) : JSON.stringify(at[key]) })));
}

/** The flow with the named values replaced. A number stays a number when the new text is one. */
export function withValues(file: string, text: string, replace: ReadonlyMap<string, string>): string {
  const flow: unknown = JSON.parse(text);
  for (const { path, at, key } of assignments(flow)) {
    const next = replace.get(`${file}#${path}`);
    if (next === undefined) continue;
    at[key] = typeof at[key] === "number" && next.trim() && Number.isFinite(Number(next)) ? Number(next) : next;
  }
  return JSON.stringify(flow);
}
