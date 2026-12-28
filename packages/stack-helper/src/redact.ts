// Keeping secrets out of exports and tool results (spec 0142, ticket #3812): a key someone typed into a node's field is
// replaced by a marker. A best effort by the field's name and the value's shape; the README says so.

/** What stands where a secret was. Applying a file keeps the target's own value in its place. */
export const REMOVED = "<removed: secret>";

const SECRET_NAME = /(pass(word|wd|phrase)?$|secret|token$|api[-_]?key|^key$|authorization$|cookie|private[-_]?key|^x-.*(key|token|auth)|^signature$)/i;
const SECRET_SHAPES = [
  /\bzk_[A-Za-z0-9_-]{8,}/, /\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}/, /\bsk-[A-Za-z0-9_-]{16,}/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bAIza[0-9A-Za-z_-]{30,}/, /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\b(Bearer|Basic)\s+[A-Za-z0-9+/._~-]{12,}={0,2}/, /:\/\/[^/\s:@"']+:[^/\s@"'{}]+@/,
  /[?&](token|key|api_?key|secret|sig|signature|password|access_token)=[^&\s"'{}$]{6,}/i, /hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/,
];

/** An n8n expression: it reads a value rather than being one. */
const isExpression = (value: string) => value.startsWith("=") && value.includes("{{");

/** Whether a string in the field `name` looks like a secret typed in by hand. */
export function looksSecret(name: string, value: string): boolean {
  if (value === REMOVED || value.length === 0) return false;
  if (SECRET_SHAPES.some((shape) => shape.test(value))) return true;
  return SECRET_NAME.test(name) && !isExpression(value) && !value.startsWith("REPLACE") && value.length >= 4;
}

/** Text on its way to a person or an assistant (an expression, a difference): user names in addresses, known secret
 * shapes and quoted pieces that may be a key are hidden. Stricter than what an export does, as nothing is written back. */
export function redactText(text: string): string {
  if (/PRIVATE KEY-----/.test(text)) return REMOVED;
  let out = text.replace(/:\/\/[^/\s"'`?#]*@/g, "://");
  for (const shape of SECRET_SHAPES) out = out.replace(new RegExp(shape.source, `${shape.flags}g`), REMOVED);
  return out.replace(/(?<!\$\(\s*)(["'`])(?!Settings\1)((?:(?!:\/\/)[^"'`\s]){8,})\1/g, `$1${REMOVED}$1`);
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
    // Headers, query fields and Set assignments are pairs of `name` and `value`: the name says what the value is.
    const pair = typeof object.name === "string" && "value" in object ? object.name : undefined;
    return Object.fromEntries(Object.entries(object).map(([k, item]) => [k, walk(item, k === "value" && pair !== undefined ? pair : k, path ? `${path}.${k}` : k)]));
  };
  return { value: walk(value, "", "") as T, removed };
}
