// What the kit check refuses in any file of a Partner Kit (spec 0005; GLOSSARY: Partner Kit): secrets, a person's own
// data and real addresses. Every find is a likeness, not a proof, and the found text is never repeated in a message,
// so a secret does not end up in a build log. Pure code, no Node imports.
import { privateData } from "./private-data.js";

// Shapes of keys and tokens that providers issue, and of a password or key written into code or a setting.
const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/, "an AWS access key"],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{16,})/, "a GitHub or GitLab token"],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, "a Slack token"],
  [/\b(?:[sr]k_(?:live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9+/=]{10,})/, "a Stripe key"],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/, "an API key"],
  [/\b(?:AIza[\w-]{30,}|ya29\.[\w-]{20,})/, "a Google key"],
  [/\b(?:zfr|ziffr)_[a-z]*_?[A-Za-z0-9_-]{20,}/, "a Ziffr key"],
  [/\bpat[A-Za-z0-9]{14}\.[a-f0-9]{64}\b|\bSG\.[\w-]{16,}\.[\w-]{16,}|\b\d{8,10}:[A-Za-z0-9_-]{35}\b/, "an access token"],
  [/(?<![\w-])eyJ[\w-]{8,8192}\.eyJ[\w-]{8,}\.[\w-]{8}/, "a signed token (JWT)"],
  [/\b(?:Bearer|Basic|Token|Apikey)\s+(?=[\w.~+/=-]*\d)[\w.~+/=-]{16,}/i, "an authorization header"],
  [/(?:password|passwd|secret|token|api[_-]?key|client[_-]?secret)["'`]?\s*[:=]\s*["'`](?=[^"'`{}$<>\s]*\d)[^"'`{}$<>\s]{8,}["'`]/i, "a password or key written into the text"],
];

// Names reserved for examples (RFC 2606 and 6761): an address on one of them reaches nobody.
const RESERVED = /(?:^|\.)(?:example\.(?:com|net|org)|example|invalid|test)$/i;
const URL_IN_TEXT = /\b([a-z][a-z0-9+.-]{1,20}):\/\/([^\s"'`<>\\)\]}|]*)|\b(www\.[^\s"'`<>\\)\]}|]+)/gi;
const EMAIL = /[\p{L}\p{N}._%+-]{1,64}(?:@|\s?\(at\)\s?|\s?\[at\]\s?)([\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+)/giu;
const IPV4 = /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\w|\.\d)/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
// Addresses that name no real machine: this one, "any", and the ranges kept for documentation.
const NOBODY = /^(?:127\.|0\.0\.0\.0$|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/;
// A street and a house number, in the two ways they are usually written.
const STREET = /\b\d{1,5}[a-z]?,? (?:[A-Z][\p{L}'-]{1,40} ){1,3}(?:Street|St\.|Road|Avenue|Ave\.|Lane|Boulevard|Blvd\.|Drive|Square)(?![\p{L}])|\p{Lu}[\p{L}-]{0,60}(?:straße|strasse|str\.| Straße|weg|gasse|platz| Platz|allee| Allee) \d{1,5}[a-z]?(?![\p{L}\p{N}])/u;
// Addresses that are themselves the key: whoever has one can post to it. Matched against the host and the path.
const HOOK = /^(?:hooks\.slack\.com\/|(?:[\w-]+\.)*discord(?:app)?\.com\/api\/(?:v\d{1,3}\/)?webhooks\/|(?:[\w-]+\.)+webhook\.office\.com\/|hooks\.zapier\.com\/|[^?#]*\/webhook(?:-test)?\/)/i;
const KEY_IN_QUERY = /[?&](?:access_token|token|api_?key|key|secret|password|sig|signature|auth)=(?!\{|\$|<|%7B)[^&#]{6,}/i;

/** Where a text stands: whether it may name public web services (a flow must call them), and whether it is a listing
 * address, which is a web address by its nature. */
export type TextPlace = "words" | "flow" | "listing";

/** Every reason to refuse a text, in words that do not repeat it. */
export function refusedIn(text: string, place: TextPlace): string[] {
  const found = new Set<string>();
  for (const [shape, what] of SECRETS) if (shape.test(text)) found.add(`holds ${what}`);
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const scheme = (m[1] ?? "https").toLowerCase();
    const rest = m[2] ?? m[3];
    const authority = rest.split(/[/?#]/)[0];
    if (authority.includes("@")) found.add("holds a web address with a user name or password in it");
    const host = authority.slice(authority.lastIndexOf("@") + 1).replace(/\.$/, "").replace(/:\d*$/, "").replace(/\.$/, "");
    if (KEY_IN_QUERY.test(rest)) found.add("holds a web address with a key in it");
    // A host that is filled in when the flow runs ({{ … }}, ${…}) names nobody.
    if (!host || /[{}$<]/.test(host) || RESERVED.test(host)) continue;
    if (HOOK.test(host.toLowerCase() + rest.slice(authority.length))) found.add("holds a webhook address, which works as a password");
    else if (place === "words") found.add("holds a real web address");
    else if (place === "flow" && (!/^(?:https?|wss)$/.test(scheme) || !/\.[a-z]{2,}$/i.test(host) || /\.(?:local|internal|lan|corp|home)$/i.test(host)))
      found.add("holds the address of a private machine or service; a flow may name only public web services");
  }
  const withoutUrls = text.replace(URL_IN_TEXT, " ");
  for (const m of withoutUrls.matchAll(EMAIL)) if (!RESERVED.test(m[1])) found.add("holds a real email address; use one at example.com");
  if ((text.match(IPV4) ?? []).some((ip) => !NOBODY.test(ip))) found.add("holds an IP address");
  // An id of the kind n8n gives every node is digits and dashes, which would read as a phone number.
  // The phone and bank account shapes of the Marketplace's rule; addresses of mail are judged above.
  const rest = withoutUrls.replace(EMAIL, " ").replace(IPV4, " ").replace(UUID, " ");
  const data = privateData(rest);
  if (data) found.add(`holds ${data}`);
  if (STREET.test(rest)) found.add("holds what looks like a street address");
  return [...found];
}

// Control and formatting characters, which could rewrite what a terminal or a build log shows.
const CONTROL = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;
const HIDDEN = "(hidden)";
/** A name from a file as it may be printed: hidden when it is long, holds odd signs or reads like something refused. */
const printedName = (name: string) => (/^[\p{L}\p{N}_$ .()-]{1,80}$/u.test(name) && name !== ".." && !refusedIn(name, "words").length ? name : HIDDEN);

/** A file's name as it may be printed, each part of its path judged on its own. */
export const printedFile = (file: string) => file.split("/").map((part) => (part ? printedName(part) : part)).join("/");

/** A path within a file (as `key` of json-check writes it) as it may be printed. */
export const printedPath = (path: string) =>
  path.replace(/\["(?:\\.|[^"\\])*"\]|\[\d+\]|[^.[\]]+/g, (part) => {
    if (/^\[\d+\]$/.test(part)) return part;
    if (part[0] !== "[") return printedName(part);
    return `["${printedName(JSON.parse(part.slice(1, -1)) as string)}"]`;
  });

/** A problem's message as it may be printed: what it quotes from the file is judged like a name. */
export function printedMessage(message: string): string {
  const out = message.replace(/“([^“”]*)”/g, (_, quoted: string) => `“${printedName(quoted)}”`).replace(CONTROL, "");
  return out.length > 600 || refusedIn(out, "listing").length ? "is not allowed here." : out;
}
