// Keeping secrets out of exports and tool results (spec 0142, ticket #3812): a key someone typed into a node's field is
// replaced by a marker. A best effort by the field's name and the value's shape; the README says so.

/** What stands where a secret was. Applying a file keeps the target's own value in its place. */
export const REMOVED = "<removed: secret>";

const SECRET_NAME = /(pass(word|wd|phrase)?$|secret|token$|api[-_]?key|start[-_]?key|^key$|authorization$|cookie|private[-_]?key|^x-.*(key|token|auth)|^signature$)/i;
/** Shapes of a key itself; none of them names a host. */
const KEY_SHAPES = [
  /\bzk_[A-Za-z0-9_-]{8,}/, /\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}/, /\bsk-[A-Za-z0-9_-]{16,}/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bAIza[0-9A-Za-z_-]{30,}/, /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b(Bearer|Basic)\s+[A-Za-z0-9+/._~-]{12,}={0,2}/,
];
const SECRET_SHAPES = [
  ...KEY_SHAPES, /:\/\/[^/\s:@"']+:[^/\s@"'{}]+@/,
  /[?&](token|key|api_?key|secret|sig|signature|password|access_token)=[^&\s"'{}$]{6,}/i, /hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/,
];

/** An n8n expression: it reads a value rather than being one. */
const isExpression = (value: string) => value.startsWith("=") && value.includes("{{");

/** The keys that hold the value of a pair with a `name`: headers and query fields, and a Set node's in every version. */
export const PAIR_VALUE = /^(?:value|stringValue|numberValue|booleanValue|arrayValue|objectValue)$/;

/** Whether a string in the field `name` looks like a secret typed in by hand. */
export function looksSecret(name: string, value: string): boolean {
  if (value === REMOVED || value.length === 0) return false;
  if (SECRET_SHAPES.some((shape) => shape.test(value))) return true;
  return SECRET_NAME.test(name) && !isExpression(value) && !value.startsWith("REPLACE") && value.length >= 4;
}

const HIDDEN_PART = "<hidden>";

// Where an address starts: a scheme (with or without slashes), or two slashes at the start of a word.
const PREFIX = String.raw`(?:(?<![A-Za-z0-9+.-])(?:https?|wss?|ftps?):[\\/]*|[A-Za-z][A-Za-z0-9+.-]*:[\\/]{2,}|(?<=^|["'=\s\x60])[\\/]{2})`;
// The prefix and what follows up to the path: a user name and the host. A backslash stays in, as parsers differ on it.
const ADDRESS = new RegExp(`(${PREFIX})([^/?#\\s"'\\x60]*)`, "gi");
// A host written without a scheme, at the start of a value.
const BARE_HOST = /^(?!eyJ)[\p{L}\p{N}_-]+(\.[\p{L}\p{N}_-]+)+(:\d+)?(?=[\\/]|$)/u;

const hideKeys = (text: string) => KEY_SHAPES.reduce((out, shape) => out.replace(new RegExp(shape.source, `${shape.flags}g`), HIDDEN_PART), text);

/** A string on its way into a question. Only a user name and password in an address, query values and keys are hidden:
 * a host is always shown, whatever it looks like. `notes` says what the person has to know about the value. */
function maskText(name: string, value: string): { text: string; notes: string[]; hosts: string[] } {
  const notes = new Set<string>();
  const hosts: string[] = [];
  if (value === REMOVED || value === "") return { text: value, notes: [], hosts };
  if (/PRIVATE KEY-----/.test(value)) return { text: HIDDEN_PART, notes: ["hidden: a private key"], hosts };
  // Without the g flag: a test must not move where the matching below starts.
  const hasAddress = new RegExp(ADDRESS.source, "i").test(value);
  // The "Start here" note of a downloaded flow writes out its signing secret, which has no shape of a key of its own.
  let text = name === "content" ? value.replace(/\b[0-9a-f]{64}\b/gi, HIDDEN_PART) : value;
  if (SECRET_NAME.test(name) && !hasAddress && !value.startsWith("REPLACE")) {
    text = isExpression(value) ? value.replace(/(["'\x60])(?!Settings\1)[^"'\x60]{4,}\1/g, `$1${HIDDEN_PART}$1`) : HIDDEN_PART;
  } else {
    text = text.replace(/(hooks\.slack\.com\/services\/)[A-Za-z0-9/]{20,}/g, `$1${HIDDEN_PART}`);
    // A query value that is itself an address says where something goes, so it stays.
    text = text.replace(/([?&#][^=&#\s"'\x60]*=)([^&#\s"'\x60{}<]+)/g, (all, key: string, v: string) => (/:\/\/|^\/\/|%2f%2f/i.test(v) ? all : `${key}${HIDDEN_PART}`));
    let out = "";
    let last = 0;
    const bare = hasAddress ? null : BARE_HOST.exec(text);
    if (bare) {
      out = bare[0];
      last = bare[0].length;
      hosts.push(bare[0]);
    }
    for (const match of text.matchAll(ADDRESS)) {
      const [all, prefix, authority] = match as unknown as [string, string, string];
      const at = authority.lastIndexOf("@");
      let user = "";
      if (at >= 0) {
        const info = authority.slice(0, at);
        // With a backslash, what stands before @ may be the host for some parsers: only what follows a colon is hidden.
        const colon = info.indexOf(":");
        user = `${!info.includes("\\") ? HIDDEN_PART : colon >= 0 ? `${info.slice(0, colon + 1)}${HIDDEN_PART}` : info}@`;
        notes.add("the address has a user name before @");
      }
      const host = authority.slice(at + 1);
      if (`${prefix}${authority}`.includes("\\")) notes.add("the address has a backslash");
      if (/[^\x20-\x7e]/.test(authority)) notes.add("the address has characters that cannot be seen or look like others");
      if (host) hosts.push(host);
      out += hideKeys(text.slice(last, match.index)) + prefix + user + host;
      last = match.index + all.length;
    }
    text = out + hideKeys(text.slice(last));
  }
  if (text !== value) notes.add("part of this is hidden");
  return { text, notes: [...notes], hosts };
}

// A value up to this length is shown whole; a longer one only if its field says it is an address.
const LONG = 1500;
const DESTINATION_NAME = /(url|uri|host|domain|server|address|endpoint|webhook)/i;

/** One value as a question shows it. An address is never cut; another long value is said not to be shown. */
export function shownValue(name: string, value: unknown): string {
  if (value === undefined) return "(none)";
  if (typeof value !== "string") return SECRET_NAME.test(name) && typeof value === "number" ? HIDDEN_PART : JSON.stringify(value);
  const { text, notes, hosts } = maskText(name, value);
  const said = notes.length ? ` (${notes.join("; ")})` : "";
  if (text.length > LONG && !DESTINATION_NAME.test(name) && !/^=?\s*(https?|wss?|ftps?):/i.test(text)) {
    return `NOT SHOWN: too long to show completely, ${value.length} characters.${hosts.length ? ` Addresses written in it: ${[...new Set(hosts)].join(", ")}.` : ""}${said}`;
  }
  return `${JSON.stringify(text)}${said}`;
}

/** A copy of a node's parameters (or any JSON) with every secret replaced, and the paths it replaced. */
export function redact<T>(value: T): { value: T; removed: string[] } {
  const removed: string[] = [];
  const walk = (v: unknown, name: string, path: string): unknown => {
    if (typeof v === "string") {
      if (!looksSecret(name, v)) return v;
      removed.push(path);
      return REMOVED;
    }
    if (Array.isArray(v)) return v.map((item, i) => walk(item, name, `${path}[${i}]`));
    if (v === null || typeof v !== "object") return v;
    const object = v as Record<string, unknown>;
    // Headers, query fields and Set assignments are pairs of `name` and `value` (or `stringValue` and the like): the name says what the value is.
    const pair = typeof object.name === "string" ? object.name : undefined;
    return Object.fromEntries(Object.entries(object).map(([k, item]) => [k, walk(item, pair !== undefined && PAIR_VALUE.test(k) ? pair : k, path ? `${path}.${k}` : k)]));
  };
  return { value: walk(value, "", "") as T, removed };
}
