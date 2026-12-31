// What the kit check refuses in any file of a Starter Kit (spec 0005; GLOSSARY: Starter Kit): secrets, a person's own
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
  [/\bzk_[0-9a-f]{12}_[\w-]{20,}/, "a Feed Key"],
  [/\b(?:zk_[A-Za-z0-9]{6,}_[A-Za-z0-9_-]{20,}|(?:zfr|ziffr)_[a-z]*_?[A-Za-z0-9_-]{20,})/, "a Ziffr key"],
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
const KEY_IN_QUERY = /[?&#](?:access_token|token|api_?key|key|secret|password|sig|signature|auth)=(?!\{|\$|<|%7B)[^&#]{6,}/i;

// One percent-encoded character (UTF-8), so that one broken sequence does not leave its neighbours unread.
const ENCODED = /%(?:[0-7][0-9a-f]|[cd][0-9a-f]%[89ab][0-9a-f]|e[0-9a-f](?:%[89ab][0-9a-f]){2}|f[0-7](?:%[89ab][0-9a-f]){3})/gi;
const decoded = (s: string) => s.replace(ENCODED, (c) => { try { return decodeURIComponent(c); } catch { return c; } });
// What a sender may have encoded twice (an address inside an address).
const twice = (s: string) => decoded(decoded(s));
// Where the installer or the Stack Helper puts the Ziffr address into a ready-made automation; it names no machine.
// Compared with the whole authority, so no port, login, suffix or other one-word host passes with it.
const OWN_PLACEHOLDER = "replace-with-your-ziffr-address";
// The same in the Zuora template, for the person's own Zuora address; compared and limited in the same way.
const ZUORA_PLACEHOLDER = "replace-with-your-zuora-rest-host";
// What a flow's code writes that reads like a phone number and is none: the time of an ISO stamp ("T00:00:00.0000000"),
// a date with slashes and a four-figure year (12/05/2026), and one day in milliseconds added to a call's result.
const CODE_NUMBERS = /(?<=T)(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,7})?(?![ .()/-]{0,2}\d)|(?<![\d+./])(?<![\d+][ .()/-]{1,2})(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|[12]\d|3[01])\/(?:19|20)\d\d(?![ .()/-]{0,2}\d)|(?<=\) ?)\+ ?86400000(?![ .()/-]{0,2}\d)/g;
// What closes what stands before an address, and what may then follow: the end of a literal in code or of a bracket.
const CLOSES: Record<string, string> = { "'": "'", '"': '"', "`": "`", "(": ")" };
const AFTER_CLOSE = /^(?:$|[\s;,.:+)\]}])/;
// Where an address starts, where its host part ends at the latest, and the "@" that makes what stood before it a login.
const LOGIN_MARKS = /:\/\/|\bwww\.|[/?#@]/gi;
// How many addresses deep one address inside another is still judged; a fixed depth keeps the work bounded.
const NESTED = 2;

/** What a web address carries after its host (path, query, fragment), decoded, to be judged like any text. The parts are
 * kept apart, so that the numbers of a path do not read together as a phone number. */
function carried(address: string): string {
  const at = address.search(/[/?#]/);
  if (at < 0) return "";
  return address.slice(at).split(/[/?#&=;]/).flatMap((part) => (part.includes("+") ? [twice(part), twice(part.replace(/\+/g, " "))] : [twice(part)])).join(" | ");
}

/** Where a text stands: whether it may name public web services (a flow must call them), and whether it is a listing
 * address, which is a web address by its nature. */
export type TextPlace = "words" | "flow" | "listing";

/** Whether an "@" follows the start of an address before any path, query or fragment. A program reads on over brackets,
 * quotes and spaces to the host after it ("https://example.com)@nas"), so this holds for every host, however far the
 * "@" stands. One pass, so hostile text costs no more than any other. */
function readsOnIntoLogin(text: string): boolean {
  let open = false;
  for (const [mark] of text.matchAll(LOGIN_MARKS)) {
    if (mark === "@") { if (open) return true; }
    else open = mark.length > 1;
  }
  return false;
}

/** Judges every web address in a text by its host and path, and the addresses it carries inside, to NESTED deep. */
function judgeAddresses(text: string, place: TextPlace, found: Set<string>, depth: number): void {
  // Before any test of the host: with a login, the host that was matched is not the one that is called.
  if (readsOnIntoLogin(text)) found.add("holds a web address with a user name or password in it");
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const scheme = (m[1] ?? "https").toLowerCase();
    const rest = m[2] ?? m[3];
    const authority = rest.split(/[/?#]/)[0];
    if (depth < NESTED) {
      for (const part of rest.slice(authority.length).split(/[?#&=;]/)) judgeAddresses(twice(part), place, found, depth + 1);
    }
    // The match stops at a space, bracket or quote, and a program may read on ("…ADDRESS<tab>.nas"). So the placeholder
    // with nothing after its host ends the text, or stands wrapped in quotes or brackets.
    const end = m.index + m[0].length;
    const wrapped = text[end] !== undefined && text[end] === CLOSES[text[m.index - 1]] && AFTER_CLOSE.test(text.slice(end + 1, end + 2));
    const readsOn = rest === authority && end < text.length && !wrapped;
    // A comma of the sentence after an address that ends there ("https://www.zohoapis.com, https://…") is not its host's.
    const written = rest === authority ? authority.replace(/,$/, "") : authority;
    const host = written.slice(written.lastIndexOf("@") + 1).replace(/\.$/, "").replace(/:\d*$/, "").replace(/\.$/, "");
    if (KEY_IN_QUERY.test(rest)) found.add("holds a web address with a key in it");
    // A host that is filled in when the flow runs ({{ … }}, ${…}) names nobody.
    if (!host || /[{}$<]/.test(host) || RESERVED.test(host)) continue;
    if (HOOK.test(host.toLowerCase() + rest.slice(authority.length))) found.add("holds a webhook address, which works as a password");
    else if (place === "words") found.add("holds a real web address");
    else if (place === "flow" && scheme === "https" && (written.toLowerCase() === OWN_PLACEHOLDER || written.toLowerCase() === ZUORA_PLACEHOLDER) && !readsOn) continue;
    else if (place === "flow" && (!/^(?:https?|wss)$/.test(scheme) || !/\.[a-z]{2,}$/i.test(host) || /\.(?:local|internal|lan|corp|home)$/i.test(host)))
      found.add("holds the address of a private machine or service; a flow may name only public web services");
  }
}

/** Judges one reading of a text. */
function judge(text: string, place: TextPlace, found: Set<string>): void {
  for (const [shape, what] of SECRETS) if (shape.test(text)) found.add(`holds ${what}`);
  judgeAddresses(text, place, found, 0);
  // Scheme and host are judged above; the rest of an address is checked like the words around it, on any host.
  const withoutUrls = text.replace(URL_IN_TEXT, (_, _scheme, rest?: string, www?: string) => ` | ${carried(rest ?? www ?? "")} | `);
  for (const m of withoutUrls.matchAll(EMAIL)) if (!RESERVED.test(m[1])) found.add("holds a real email address; use one at example.com");
  if ((`${text} ${withoutUrls}`.match(IPV4) ?? []).some((ip) => !NOBODY.test(ip))) found.add("holds an IP address");
  // An id of the kind n8n gives every node is digits and dashes, which would read as a phone number.
  // The phone and bank account shapes of the Marketplace's rule; addresses of mail are judged above.
  const plain = withoutUrls.replace(EMAIL, " ").replace(IPV4, " ").replace(UUID, " ");
  const rest = place === "flow" ? plain.replace(CODE_NUMBERS, " | ") : plain;
  const data = privateData(rest);
  if (data) found.add(`holds ${data}`);
  if (STREET.test(rest)) found.add("holds what looks like a street address");
}

/** Every reason to refuse a text, in words that do not repeat it. */
export function refusedIn(text: string, place: TextPlace): string[] {
  const found = new Set<string>();
  // Also what a sender may have encoded, inside an address or not (a form body, a value of its own).
  const readings = new Set([text, decoded(text), twice(text)]);
  for (const t of readings) judge(t, place, found);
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

// Our own words, quoted in messages: what joins the parts of a downloaded workflow's name (flow-name.ts).
const SEPARATOR = " · ";

/** A problem's message as it may be printed: what it quotes from the file is judged like a name. */
export function printedMessage(message: string): string {
  const out = message.replace(/“([^“”]*)”/g, (_, quoted: string) => `“${quoted === SEPARATOR ? quoted : printedName(quoted)}”`).replace(CONTROL, "");
  return out.length > 600 || refusedIn(out, "listing").length ? "is not allowed here." : out;
}
