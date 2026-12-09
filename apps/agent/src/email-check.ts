// Address checks for the Sales Agent's lead form (spec 0099, "Email checks"). Rules ported from the owner's other project (Trusted
// Codes): format, disposable domains (with parent-domain matching), free-hosting subdomains, suspicious dots, gibberish, the
// name.digits spam shape on free-mail domains, and a DNS check that the domain can receive mail. Differences: a "+" address is
// accepted (this is not an account), the disposable list is a committed file (no run-time fetch), and every accepted address is
// classified "business" or "free_mail". Gmail and the like are accepted. The visitor is never told which rule fired.
import { readFileSync } from "node:fs";
import { Resolver } from "node:dns/promises";
import { isIP } from "node:net";

/** Free-mail providers: anyone can open a mailbox there in a minute, so the name.digits shape is a spam sign there, and the lead is classified "free_mail". */
export const FREE_MAIL_DOMAINS: ReadonlySet<string> = new Set(`
  gmail.com googlemail.com yahoo.com yahoo.de yahoo.co.uk yahoo.fr yahoo.it yahoo.es yahoo.ca yahoo.com.au yahoo.co.jp 
  yahoo.com.br yahoo.in ymail.com rocketmail.com outlook.com outlook.de hotmail.com hotmail.de hotmail.co.uk hotmail.fr 
  hotmail.it live.com live.de live.co.uk live.fr msn.com icloud.com me.com mac.com aol.com gmx.de gmx.net gmx.at gmx.ch 
  gmx.com web.de t-online.de freenet.de posteo.de mail.de proton.me protonmail.com pm.me tutanota.com tuta.io zoho.com 
  mail.com yandex.com yandex.ru yandex.ua yandex.by ya.ru mail.ru inbox.ru list.ru bk.ru rambler.ru qq.com 163.com 
  126.com naver.com libero.it orange.fr wanadoo.fr laposte.net seznam.cz wp.pl o2.pl interia.pl `.split(/\s+/).filter(Boolean));

/** Free web hosts that give anyone a subdomain with mail (`carrie34@edithfun.42web.io`): refused on every subdomain, like a disposable domain. */
export const FREE_HOSTING_DOMAINS: ReadonlySet<string> = new Set([
  "42web.io", "rf.gd", "epizy.com", "infinityfreeapp.com", "free.nf", "wuaze.com", "great-site.net", "lovestoblog.com", "unaux.com",
  "kesug.com", "ezyro.com", "freecluster.eu", "byethost.com", "000webhostapp.com",
]);

/** Apple "Hide My Email" relay domains (both the old and the new one stay valid); their random local parts skip the gibberish rules. */
export const APPLE_RELAY_DOMAINS: readonly string[] = ["privaterelay.appleid.com", "private.icloud.com"];

let disposableCache: ReadonlySet<string> | undefined;
/** The committed community list (content/disposable-domains.txt, made by `pnpm build:disposable`), read once. A missing file is an error, not an empty list. */
export function disposableDomains(): ReadonlySet<string> {
  disposableCache ??= new Set(readFileSync(new URL("../content/disposable-domains.txt", import.meta.url), "utf8").split("\n").map((l) => l.trim()).filter(Boolean));
  return disposableCache;
}

/** True for a plain single address: no spaces, quotes, angle brackets or commas, one @, a dotted domain, at most 254 chars. A "+" is fine. */
export function isValidEmailFormat(email: unknown): email is string {
  if (typeof email !== "string" || email.length > 254) return false;
  return /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(email);
}

const domainOf = (email: string): string => email.slice(email.lastIndexOf("@") + 1).toLowerCase();
const localOf = (email: string): string => email.slice(0, email.lastIndexOf("@")).toLowerCase();

/** The domain and each parent with at least two labels: `a.b.42web.io` gives `a.b.42web.io`, `b.42web.io`, `42web.io`. */
function parentDomains(domain: string): string[] {
  const labels = domain.split(".");
  const out: string[] = [];
  for (let i = 0; i <= labels.length - 2; i++) out.push(labels.slice(i).join("."));
  return out;
}

/** True when the domain, or a parent of it, is on the disposable list or is a free web host. */
export function isDisposableEmail(email: string, list: ReadonlySet<string> = disposableDomains()): boolean {
  if (!email.includes("@")) return false;
  return parentDomains(domainOf(email)).some((d) => list.has(d) || FREE_HOSTING_DOMAINS.has(d));
}

/** True for an Apple relay address. */
export function isAppleRelayEmail(email: string): boolean {
  return APPLE_RELAY_DOMAINS.includes(domainOf(email));
}

/** Many dots in the local part, or mostly one- and two-letter parts (`f.ix.uh.a.fu.6.89`). */
export function hasSuspiciousDotPattern(email: string): boolean {
  if (!email.includes("@")) return false;
  const local = localOf(email);
  if ((local.match(/\./g) ?? []).length > 3) return true;
  const parts = local.split(".");
  return parts.length >= 4 && parts.filter((p) => p.length <= 2).length >= parts.length * 0.6;
}

const isYear = (digits: string): boolean => /^(19|20)[0-9]{2}$/.test(digits);

/** A name followed by four or more digits on a free-mail domain; exactly four digits forming a year 1900 to 2099 are allowed (birth years). */
export function isNameNumbersSpamPattern(email: string): boolean {
  if (!email.includes("@") || !FREE_MAIL_DOMAINS.has(domainOf(email))) return false;
  const local = localOf(email);
  const dotted = /^[a-z]+(?:\.[a-z]+)*\.([0-9]{4,})$/.exec(local);
  if (dotted && !isYear(dotted[1])) return true;
  const joined = /^[a-z]{4,}([0-9]{4,})$/.exec(local);
  return !!joined && !isYear(joined[1]);
}

/** Random-looking local parts: letter/digit bursts, almost no vowels, many digits, keyboard mash, repeats, and (free mail only) short segments ending in digits. */
export function isGibberishEmail(email: string): boolean {
  if (!email.includes("@")) return false;
  const local = localOf(email);
  const domain = domainOf(email);
  const normalized = local.replace(/\./g, "");
  if (normalized.length < 6) return false;
  // A birth year (`john.2001`, `maria1985`) or a name, a dot and one to three digits (`john.85`) is not noise for the digit rules.
  const yearOnly = /^[^0-9]+(?:19|20)[0-9]{2}$/.test(local) || /^[a-z]+(?:[.-][a-z]+)*\.[0-9]{1,3}$/.test(local);
  if (!yearOnly && /^([a-z]{1,3}[0-9]{1,3}){2,}$/i.test(normalized)) return true;
  const vowels = (normalized.match(/[aeiou]/gi) ?? []).length;
  const letters = (normalized.match(/[a-z]/gi) ?? []).length;
  if (letters >= 4 && vowels / letters < 0.2) return true;
  const digits = (normalized.match(/[0-9]/g) ?? []).length;
  if (!yearOnly && normalized.length >= 8 && digits / normalized.length > 0.5) return true;
  if ([/qwert/i, /asdf/i, /zxcv/i, /qazwsx/i, /123456/, /abcdef/i, /fghj/i, /hjkl/i, /yuiop/i].some((p) => p.test(normalized))) return true;
  if (/(.)\1{3,}/.test(normalized)) return true;
  return !yearOnly && FREE_MAIL_DOMAINS.has(domain) && /^[a-z]{1,3}[a-z0-9]{1,3}[a-z]{1,3}[0-9]+$/i.test(normalized);
}

/** Dots, gibberish or name.digits spam. */
export function isSuspiciousEmailPattern(email: string): boolean {
  return hasSuspiciousDotPattern(email) || isGibberishEmail(email) || isNameNumbersSpamPattern(email);
}

/** The part of Node's DNS resolver the check uses, so tests pass a stub and never touch the network. */
export interface MxResolver {
  resolveMx(domain: string): Promise<Array<{ exchange: string; priority: number }>>;
  resolve4(domain: string): Promise<string[]>;
  resolve6(domain: string): Promise<string[]>;
}

/** The DNS timeout of the mail-domain check, in milliseconds. */
export const MX_TIMEOUT_MS = 2000;

/** Public name servers the check asks, never the container's own resolver: an internal name (Docker, Tailscale, a corporate zone) must not be answerable from here. */
export const DEFAULT_DNS_SERVERS = ["1.1.1.1", "8.8.8.8"];

/** The servers to use: `DNS_SERVERS` (comma-separated IPs) when set and valid, else the public defaults. */
export function dnsServers(env: Record<string, string | undefined> = process.env): string[] {
  const list = (env.DNS_SERVERS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return list.length && list.every((x) => isIP(x) !== 0) ? list : DEFAULT_DNS_SERVERS;
}

const INTERNAL_SUFFIXES = ["localhost", "local", "internal", "lan", "corp", "home", "home.arpa", "arpa", "svc", "cluster.local", "intranet", "private", "ts.net", "test", "invalid", "example"];

/** True only for a name that can be a public mail domain: dotted, not an IP literal, valid labels, no internal or reserved suffix. Checked before any lookup. */
export function isPublicMailDomain(domain: string): boolean {
  const d = domain.toLowerCase().replace(/\.$/, "");
  if (!d.includes(".") || isIP(d) !== 0 || /^[\d.]+$/.test(d) || /[[\]:]/.test(d)) return false;
  if (!d.split(".").every((l) => /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/.test(l))) return false;
  if (/^\d+$/.test(d.slice(d.lastIndexOf(".") + 1))) return false;
  return !INTERNAL_SUFFIXES.some((s) => d === s || d.endsWith(`.${s}`));
}

/** The real resolver: public servers only, one try, two seconds. */
export function publicResolver(servers: string[] = dnsServers()): MxResolver {
  const r = new Resolver({ timeout: MX_TIMEOUT_MS, tries: 1 });
  r.setServers(servers);
  return { resolveMx: (d) => r.resolveMx(d), resolve4: (d) => r.resolve4(d), resolve6: (d) => r.resolve6(d) };
}

type Lookup = "records" | "none" | "unknown";
const NO_RECORDS = new Set(["ENOTFOUND", "ENODATA"]);

async function lookup<T>(run: () => Promise<T[]>, timeoutMs: number): Promise<{ state: Lookup; rows: T[] }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const rows = await Promise.race([run(), new Promise<never>((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), timeoutMs); })]);
    return { state: rows.length ? "records" : "none", rows };
  } catch (e) {
    return { state: NO_RECORDS.has((e as { code?: string }).code ?? "") ? "none" : "unknown", rows: [] };
  } finally { clearTimeout(timer); }
}

/** Whether a domain can receive mail: an MX record, else an A or AAAA record. "unknown" means the lookup itself failed (timeout, server error). A "null MX" (RFC 7505) means no mail. */
export async function mailDomainState(domain: string, resolver: MxResolver, timeoutMs = MX_TIMEOUT_MS): Promise<"ok" | "none" | "unknown"> {
  const mx = await lookup(() => resolver.resolveMx(domain), timeoutMs);
  if (mx.state === "records") return mx.rows.every((m) => m.exchange === "" || m.exchange === ".") ? "none" : "ok";
  if (mx.state === "unknown") return "unknown";
  const [a, aaaa] = await Promise.all([lookup(() => resolver.resolve4(domain), timeoutMs), lookup(() => resolver.resolve6(domain), timeoutMs)]);
  if (a.state === "records" || aaaa.state === "records") return "ok";
  return a.state === "unknown" || aaaa.state === "unknown" ? "unknown" : "none";
}

/** The result of checking one address. `rule` names what fired, for tests and the owner's logs; it is never sent to the visitor. */
export type EmailCheck =
  | { ok: true; kind: "business" | "free_mail"; mxChecked: 0 | 1 }
  | { ok: false; error: "invalid_email"; rule: string };

/** Checks an address (already trimmed): format, disposable, suspicious patterns, then DNS. A DNS timeout or error accepts the address with `mxChecked` 0. */
export async function checkEmail(email: unknown, opts: { resolver?: MxResolver; disposable?: ReadonlySet<string> } = {}): Promise<EmailCheck> {
  if (!isValidEmailFormat(email)) return { ok: false, error: "invalid_email", rule: "format" };
  if (isDisposableEmail(email, opts.disposable)) return { ok: false, error: "invalid_email", rule: "disposable" };
  if (!isAppleRelayEmail(email) && isSuspiciousEmailPattern(email)) return { ok: false, error: "invalid_email", rule: "suspicious" };
  // The same public answer for an internal name and for a domain with no mail: the visitor cannot tell what exists inside our network.
  if (!isPublicMailDomain(domainOf(email))) return { ok: false, error: "invalid_email", rule: "internal_name" };
  const state = await mailDomainState(domainOf(email), opts.resolver ?? publicResolver());
  if (state === "none") return { ok: false, error: "invalid_email", rule: "dns" };
  return { ok: true, kind: FREE_MAIL_DOMAINS.has(domainOf(email)) ? "free_mail" : "business", mxChecked: state === "ok" ? 1 : 0 };
}
