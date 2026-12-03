// The pure rules of a Publisher Domain (spec 0081, ticket #1710; GLOSSARY: Publisher Domain): which names may be claimed,
// which sign-in addresses are on one, which providers give addresses to everybody, and what the DNS record looks like. No
// database and no network here, so every rule can be tested alone. A domain name arrives from a browser: it is outside input.
import { domainToASCII, domainToUnicode } from "node:url";
import { timingSafeEqual } from "node:crypto";

/** The label put before the domain, where the Owner adds the TXT record: `_ziffr-verify.acme.com`. */
export const VERIFY_LABEL = "_ziffr-verify";
/** What a TXT record's value starts with; the challenge follows: `ziffr-verify=<challenge>`. */
export const VERIFY_PREFIX = "ziffr-verify=";
/** The longest domain name DNS allows, and the longest label. */
const NAME_MAX = 253;
const LABEL_MAX = 63;

/** Names that never belong to one publisher on the public internet (private, reserved or local use). */
const INTERNAL_TLDS = new Set(["localhost", "local", "localdomain", "internal", "intranet", "lan", "home", "corp", "private", "test", "example", "invalid", "onion", "arpa", "home.arpa", "alt", "lcl", "router"]);

/** Providers that give an address to anybody: such an address proves nothing about a business, so it cannot publish. One list,
 * deliberately conservative; a name matches itself and every name below it. `yahoo.*`, `gmx.*` and the like are matched by
 * their first label (see FREE_MAIL_LABELS). */
export const FREE_MAIL_DOMAINS: readonly string[] = [
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com",
  "proton.me", "protonmail.com", "pm.me", "aol.com", "mail.com", "zoho.com", "zohomail.com", "fastmail.com", "fastmail.fm", "hey.com",
  "web.de", "t-online.de", "freenet.de", "mail.ru", "bk.ru", "inbox.ru", "list.ru", "qq.com", "163.com", "126.com", "sina.com",
  "orange.fr", "wanadoo.fr", "free.fr", "laposte.net", "libero.it", "tiscali.it", "tutanota.com", "tuta.io", "mailbox.org", "posteo.de", "duck.com",
];
/** First labels of providers that run one name per country (`yahoo.de`, `gmx.net`, `outlook.fr`, `hotmail.co.uk`, `live.nl`). */
export const FREE_MAIL_LABELS: readonly string[] = ["yahoo", "ymail", "rocketmail", "gmx", "outlook", "hotmail", "live", "yandex"];

/** Why a domain or an address was not accepted, in plain words the Owner can read. */
export class DomainRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainRefused";
  }
}

const hasScript = (s: string, re: RegExp) => re.test(s);
/** Whether one label mixes Latin letters with Cyrillic or Greek ones, which is how look-alike names are made. */
function mixesScripts(label: string): boolean {
  const latin = hasScript(label, /\p{Script=Latin}/u);
  return latin && (hasScript(label, /\p{Script=Cyrillic}/u) || hasScript(label, /\p{Script=Greek}/u));
}

/** The domain as it is compared and stored: lower case, ASCII (punycode). Throws DomainRefused for anything that is not a
 * plain public domain name: an address, a URL, an IP number, a name without a dot, an internal or reserved ending, one too
 * long, or one that mixes scripts in a label. */
export function normalizeDomain(input: unknown): string {
  const bad = () => new DomainRefused("Enter a domain name such as acme.com, without http://, a path or an @.");
  if (typeof input !== "string") throw bad();
  let text = input.trim().toLowerCase();
  if (text.endsWith(".")) text = text.slice(0, -1);
  if (text.length < 3 || text.length > NAME_MAX * 4 || /[\s/\\@:?#%[\]<>"'`*,;=&+]/.test(text) || /[\u0000-\u001f\u007f]/.test(text)) throw bad();
  if (text.split(".").some((l) => l === "" )) throw bad();
  const unicode = domainToUnicode(text);
  if (unicode.split(".").some(mixesScripts)) throw new DomainRefused("This domain mixes alphabets in one word. Enter it in plain letters.");
  const ascii = domainToASCII(text);
  // domainToASCII answers "" for a name it refuses.
  if (!ascii || ascii.length > NAME_MAX) throw bad();
  const labels = ascii.split(".");
  if (labels.length < 2) throw new DomainRefused("Enter your company's full domain name, such as acme.com.");
  for (const l of labels) {
    if (l.length < 1 || l.length > LABEL_MAX || !/^[a-z0-9-]+$/.test(l) || l.startsWith("-") || l.endsWith("-")) throw bad();
    // "ab--" is reserved for encodings; only the xn-- form is real.
    if (l.slice(2, 4) === "--" && !l.startsWith("xn--")) throw bad();
  }
  const tld = labels[labels.length - 1];
  // An IP number (1.2.3.4, 0x7f.1, a long form) has a last label of digits or hex; no real ending is all digits.
  if (/^[0-9]+$/.test(tld) || /^0x[0-9a-f]*$/.test(tld) || !/^([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld)) throw new DomainRefused("This is not a public domain name. Enter your company's, such as acme.com.");
  if (INTERNAL_TLDS.has(tld) || INTERNAL_TLDS.has(labels.slice(-2).join("."))) throw new DomainRefused("This is not a public domain name. Enter your company's, such as acme.com.");
  return ascii;
}

/** Whether a (normalised) domain is a provider that gives addresses to everybody. */
export function isFreeMailDomain(domain: string): boolean {
  const d = domain.toLowerCase();
  if (FREE_MAIL_DOMAINS.some((f) => d === f || d.endsWith(`.${f}`))) return true;
  const labels = d.split(".");
  return labels.length >= 2 && FREE_MAIL_LABELS.includes(labels[0]);
}

/** The domain of a sign-in address, normalised, or null when it is not an address with a plain domain. Only what follows the
 * last "@" counts, and it must be a whole domain: `a@b.com.evil.net` is on evil.net, never on b.com. */
export function addressDomain(address: unknown): string | null {
  if (typeof address !== "string") return null;
  const at = address.trim().lastIndexOf("@");
  if (at < 1) return null;
  try {
    return normalizeDomain(address.trim().slice(at + 1));
  } catch {
    return null;
  }
}

/** Checks that the Owner's own sign-in address is on exactly this domain (no sub-domain, no parent) and is not free mail.
 * Throws DomainRefused in plain words otherwise. */
export function assertOwnerAddressOn(domain: string, address: unknown): void {
  const own = addressDomain(address);
  if (own === null) throw new DomainRefused("Your own sign-in address is needed to claim a domain, and yours has none.");
  if (isFreeMailDomain(own)) throw new DomainRefused("You sign in with a free mail address. Sign in with an address on your company's own domain to claim it.");
  if (isFreeMailDomain(domain)) throw new DomainRefused("A free mail provider's domain cannot be claimed.");
  if (own !== domain) throw new DomainRefused(`Your own sign-in address must be on ${domain}. Sign in with an address there, or claim ${own}.`);
}

/** The DNS name the Owner puts the record on. */
export const recordName = (domain: string): string => `${VERIFY_LABEL}.${domain}`;
/** The value of the TXT record for a challenge. */
export const recordValue = (challenge: string): string => `${VERIFY_PREFIX}${challenge}`;

/** Whether any of the TXT records (each a list of chunks, as DNS hands them out) is exactly the record for this challenge.
 * The chunks of one record are joined, surrounding spaces are ignored, and the comparison does not stop at the first
 * differing character. */
export function txtProves(records: readonly (readonly string[])[], challenge: string): boolean {
  const want = Buffer.from(recordValue(challenge), "utf8");
  let found = false;
  for (const record of records.slice(0, 50)) {
    const got = Buffer.from(record.join("").trim(), "utf8");
    if (got.length === want.length && timingSafeEqual(got, want)) found = true;
  }
  return found;
}
