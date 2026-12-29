// The Marketplace connection (spec 0030, GLOSSARY: Marketplace, Pack, Installation Settings): Ziffr's server, never a
// browser, asks the Marketplace for lists of Packs, a Pack's page, a version's file, and which installed Packs have
// newer versions. On unless an Installation Admin or the server
// switches it off (ZIFFR_MARKETPLACE).
// Security: what goes out is only what is asked for (a search's words and the filters and Pack Tag a person chose, a
// Pack's id and version), the Installation's list of installed Packs (never by Workspace) and Ziffr's version; never a Workspace's name, id or data, nor a person. After an install
// or a favourite one anonymous Signal goes out too (kit-signals.ts, spec 0141), and a Starter Kit's Comments are read
// from here, held to a size and a shape and shown as plain words. The
// address is https, never inside this server's own network (unless ZIFFR_ALLOW_PRIVATE_MARKETPLACE=1), the connection
// goes to the address that was checked, redirects are not followed, and every answer is held to a size, a time and a
// shape before it is used. A Pack's file must come with a Signed Statement about exactly that file by a key this Ziffr
// trusts and has not seen revoked (spec 0059; @ziffr/pack/marketplace), and is then checked in full like any Pack: the
// signature says where a file came from, the checks are the protection. A Pack counts as withdrawn, or as restored,
// only by such a statement too; of two, the one with the higher sequence, so leaving one out changes nothing. A
// statement of a key revoked since is not believed. A listing is not signed: it only says what to show, and of what it
// says beyond the basics (spec 0072) whatever is unknown or malformed is dropped. Nothing of a file is kept between a
// preview and an install: it is fetched and its signature checked each time, and the guided set-up (pack-start.ts)
// installs the very bytes it just verified, only when their mark is the one the person looked at.
import { marketplaceSetUpFinished } from "./marketplace-set-up";
import { checkMarketplaceAnswer, checkRevocation, marketplaceCommentsPath, type MarketplaceComments, type MarketplaceReply, checkWithdrawal, isWholeText, listedExtras, MARKETPLACE_FILTERS, marketplaceKeyId, marketplaceSearchPath, marketplaceReportPath, marketplaceVersionPath, MARKETPLACE_CONTRACT, MARKETPLACE_SCHEMAS, STATUS_PATH, verifyPackStatement, type MarketplaceKeys, type MarketplaceListing as PackListing, type PackWithdrawal, type Revocation, type SignedText, type StatementRefusal } from "@ziffr/pack/marketplace";
import { knownAudience } from "@ziffr/pack/audience";
import { isPackTag } from "@ziffr/pack/pack-tag";
import { createHash } from "node:crypto";
import { TOPICS } from "./first-steps-screens";
import { HAND_OVER_PATH } from "@ziffr/pack/marketplace-publish";
import { checkCarriedFlows } from "@ziffr/pack/carried-flows";
import { shownFlows, storedFlows, type ShownFlow, type StoredFlow } from "./kit-flow-files";
import { assertFlowsAccepted, keepPackFlows } from "./pack-flows";
import { db } from "./db";
import { Forbidden, Refused, type Actor } from "./actor";
import { settingsInEffect, settingsInEffectStrict } from "./settings-in-effect";
import { checkSchema } from "./json-check";
import { checkPack, checkSolutionOrPack, PACK_LIMITS, versionBelow, type Pack } from "./pack";
import { assertManages, installPack, previewOfChecked, previewPack, type PackOrigin, type PackPreview, type PackRead, type LooksReport } from "./packs";
import { readPackUpdate, updatePack, type UpdatePlan } from "./pack-updates";
import { PACK_ZIFFR_VERSION } from "./ziffr-version";
import { DEFAULT_TRIAL_DAYS } from "@ziffr/pack/pack-solutions";
import { priceText, shownTerms, type ShownTerms } from "./kit-lock";
import { sendPartnerLead } from "./partner-lead";
import { installSolution, isSolutionFile, previewSolution, type SolutionChoices, type SolutionPreview } from "./solutions";
import { privateMailHost } from "./mail-hosts";
import { rememberListed } from "./marketplace-listed";
import { rankPacks, suggestedPacks, type Reason } from "./pack-ranking";
import { rankAnswers } from "./pack-suggestions";
import { outboundRequest, outboundTls, type OutboundAnswer } from "./outbound-request";
import { heldBack } from "./practice";
import { showcaseOnly } from "./showcase-switch";
import { signalKit } from "./kit-signals";
import { noteMarketplaceAnswer } from "./marketplace-state";
import { assertMayHavePack, bundledPacks, INSTALLATION_ADMIN_PACK } from "./included-packs";
import { isInstallationAdmin } from "./installation-admins";

/** Ziffr's own Marketplace, where the connection goes unless the Installation names another. */
export const MARKETPLACE_DEFAULT_URL = "https://marketplace.ziffr.net";

/** A Marketplace Key's part (GLOSSARY: Marketplace Key): the signing key signs statements; the reserve key revokes it. */
export type MarketplaceKeyPart = "signing" | "reserve";

/** The Marketplace's public keys this Ziffr ships, each as base64 of the raw 32-byte Ed25519 key with its part.
 * These are Ziffr's own (spec 0059); only the public halves are here. A release replaces them after an incident. The
 * server may add its own with ZIFFR_MARKETPLACE_PUBLIC_KEY, a self-hoster running their own Marketplace. Never set from a page. */
export const MARKETPLACE_PUBLIC_KEYS: readonly { part: MarketplaceKeyPart; key: string }[] = [
  { part: "signing", key: "mBgt/kid3Q5RnPkG9munuLbanCJYk1fZQ/emb6qOWQQ=" },
  { part: "reserve", key: "c5t/6nMP2VCnQHQNWLJp9RDCr9UqoBj9BBraSpJzxBA=" },
];

/** How long one request to the Marketplace may take; every other limit is the contract's (MARKETPLACE_CONTRACT). */
export const MARKETPLACE_TIMEOUT_MS = 10_000;

/** How often the Installation asks for newer versions. */
const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;

/** The connection as the settings make it: on or off, and where to, or why it cannot be made. */
export type MarketplaceConfig = { on: boolean; url: URL | null; problem: string | null };

/** Why an address cannot be the Marketplace's, or null: https, a host name or a public address, no user, no query. */
export function marketplaceUrlProblem(raw: string, env: Record<string, string | undefined> = process.env): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return "The Marketplace address is not an address."; }
  if (u.protocol !== "https:") return "The Marketplace address starts with https://.";
  if (u.username || u.password || u.search || u.hash) return "The Marketplace address has no user, password, ?query or #part.";
  if (privateMailHost(u.hostname) && env.ZIFFR_ALLOW_PRIVATE_MARKETPLACE !== "1") return "The Marketplace address is inside this server's own network.";
  return null;
}

/** What is said of a ZIFFR_MARKETPLACE value that is neither a yes nor a no; the connection is then off. */
export const MARKETPLACE_NOT_UNDERSTOOD = "ZIFFR_MARKETPLACE is not understood, so the connection is off. Write on or off.";

/** The connection as configured (spec 0070): on where ZIFFR_MARKETPLACE is unset, empty, on, 1, true or yes, off for
 * anything else (a mistyped off must not connect), and always off on a Showcase-only Installation; to ZIFFR_MARKETPLACE_URL or Ziffr's own. */
export function marketplaceConfig(settings: Record<string, string | undefined>): MarketplaceConfig {
  // A Showcase-only Installation calls nobody (spec 0101): off, so no screen offers a connection whose every request is refused.
  if (showcaseOnly()) return { on: false, url: null, problem: null };
  const value = (settings.ZIFFR_MARKETPLACE ?? "").trim();
  if (value && !/^(on|1|true|yes)$/i.test(value)) return { on: false, url: null, problem: /^(off|0|false|no)$/i.test(value) ? null : MARKETPLACE_NOT_UNDERSTOOD };
  const raw = (settings.ZIFFR_MARKETPLACE_URL ?? "").trim() || MARKETPLACE_DEFAULT_URL;
  const problem = marketplaceUrlProblem(raw, settings);
  return problem ? { on: true, url: null, problem } : { on: true, url: new URL(raw.endsWith("/") ? raw : `${raw}/`), problem: null };
}

/** What one request gives back: its status and its body, cut at the limit given. */
type Answer = OutboundAnswer;

/** Certificates to trust besides the system's, for a test's own TLS server; never set by the app. */
export const marketplaceTls = outboundTls;

/** How a request is made; tests put a stub in, which records what would go out. */
export const marketplaceTransport = {
  /** Sends one request to an https address the core checked, and reads at most `maxBytes` of the answer. No redirect is
   * followed and the whole request ends within MARKETPLACE_TIMEOUT_MS (the shared rules: outbound-request.ts). */
  request: (url: URL, init: { method: "GET" | "POST"; body?: string; maxBytes: number; env: Record<string, string | undefined>; deadlineMs?: number; bare?: boolean; binary?: boolean }): Promise<Answer> => {
    // Tests and CI never reach Ziffr's own Marketplace (spec 0070): a test that wants an answer puts a stub here.
    if ((process.env.VITEST || process.env.CI) && url.hostname === new URL(MARKETPLACE_DEFAULT_URL).hostname) return Promise.reject(new Error("A test or CI run tried to reach the real Marketplace."));
    return outboundRequest(url, {
      method: init.method, body: init.body, maxBytes: init.maxBytes, deadlineMs: Math.min(init.deadlineMs ?? MARKETPLACE_TIMEOUT_MS, MARKETPLACE_TIMEOUT_MS),
      // A Signal (`bare`) says nothing but its two fields: no version and no header of its own beyond the body's type.
      bare: init.bare, binary: init.binary, headers: { ...(init.bare ? {} : { accept: "application/json" }), ...(init.body ? { "content-type": "application/json" } : {}) },
      allowPrivate: init.env.ZIFFR_ALLOW_PRIVATE_MARKETPLACE === "1",
    });
  },
};

/** What a screen says while the connection is off (spec 0070); never "check back later". */
export const MARKETPLACE_OFF_WORDS = "The Marketplace connection is off on this Ziffr. You can add a Starter Kit from a file.";

/** Thrown when the Marketplace is off, cannot be reached, or answers what Ziffr does not take; its words are for people. */
export class MarketplaceUnavailable extends Error {
  constructor(message = "The Marketplace is not reachable at the moment. Please check back later.") {
    super(message);
    this.name = "MarketplaceUnavailable";
  }
}

/** The settings as chosen. When the stored ones cannot be read, an Admin's "off" is unknown, so the connection counts
 * as off rather than falling back to the default, which is on. For what is shown; what sends uses marketplaceSettings. */
export async function marketplaceChoice(): Promise<Record<string, string | undefined>> {
  try {
    return await settingsInEffectStrict();
  } catch {
    return { ...process.env, ZIFFR_MARKETPLACE: "off" };
  }
}

/** The settings every request to the Marketplace, and every address a browser is sent to there, is decided by: the
 * choice, and off until set-up is finished (spec 0070: nothing at all is sent before). */
export async function marketplaceSettings(): Promise<Record<string, string | undefined>> {
  const chosen = await marketplaceChoice();
  if (!marketplaceConfig(chosen).on || (await marketplaceSetUpFinished())) return chosen;
  return { ...chosen, ZIFFR_MARKETPLACE: "off" };
}

/** The connection in effect, or MarketplaceUnavailable when it is off or its address is refused. */
async function connection(): Promise<{ url: URL; env: Record<string, string | undefined> }> {
  const env = await marketplaceSettings();
  const c = marketplaceConfig(env);
  if (!c.on) throw new MarketplaceUnavailable(MARKETPLACE_OFF_WORDS);
  if (!c.url) throw new MarketplaceUnavailable(`The Marketplace connection is not set up: ${c.problem}`);
  return { url: c.url, env };
}

/** Asks the Marketplace one thing and reads its JSON answer, refused when it is not 200, too big, slow or not JSON. */
async function ask(path: string, init: { method?: "GET" | "POST"; body?: unknown; maxBytes?: number; deadlineMs?: number } = {}): Promise<unknown> {
  const { url, env } = await connection();
  const target = new URL(path, url);
  let answer: Answer;
  try {
    answer = await marketplaceTransport.request(target, { method: init.method ?? "GET", body: init.body === undefined ? undefined : JSON.stringify(init.body), maxBytes: init.maxBytes ?? MARKETPLACE_CONTRACT.listBytes, env, deadlineMs: init.deadlineMs });
  } catch {
    await noteMarketplaceAnswer("It could not be reached.");
    throw new MarketplaceUnavailable();
  }
  if (answer.tooBig) throw new MarketplaceUnavailable("The Marketplace answered with more than Ziffr takes.");
  if (answer.status === 404) throw new MarketplaceUnavailable("The Marketplace does not offer that Starter Kit or version (any more): it may have been withdrawn. Nothing was installed.");
  if (answer.status !== 200) throw new MarketplaceUnavailable();
  await noteMarketplaceAnswer(answer.status === 200 ? null : `It answered ${answer.status}.`);
  try {
    return JSON.parse(answer.body);
  } catch {
    throw new MarketplaceUnavailable("The Marketplace answered something Ziffr cannot read.");
  }
}

// The contract's own schemas, so Ziffr holds an answer to exactly what a service is checked against.
const LISTING = MARKETPLACE_SCHEMAS.packs.properties!.packs.items!;
// What spec 0072 added is read on its own, so that one part a reader does not take never hides the Pack.
const ADDED = ["description", "audience", "tags", "firstSteps", "topics", "featured", "price", "priceDescription", "trialDays", "contains", "worksWith", "flows", "partner", "published", "installs", "favourites", "ratingCount", "ratingAverage", "commentCount", "icon", "screenshots"];
const BASE_LISTING = { ...LISTING, properties: Object.fromEntries(Object.entries(LISTING.properties!).filter(([name]) => !ADDED.includes(name))) };
const NAMED_VERSION = MARKETPLACE_SCHEMAS.updates.properties!.updates.items!;

/** A listing as Ziffr shows it: a priced one with its price in words. */
export type MarketplaceListing = PackListing & { priceText?: string };

/** The filters and the Pack Tag a person chose for a search, and whether only First Steps' ready-made sets are asked. */
export type MarketplaceFilters = { function?: string; industry?: string; size?: string; customer?: string; tag?: string; firstSteps?: boolean };

/** A listing kept only when every basic field passes, and only what Ziffr knows of it: the Marketplace's words are
 * untrusted. Unknown audience keys, topics and sizes of screen, malformed tags, a malformed description and a malformed featured
 * place are left out. */
const listing = (x: unknown): MarketplaceListing | null => {
  if (checkSchema(BASE_LISTING, x).length) return null;
  const o = x as MarketplaceListing;
  const { topics, ...extras } = listedExtras(x);
  const known = topics?.filter((t) => (TOPICS as readonly string[]).includes(t));
  return { id: o.id, name: o.name, summary: o.summary, author: o.author, license: o.license, version: o.version, ...(o.newCreator === true ? { newCreator: true } : {}), ...extras, ...(known?.length ? { topics: known } : {}), ...offered(x as Record<string, unknown>) };
};

// What a partner asks, each part read on its own: a price Ziffr cannot read leaves the Pack listed without one (its
// Preview still says the price of the file), and the words are cut to what a line can show.
function offered(o: Record<string, unknown>) {
  const read = (name: "price" | "priceDescription" | "trialDays") => (o[name] !== undefined && !checkSchema(LISTING.properties![name], o[name]).length ? o[name] : undefined);
  const price = read("price") as MarketplaceListing["price"];
  if (!price) return {};
  return { price, priceText: priceText(price)!, ...(read("priceDescription") ? { priceDescription: read("priceDescription") as string } : {}), trialDays: (read("trialDays") as number | undefined) ?? DEFAULT_TRIAL_DAYS };
}

/** No more Featured Packs than the contract allows, those with the first ranks: the others are shown as any Pack. */
function holdFeatured(listings: MarketplaceListing[]): MarketplaceListing[] {
  const featured = new Set(listings.filter((l) => l.featured).sort((a, b) => a.featured!.rank - b.featured!.rank).slice(0, MARKETPLACE_CONTRACT.featured));
  return listings.map((l) => {
    if (!l.featured || featured.has(l)) return l;
    const rest = { ...l };
    delete rest.featured;
    return rest;
  });
}

/** The parameters of a search from what a browser sent: only values Ziffr knows go out. */
function chosen(filters: unknown): MarketplaceFilters {
  const given = (filters && typeof filters === "object" ? filters : {}) as Record<string, unknown>;
  const known = Object.entries(MARKETPLACE_FILTERS).flatMap(([name, part]) => {
    const value = knownAudience({ [part]: [given[name]] })?.[part]?.[0];
    return value ? [[name, value] as const] : [];
  });
  return { ...Object.fromEntries(known), ...(isPackTag(given.tag) ? { tag: given.tag } : {}), ...(given.firstSteps === true ? { firstSteps: true } : {}) };
}

/** A paid license is offered only with a price a partner asks (spec 0006): Ziffr shows it and charges nothing. */
const installable = (l: MarketplaceListing) => l.license !== "Ziffr-Pack-1.0" || Boolean(l.price);

/** Where a Pack's hand-over form is posted (spec 0073), or null while the connection is off or its address refused. The
 * person's browser posts it, never this server. */
export async function marketplaceHandOverAddress(): Promise<URL | null> {
  const c = marketplaceConfig(await marketplaceSettings());
  return c.on && c.url ? new URL(HAND_OVER_PATH, c.url) : null;
}

/** Asks the Marketplace what became of a hand-over and answers its text, not yet checked; null when it does not know the
 * Status Key. The Status Key goes in the request's body, to the Marketplace's status address and nowhere else; nothing
 * else is sent. Asked by pack-draft-publish only, which says who may. */
export async function marketplaceHandOverStatus(statusKey: string): Promise<string | null> {
  const { url, env } = await connection();
  let answer: Answer;
  try {
    answer = await marketplaceTransport.request(new URL(STATUS_PATH, url), { method: "POST", body: JSON.stringify({ statusKey }), maxBytes: MARKETPLACE_CONTRACT.statusBytes, env });
  } catch {
    throw new MarketplaceUnavailable();
  }
  if (answer.tooBig) throw new MarketplaceUnavailable("The Marketplace answered with more than Ziffr takes.");
  if (answer.status === 404) return null;
  if (answer.status !== 200) throw new MarketplaceUnavailable();
  return answer.body;
}

/** A Starter Kit's Comments as a kit's page shows them: every string is a stranger's, to be shown as text and nothing
 * else. `writeAt` is kept only when it is under the Marketplace's own address. `unreachable` says the Marketplace gave
 * no answer Ziffr takes; `none` that it offers no Comments for this kit (an older service, or no longer listed). */
export type KitComments =
  | { state: "shown"; comments: MarketplaceComments["comments"]; total: number; more: boolean; writeAt: string | null }
  | { state: "none" } | { state: "unreachable" };

// Control characters other than a line break, and the marks that turn the reading direction, could make words read as
// something they are not.
const plain = (text: string) => text.replace(/(?!\n)[\p{Cc}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu, "");
const shownComment = ({ id, name, byAuthor, at, text }: MarketplaceReply): MarketplaceReply => ({ id, name: plain(name).replace(/\n/g, " "), byAuthor, at, text: plain(text) });

// Where to write a Comment, only when it is a page of the Marketplace itself.
function writeAddress(marketplace: URL, writeAt: string): string | null {
  if (!URL.canParse(writeAt)) return null;
  const at = new URL(writeAt);
  return !at.username && !at.password && at.href.startsWith(marketplace.href) ? at.href : null;
}

/** One page of the Comments on a listed Starter Kit, 20 newest first with their Replies (Owners and Admins, who see the
 * kit's page). Sent: the kit's id and the page number only. Nothing is stored. */
export async function kitComments(actor: Actor, packId: string, page = 1): Promise<KitComments> {
  assertManages(actor);
  await assertMayHavePack(actor, packId);
  const path = typeof packId === "string" && packId.length <= 100 ? marketplaceCommentsPath(packId, page) : null;
  if (!path) return { state: "none" };
  try {
    const { url, env } = await connection();
    const answer = await marketplaceTransport.request(new URL(path, url), { method: "GET", maxBytes: MARKETPLACE_CONTRACT.commentsBytes, env, deadlineMs: MARKETPLACE_LIST_TIMEOUT_MS });
    if (answer.status === 404) return { state: "none" };
    if (answer.status !== 200 || answer.tooBig) return { state: "unreachable" };
    const read = checkMarketplaceAnswer<MarketplaceComments>("comments", answer.body);
    if (!read.ok) return { state: "unreachable" };
    const { comments, total, more, writeAt } = read.value;
    return { state: "shown", comments: comments.map((c) => ({ ...shownComment(c), replies: c.replies.map(shownComment) })), total, more, writeAt: writeAddress(url, writeAt) };
  } catch {
    return { state: "unreachable" };
  }
}

/** The search words as they go out: single spaces, cut to the contract's length. */
function words(query: unknown): string {
  // Cut by characters, so that none is cut in half.
  return [...String(query ?? "").slice(0, 4 * MARKETPLACE_CONTRACT.query).replace(/\s+/g, " ").trim()].slice(0, MARKETPLACE_CONTRACT.query).join("");
}

/** One search of the Marketplace: the Packs of its answer that Ziffr takes, and whether the answer was full. */
async function searchList(actor: Actor, query: string, filters: unknown, deadlineMs?: number): Promise<{ packs: MarketplaceListing[]; full: boolean }> {
  assertManages(actor);
  const q = words(query);
  const { url } = await connection();
  const answer = await ask(marketplaceSearchPath({ q, ziffr: PACK_ZIFFR_VERSION, ...chosen(filters) }), { deadlineMs }) as { packs?: unknown } | null;
  const all = Array.isArray(answer?.packs) ? answer.packs : [];
  const found = holdFeatured(all.slice(0, MARKETPLACE_CONTRACT.results).map(listing).filter((l): l is MarketplaceListing => !!l && installable(l)));
  // Only what is listed here may be fetched for a card's picture (marketplace-drawings.ts).
  rememberListed(url.href, found);
  // Counted before any listing is left out: a full answer may have been cut, whatever Ziffr takes of it.
  // The kit about the Installation is listed for its Admins only, wherever it is listed.
  const admin = found.some((p) => p.id === INSTALLATION_ADMIN_PACK) && await isInstallationAdmin(actor);
  return { packs: found.filter((p) => admin || p.id !== INSTALLATION_ADMIN_PACK), full: all.length >= MARKETPLACE_CONTRACT.results };
}

/** Searches the Marketplace for Packs (Owners and Admins), the newest ones when no word is given, in the order it
 * answers. All that is sent is the search words, the filters and Pack Tag chosen, and Ziffr's version, so that each Pack
 * is named in a version this Ziffr can read; nothing of the Workspace. */
export async function searchMarketplace(actor: Actor, query: string, filters?: MarketplaceFilters): Promise<MarketplaceListing[]> {
  return (await searchList(actor, query, filters)).packs;
}

/** How long a person waits for a list on the Packs page before the Marketplace is shown as not reachable. */
export const MARKETPLACE_LIST_TIMEOUT_MS = 4_000;

/** What Find a Pack shows for one question: the Packs listed, whether the answer was full (there may be more), and, for
 * the list without a search, which of them fit this Workspace best, and `lines`, the short sentence this Ziffr ships for
 * those of its own Packs, by id; or that the Marketplace gave no answer Ziffr takes. */
export type FoundPacks =
  | { reachable: true; packs: MarketplaceListing[]; full: boolean; suggested: { id: string; because: Reason[] }[]; lines?: Record<string, string> }
  | { reachable: false };

/** Finds Packs for the Packs page (Owners and Admins): `searchMarketplace` with a short time limit, and an unreachable
 * Marketplace as an answer rather than an error. Without a search word, filter or tag it also names up to three listed
 * Packs the Workspace does not have that fit it, ranked here (spec 0052): what the ranking reads is never part of the
 * request, and only Pack ids, the matched parts and words of the bundled Pack files are returned. */
export async function findPacks(actor: Actor, query: string, filters?: MarketplaceFilters): Promise<FoundPacks> {
  let list: Awaited<ReturnType<typeof searchList>>;
  try {
    list = await searchList(actor, query, filters, MARKETPLACE_LIST_TIMEOUT_MS);
  } catch (e) {
    if (e instanceof MarketplaceUnavailable) return { reachable: false };
    throw e;
  }
  const plain = !words(query) && !Object.keys(chosen(filters)).length;
  return { reachable: true, ...list, suggested: plain && list.packs.length ? await suggestedAmong(actor, list.packs) : [], lines: shippedLines(list.packs) };
}

/** The bundled sentence of each listed Pack of Ziffr's own, read from the files this Ziffr ships: nothing is fetched. A
 * Pack of anyone else keeps its own words, whatever it is called. */
function shippedLines(packs: MarketplaceListing[]): Record<string, string> {
  return Object.fromEntries(packs.flatMap(({ id }) => {
    const line = id.startsWith("ziffr/") ? bundledPacks().get(id)?.pack.setUp?.line : undefined;
    return line ? [[id, line] as const] : [];
  }));
}

/** The listed Packs to suggest: the first three with a match, of those the Workspace does not have, equal matches in the
 * list's order. A listing's audience is untrusted: all it can do is move that Pack up here. */
async function suggestedAmong(actor: Actor, packs: MarketplaceListing[]): Promise<{ id: string; because: Reason[] }[]> {
  const [answers, { data }] = await Promise.all([rankAnswers(actor), db().from("pack_installs").select("pack_id").eq("workspace_id", actor.workspaceId)]);
  const have = new Set((data ?? []).map((r) => String(r.pack_id)));
  const open = packs.filter((l) => !have.has(l.id));
  return suggestedPacks(rankPacks(answers, open, open.map((l) => l.id))).map(({ id, because }) => ({ id, because }));
}

/** The keys this Ziffr trusts, by part: the ones it ships, and the server's own (ZIFFR_MARKETPLACE_PUBLIC_KEY,
 * comma-separated: a key alone or after `signing:` is a signing key, after `reserve:` a reserve key), never a page's. */
export function trustedKeys(env: Record<string, string | undefined>): MarketplaceKeys {
  const own = String(env.ZIFFR_MARKETPLACE_PUBLIC_KEY ?? "").split(",").map((k) => k.trim()).filter(Boolean).map((entry) => {
    const [, part, key] = /^(?:(signing|reserve):)?([\s\S]*)$/.exec(entry)!;
    return { part: (part ?? "signing") as MarketplaceKeyPart, key: key.trim() };
  });
  const all = [...MARKETPLACE_PUBLIC_KEYS, ...own];
  const of = (part: MarketplaceKeyPart) => all.filter((k) => k.part === part).map((k) => k.key);
  return { signing: of("signing"), reserve: of("reserve") };
}

/** What is wrong with the trusted keys as set, or null; said in the server's log at start. A key named as both signing
 * and reserve cannot be taken out of use, and whoever steals it holds both parts. */
export function marketplaceKeyProblem(env: Record<string, string | undefined>): string | null {
  const { signing, reserve } = trustedKeys(env);
  const reserves = new Set(reserve.map(marketplaceKeyId));
  const both = signing.map(marketplaceKeyId).filter((id) => id !== null && reserves.has(id));
  return both.length ? `ZIFFR_MARKETPLACE_PUBLIC_KEY: the key ${both[0]} is listed as both signing and reserve. It cannot be taken out of use; make the reserve key a different one and keep it offline.` : null;
}

const NOT_KEPT = "Ziffr could not check the Marketplace's keys just now; nothing was shown or installed.";

/** Keeps every revocation of an answer that a reserve key signed, for the whole Installation and for good. Anything else
 * in the list is ignored, so neither a thief of the signing key nor whoever answers at the address revokes anything. */
async function keepRevocations(entries: unknown, keys: MarketplaceKeys): Promise<void> {
  if (!Array.isArray(entries)) return;
  const held = entries.slice(0, MARKETPLACE_CONTRACT.revocations).flatMap((e) => checkRevocation(e as SignedText, keys) ?? []);
  if (!held.length) return;
  const { error } = await db().from("marketplace_revoked_keys").upsert(held.map((r) => ({ key_id: r.key, revoked_by: r.by, signed_at: r.signed })), { onConflict: "key_id", ignoreDuplicates: true });
  if (error) throw new MarketplaceUnavailable(NOT_KEPT);
}

/** Every revocation kept; refuses to go on when they cannot be read, so a revoked key is never trusted by mistake. */
async function keptRevocations(): Promise<Pick<Revocation, "key" | "by">[]> {
  const { data, error } = await db().from("marketplace_revoked_keys").select("key_id, revoked_by");
  if (error) throw new MarketplaceUnavailable(NOT_KEPT);
  return (data ?? []).map((r) => ({ key: String(r.key_id), by: String(r.revoked_by) }));
}

const NOT_ITS = "The file's signature does not hold: it is not the Marketplace's. Nothing was shown or installed.";
const ANOTHER = "The Marketplace answered with another Starter Kit than the one asked for, or a file other than the one it signed. Nothing was shown or installed.";
const NOT_A_FILE = "The Marketplace answered with a file Ziffr does not take.";
const REFUSED: Record<StatementRefusal, string> = {
  file: NOT_A_FILE,
  signature: NOT_ITS,
  statement: NOT_ITS,
  reserve: NOT_ITS,
  revoked: "The file is signed with a key the Marketplace took out of use. Nothing was shown or installed.",
  "other-file": ANOTHER,
};

/** A version's file from the Marketplace, its Signed Statement checked and the file checked to be the Pack and version
 * asked for. A file whose statement does not hold is refused (specs 0030 and 0059), whatever else it holds. `origin`
 * says what the statement proves, and whether a moderator looked. */
export async function signedFile(packId: string, version: string): Promise<{ file: string; flows: StoredFlow[]; origin: PackOrigin; key: string; partner?: string; fromPartner?: true }> {
  const path = marketplaceVersionPath(String(packId), String(version));
  if (!path) throw new Forbidden();
  await assertNotWithdrawn(String(packId));
  const { env } = await connection();
  const answer = await ask(path, { maxBytes: MARKETPLACE_CONTRACT.versionBytes }) as { file?: unknown; statement?: unknown; signature?: unknown; revocations?: unknown; partner?: unknown; flows?: unknown } | null;
  const keys = trustedKeys(env);
  // Revocations first: one that comes with this very answer already counts for it.
  await keepRevocations(answer?.revocations, keys);
  const file = typeof answer?.file === "string" ? answer.file : "";
  // Refused before anything is hashed: a text with a lone surrogate would share its SHA-256 with another file.
  if (!file || !isWholeText(file) || Buffer.byteLength(file) > PACK_LIMITS.bytes) throw new MarketplaceUnavailable(NOT_A_FILE);
  const held = verifyPackStatement({ file, statement: String(answer!.statement ?? ""), signature: String(answer!.signature ?? "") }, { id: packId, version }, keys, await keptRevocations());
  if (!held.ok) throw new MarketplaceUnavailable(REFUSED[held.refusal]);
  // A file that fails the checks is returned as it is: preview and install check it again and refuse it with its
  // problems, which is where a person reads them. Never skip that second check.
  const res = checkSolutionOrPack(file);
  if (res.ok && (res.pack.id !== packId || res.pack.version !== version)) throw new MarketplaceUnavailable(ANOTHER);
  if (res.ok && res.pack.license === "Ziffr-Pack-1.0" && !res.pack.price) throw new MarketplaceUnavailable("Paid Starter Kits cannot be installed yet.");
  // The flows that came beside the file, held to the hashes the signed file lists.
  let flows: StoredFlow[] = [];
  if (res.ok) {
    const carried = checkCarriedFlows(res.pack, answer!.flows);
    if (!carried.ok) throw new MarketplaceUnavailable(`The Marketplace's automations for this Starter Kit are not the signed ones: ${carried.problem}`);
    flows = await storedFlows(carried.flows.map((f) => [f.file, f.text]));
  }
  // Named only as the signed statement names them, so a Marketplace without the key cannot put another name there; and
  // only where the answer names them too, which says that it passes leads on.
  const partner = held.statement.partner && answer!.partner === held.statement.partner ? held.statement.partner : "";
  return { file, flows, origin: { source: "marketplace", signed: true, reviewed: held.statement.reviewed }, key: held.statement.key, ...(partner ? { partner } : {}), ...(held.statement.partner ? { fromPartner: true as const } : {}) };
}

/** A Marketplace version before it is installed: the Preview of one Workspace's Pack, or of a Starter Kit that sets up
 * several; `partner` names who the installing person may agree to send their name and address to, and `fromPartner`
 * says that the signed statement names a partner as its publisher. */
export type MarketplaceRead = (
  | { ok: true; preview: PackPreview; solution?: undefined }
  | { ok: true; solution: SolutionPreview; preview?: undefined }
  | Extract<PackRead, { ok: false }>
) & { partner?: string; fromPartner?: true; terms?: ShownTerms; flows?: ShownFlow[] };

/** A Marketplace Pack's Preview, as for a file, shown as from the Marketplace (Owners and Admins), with the address of
 * its report form. Nothing is written. */
export async function readMarketplacePack(actor: Actor, packId: string, version: string): Promise<MarketplaceRead> {
  assertManages(actor);
  await assertMayHavePack(actor, packId);
  const { file, flows, origin, partner, fromPartner } = await signedFile(packId, version);
  // What is shown of price and trial is the signed file's own, never the listing's.
  const checked = checkSolutionOrPack(file);
  const solution = isSolutionFile(file);
  const terms = checked.ok ? await shownTerms(actor.workspaceId, checked.pack, !solution) : undefined;
  const from = { ...(await offeredPartner(actor, partner)), ...(fromPartner ? { fromPartner } : {}), ...(terms ? { terms } : {}), ...(flows.length ? { flows: shownFlows(flows) } : {}) };
  const { url } = await connection();
  if (solution) return { ok: true, solution: { ...(await previewSolution(actor, file, { signed: true })), marketplace: { id: String(packId), reviewed: origin.reviewed === true, report: reportAddress(url, packId, version) } }, ...from };
  const read = await previewPack(actor, file, origin);
  return read.ok ? { ok: true, preview: { ...read.preview, report: reportAddress(url, packId, version) }, ...from } : read;
}

// Who the person may be asked to send their details to: nobody where a lead would not leave the Workspace.
const offeredPartner = async (actor: Actor, partner: string | undefined) =>
  partner && !(await heldBack(actor.workspaceId, "partner_lead")) ? { partner } : {};

// A priced partner kit is added only with the publisher told who took it: without that yes, nothing is installed or
// priced. Where nothing may leave the Workspace (Practice, Showcase) it is added and no lead goes.
async function assertContactAgreed(actor: Actor, file: string, partner: string | undefined, agreed: unknown): Promise<void> {
  const res = checkSolutionOrPack(file);
  if (!res.ok || !res.pack.price || (await heldBack(actor.workspaceId, "partner_lead"))) return;
  if (!partner) throw new Refused("The Marketplace does not say who publishes this priced Starter Kit, so it cannot be added yet.");
  if (agreed !== partner) throw new Refused(`This priced Starter Kit is added only when you tick to send your name and email address to ${partner}.`);
}

// Whether the installed Starter Kit has no price, so that a priced version would be the first one.
async function installedFree(actor: Actor, installId: number): Promise<boolean> {
  const { data, error } = await db().from("pack_installs").select("manifest").eq("id", installId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The installed Starter Kits could not be read.");
  return !(data?.manifest as { kit_terms?: unknown } | null | undefined)?.kit_terms;
}

/** Sends the installing person's Partner Lead after an install, when they agreed and the kit is a partner's. */
async function shareContact(actor: Actor, file: string, partner: string | undefined, agreed: unknown, workspaceIds: string[]): Promise<void> {
  // The consent names the partner the person was shown: for another partner it is none.
  if (!partner || agreed !== partner || (await heldBack(actor.workspaceId, "partner_lead"))) return;
  const res = checkSolutionOrPack(file);
  if (!res.ok) return;
  await sendPartnerLead(actor, res.pack, partner, workspaceIds, async (path, body, maxBytes) => {
    const { url, env } = await connection();
    return (await marketplaceTransport.request(new URL(path, url), { method: "POST", body, maxBytes, env })).status;
  });
}

/** Installs a Starter Kit of several Workspaces from the Marketplace, its signature checked: as from a file, without the
 * words about a file nobody checked. */
export async function installMarketplaceSolution(actor: Actor, packId: string, version: string, choices: SolutionChoices & { shareContact?: string; terms?: string; flows?: string }) {
  assertManages(actor);
  await assertMayHavePack(actor, packId);
  const { file, flows, origin, partner } = await signedFile(packId, version);
  assertFlowsAccepted(flows, choices?.flows);
  await assertContactAgreed(actor, file, partner, choices?.shareContact);
  const done = await installSolution(actor, file, choices, origin);
  const first = done.workspaces[0];
  if (first) {
    // Tied to the first part's install, so that uninstalling it removes the flows too.
    const part = await db().from("pack_installs").select("id").eq("workspace_id", first.id).eq("source", "marketplace").order("id").limit(1).maybeSingle();
    await keepPackFlows({ ...actor, workspaceId: first.id }, file, flows, part.data ? Number(part.data.id) : null);
  }
  void signalKit(actor, packId, "installed");
  await shareContact(actor, file, partner, choices?.shareContact, done.workspaces.map((w) => w.id));
  return done;
}

// The report form's address, from the checked address of the Marketplace and an id and version that are ones: a page the
// person's browser opens. Ziffr's server sends nothing.
const reportAddress = (base: URL, packId: string, version: string): string | null => {
  const path = marketplaceReportPath(packId, version);
  return path ? new URL(path, base).href : null;
};

/** "Report this Pack" for each of the Workspace's installs from the Marketplace, for whoever sees the installed Packs
 * (not Guests or keys), and only while the connection is on. Nothing is asked of the Marketplace. */
export async function marketplaceReportLinks(actor: Actor): Promise<{ installId: number; address: string }[]> {
  if ((actor as { key?: unknown }).key || actor.role === "guest") return [];
  const c = marketplaceConfig(await marketplaceSettings());
  if (!c.on || !c.url || (await heldBack(actor.workspaceId, "marketplace_report"))) return [];
  const { data } = await db().from("pack_installs").select("id, pack_id, version").eq("workspace_id", actor.workspaceId).eq("source", "marketplace");
  return (data ?? []).flatMap((i) => {
    const address = reportAddress(c.url!, String(i.pack_id), String(i.version));
    return address ? [{ installId: Number(i.id), address }] : [];
  });
}

/** Installs a Pack from the Marketplace (Owners and Admins; Owners for one with Themes): its signature checked, then
 * every check of an upload; texts aimed at assistants only after they were read. Audited as from the Marketplace. */
export async function installFromMarketplace(actor: Actor, packId: string, version: string, confirmed: { assistantTexts: boolean; shareContact?: string; terms?: string; flows?: string }, report?: LooksReport): Promise<number> {
  assertManages(actor);
  await assertMayHavePack(actor, packId);
  const { file, flows, origin, partner } = await signedFile(packId, version);
  assertFlowsAccepted(flows, confirmed?.flows);
  await assertContactAgreed(actor, file, partner, confirmed?.shareContact);
  const id = await installPack(actor, file, origin, { unsigned: false, assistantTexts: confirmed?.assistantTexts === true, terms: confirmed?.terms }, report);
  await keepPackFlows(actor, file, flows, id);
  void signalKit(actor, packId, "installed");
  await shareContact(actor, file, partner, confirmed?.shareContact, [actor.workspaceId]);
  return id;
}

/** A Marketplace Pack the guided set-up starts before it is installed. `mark` tells one file from another. */
export type MarketplacePackToStart = {
  pack: Pack;
  preview: PackPreview;
  /** Who the person may agree to send their name and address to. */
  partner?: string;
  /** The price and trial in that file, to be confirmed. */
  terms?: ShownTerms;
  /** The automation flows that come with it, to be looked at before the install. */
  flows?: ShownFlow[];
  /** The SHA-256 of the file all of this was read from. */
  mark: string;
  /** Installs that very file, as `installFromMarketplace` does. */
  install: (confirmed?: { assistantTexts?: boolean; shareContact?: string; terms?: string; flows?: string }, report?: LooksReport) => Promise<number>;
};

/** A Marketplace version's file, fetched now with its signature and every check, for the guided set-up (Owners and
 * Admins): its Preview and the install of that same file. Nothing is written until `install` is called. */
export async function marketplacePackToStart(actor: Actor, packId: string, version: string): Promise<MarketplacePackToStart> {
  assertManages(actor);
  await assertMayHavePack(actor, packId);
  const { file, flows, origin, partner } = await signedFile(packId, version);
  if (isSolutionFile(file)) throw new Refused("This Starter Kit sets up several Workspaces; install it on the Starter Kits page.");
  const res = checkPack(file);
  if (!res.ok) throw new Refused(`The Marketplace's file is not a Starter Kit Ziffr can install: ${res.problems[0]?.message ?? ""}`);
  const { url } = await connection();
  const [preview, terms, offered] = await Promise.all([previewOfChecked(actor, res, origin), shownTerms(actor.workspaceId, res.pack), offeredPartner(actor, partner)]);
  return {
    pack: res.pack,
    preview: { ...preview, report: reportAddress(url, packId, version) },
    mark: createHash("sha256").update(file).digest("hex"),
    ...offered,
    ...(terms ? { terms } : {}),
    ...(flows.length ? { flows: shownFlows(flows) } : {}),
    install: async (confirmed, report) => {
      assertFlowsAccepted(flows, confirmed?.flows);
      await assertContactAgreed(actor, file, partner, confirmed?.shareContact);
      const id = await installPack(actor, file, origin, { unsigned: false, assistantTexts: confirmed?.assistantTexts === true, terms: confirmed?.terms }, report);
      await keepPackFlows(actor, file, flows, id);
      void signalKit(actor, packId, "installed");
      await shareContact(actor, file, partner, confirmed?.shareContact, [actor.workspaceId]);
      return id;
    },
  };
}

/** Refused when the file fetched for an install is not the one the person was shown. */
export const FILE_CHANGED = "The Marketplace's file for this Starter Kit is not the one you looked at. Reload this page and look at it again. Nothing was installed.";

/** Installs the file a set-up page showed, and only that one: `fileMark` is its SHA-256 as `marketplacePackToStart`
 * gave it. The file is fetched once and the very bytes compared are installed. A missing mark is refused. */
export async function installLookedAtFromMarketplace(actor: Actor, packId: string, version: string, confirmed: { assistantTexts: boolean; shareContact?: string; terms?: string; fileMark?: string; flows?: string }, report?: LooksReport): Promise<number> {
  const read = await marketplacePackToStart(actor, packId, version);
  if (confirmed?.fileMark !== read.mark) throw new Refused(FILE_CHANGED);
  return read.install(confirmed, report);
}

/** The installs the Installation asks the Marketplace about: those installed from it, and those of a Pack that came
 * with Ziffr (`included`), which take their updates from the Marketplace while the connection is on (spec 0072). An
 * uploaded file under the same id is not the Marketplace's Pack. */
const ASKED = ["marketplace", "included"];

/** The Marketplace id of one of this Workspace's installs that the Marketplace may update, or Forbidden. An install of
 * a source the version check does not ask about, such as an uploaded file under the same id, is not the Marketplace's
 * Pack and is never replaced by it. */
async function installedId(actor: Actor, installId: number): Promise<string> {
  const { data } = await db().from("pack_installs").select("pack_id, source").eq("id", Number(installId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data) throw new Forbidden();
  if (!ASKED.includes(String(data.source))) throw new Forbidden("This Starter Kit was installed from a file, so the Marketplace cannot update it.");
  if ((await solutionParts(actor.workspaceId)).has(String(data.pack_id))) throw new Forbidden("This Workspace is part of a Starter Kit of several Workspaces, which the Marketplace cannot update yet.");
  return String(data.pack_id);
}

/** The Pack ids installed in this Workspace as one part of a kit of several: withdrawals reach them, updates (whole
 * files) do not fit them. */
async function solutionParts(workspaceId: string): Promise<Set<string>> {
  const { data, error } = await db().from("solution_workspaces").select("solution_installs!inner(pack_id)").eq("workspace_id", workspaceId);
  if (error) throw new Error("The installed Starter Kits could not be read.");
  return new Set((data ?? []).map((r) => String((r.solution_installs as unknown as { pack_id: string }).pack_id)));
}

/** What updating an installed Pack to a Marketplace version would do (Owners and Admins); nothing is written.
 * `partner` is there when the version puts a price on a free kit: the update then needs the yes to tell them. */
export async function readMarketplaceUpdate(actor: Actor, installId: number, version: string) {
  assertManages(actor);
  const { file, flows, partner } = await signedFile(await installedId(actor, installId), version);
  const res = await readPackUpdate(actor, Number(installId), file);
  const brought = flows.length ? { flows: shownFlows(flows) } : {};
  if (!res.ok || !res.plan.terms || !(await installedFree(actor, Number(installId)))) return { ...res, ...brought };
  return { ...res, ...brought, ...(await offeredPartner(actor, partner)) };
}

/** Updates an installed Pack to a Marketplace version, its signature checked (Owners and Admins). A version that puts a
 * price on a free kit needs the yes to tell its publisher, as an install does. */
export async function updateFromMarketplace(actor: Actor, installId: number, version: string, confirmed: { assistantTexts: boolean; shareContact?: string; terms?: string; flows?: string }): Promise<UpdatePlan> {
  assertManages(actor);
  const { file, flows, origin, partner } = await signedFile(await installedId(actor, installId), version);
  assertFlowsAccepted(flows, confirmed?.flows);
  const free = await installedFree(actor, Number(installId));
  if (free) await assertContactAgreed(actor, file, partner, confirmed?.shareContact);
  const plan = await updatePack(actor, Number(installId), file, origin, { unsigned: false, assistantTexts: confirmed?.assistantTexts === true, terms: confirmed?.terms });
  // A version without flows takes the earlier ones away.
  await keepPackFlows(actor, file, flows, Number(installId));
  if (free && plan.terms) await shareContact(actor, file, partner, confirmed?.shareContact, [actor.workspaceId]);
  return plan;
}

/** Asks the Marketplace which installed Packs have newer versions, for the whole Installation at once, at most once a
 * day unless `force`: what is sent is the list of Packs installed from the Marketplace or come with Ziffr on any
 * Workspace, each once, with its oldest installed version, and Ziffr's version. A Practice Workspace's installs are left out unless the
 * person asking is in it (`askedIn`): nothing goes out on its behalf unasked (spec 0063). Keeps the answer for every
 * Workspace to read. */
export async function checkMarketplaceVersions(force = false, askedIn?: string): Promise<void> {
  const c = marketplaceConfig(await marketplaceSettings());
  if (!c.on || !c.url) return;
  const [{ data }, { data: practice, error }] = await Promise.all([
    db().from("pack_installs").select("pack_id, version, workspace_id").in("source", ASKED),
    db().from("workspaces").select("id").not("practice_for", "is", null),
  ]);
  // Which are Practice Workspaces must be known, or nothing is asked.
  if (error) return;
  const left = new Set((practice ?? []).map((w) => String(w.id)));
  const oldest = new Map<string, string>();
  for (const r of (data ?? []).filter((i) => !left.has(String(i.workspace_id)) || String(i.workspace_id) === askedIn)) {
    const [id, v] = [String(r.pack_id), String(r.version)];
    const had = oldest.get(id);
    if (!had || versionBelow(v, had)) oldest.set(id, v);
  }
  // Nothing to ask about: the day's question is kept for when there is.
  if (!oldest.size) return;
  // Claimed in one statement: of pages opened at the same moment, one asks.
  await db().from("marketplace_checks").upsert({ only_row: true, checked_at: new Date(0).toISOString() }, { ignoreDuplicates: true });
  const now = new Date();
  const claim = db().from("marketplace_checks").update({ checked_at: now.toISOString() }).eq("only_row", true);
  const { data: claimed } = await (force ? claim : claim.lt("checked_at", new Date(now.getTime() - CHECK_EVERY_MS).toISOString())).select("only_row");
  if (!claimed?.length) return;
  const answer = await ask("v1/updates", { method: "POST", maxBytes: MARKETPLACE_CONTRACT.updatesBytes, body: { ziffr: PACK_ZIFFR_VERSION, installed: [...oldest].map(([id, version]) => ({ id, version })) } }) as { updates?: unknown; withdrawals?: unknown; revocations?: unknown } | null;
  const keys = trustedKeys(await settingsInEffect());
  // Revocations first: one that comes with this very answer already counts for its statements.
  await keepRevocations(answer?.revocations, keys);
  await keepWithdrawals(answer?.withdrawals, [...oldest.keys()], keys);
  const gone = await withdrawnAmong([...oldest.keys()]);
  // No update is offered for a withdrawn Pack, whatever this answer or an earlier one says.
  if (gone.size) await db().from("marketplace_versions").delete().in("pack_id", [...gone]);
  const updates = (Array.isArray(answer?.updates) ? answer.updates : []).slice(0, MARKETPLACE_CONTRACT.updates)
    .filter((u): u is { id: string; version: string } => !checkSchema(NAMED_VERSION, u).length)
    .map((u) => ({ id: u.id, version: u.version }))
    .filter((u) => oldest.has(u.id) && !gone.has(u.id));
  if (updates.length) await db().from("marketplace_versions").upsert(updates.map((u) => ({ pack_id: u.id, version: u.version, seen_at: new Date().toISOString() })));
}

const NOT_KEPT_WITHDRAWN = "Ziffr could not read or keep what the Marketplace withdrew just now; nothing was shown or installed.";

/** Keeps what the answer's signed statements say about the asked Packs. Only a statement a trusted key signed counts,
 * and of two about one Pack the one with the higher sequence: an answer that leaves a Pack out, repeats an older
 * statement or says anything unsigned changes nothing. A kept statement whose key was revoked since is no longer
 * believed and gives way to any that holds, whatever its sequence. Each write is one conditional statement, so of two
 * the newer wins. */
async function keepWithdrawals(entries: unknown, asked: string[], keys: MarketplaceKeys): Promise<void> {
  if (!Array.isArray(entries)) return;
  const revoked = await keptRevocations();
  const wanted = new Set(asked);
  const newest = new Map<string, { said: PackWithdrawal; entry: SignedText }>();
  for (const entry of entries.slice(0, MARKETPLACE_CONTRACT.updates) as SignedText[]) {
    const said = checkWithdrawal(entry, keys, revoked);
    if (said && wanted.has(said.id) && said.sequence > (newest.get(said.id)?.said.sequence ?? 0)) newest.set(said.id, { said, entry });
  }
  const outOfUse = revoked.map((r) => r.key);
  const now = new Date().toISOString();
  for (const { said, entry } of newest.values()) {
    const row = { pack_id: said.id, state: said.state, reason: said.state === "withdrawn" ? said.reason : null, sequence: said.sequence, key_id: said.key, signed_at: said.signed, statement: entry.statement, signature: entry.signature, seen_at: now };
    const table = () => db().from("marketplace_withdrawals");
    const writes = [
      await table().upsert(row, { onConflict: "pack_id", ignoreDuplicates: true }),
      await table().update(row).eq("pack_id", said.id).lt("sequence", said.sequence),
      // A row from before statements were signed.
      await table().update(row).eq("pack_id", said.id).is("sequence", null),
      ...(outOfUse.length ? [await table().update(row).eq("pack_id", said.id).in("key_id", outOfUse)] : []),
    ];
    if (writes.some((w) => w.error)) throw new MarketplaceUnavailable(NOT_KEPT_WITHDRAWN);
  }
}

/** The kept withdrawals of these Packs that count: signed, and by no key revoked since. Refuses to go on when they, or
 * the revocations, cannot be read. */
async function keptWithdrawals(ids: string[]): Promise<{ packId: string; reason: string }[]> {
  const { data, error } = await db().from("marketplace_withdrawals").select("pack_id, reason, key_id").eq("state", "withdrawn").in("pack_id", ids);
  if (error) throw new MarketplaceUnavailable(NOT_KEPT_WITHDRAWN);
  if (!data?.length) return [];
  const outOfUse = new Set((await keptRevocations()).map((r) => r.key));
  return data.filter((r) => !outOfUse.has(String(r.key_id))).map((r) => ({ packId: String(r.pack_id), reason: String(r.reason) }));
}

/** Which of these Packs are kept as withdrawn. */
const withdrawnAmong = async (ids: string[]): Promise<Set<string>> => new Set((await keptWithdrawals(ids)).map((w) => w.packId));

/** Of files checked earlier and kept (marketplace-drawings.ts), the Pack ids no longer to be shown: kept as withdrawn,
 * installed here or not, or signed with a key revoked since. Refuses to go on when that cannot be read. */
export async function noLongerHeld(held: { packId: string; key: string }[]): Promise<Set<string>> {
  if (!held.length) return new Set();
  const gone = await withdrawnAmong(held.map((h) => h.packId));
  const revoked = new Set((await keptRevocations()).map((r) => r.key));
  for (const h of held) if (revoked.has(h.key)) gone.add(h.packId);
  return gone;
}

/** Refuses a version or update of a Pack this Installation holds a withdrawal for, while it has an install of the Pack
 * that it asks about (ASKED): that is how taking the withdrawal back arrives. */
async function assertNotWithdrawn(packId: string): Promise<void> {
  if (!(await withdrawnAmong([packId])).size) return;
  const { data, error } = await db().from("pack_installs").select("id").eq("pack_id", packId).in("source", ASKED).limit(1);
  if (error) throw new MarketplaceUnavailable(NOT_KEPT_WITHDRAWN);
  if (data?.length) throw new MarketplaceUnavailable("The Marketplace withdrew this Starter Kit. What is installed stays as it is.");
}

/** The Workspace's installs of Packs the Marketplace withdrew, with its reason, for whoever sees the installed Packs
 * (not Guests or keys). What the last answer said, whether or not the connection is on now; nothing is asked here. */
export async function marketplaceWithdrawals(actor: Actor): Promise<{ installId: number; reason: string }[]> {
  if ((actor as { key?: unknown }).key || actor.role === "guest") return [];
  // Only the installs asked about (ASKED).
  const { data: installs } = await db().from("pack_installs").select("id, pack_id").eq("workspace_id", actor.workspaceId).in("source", ASKED);
  if (!installs?.length) return [];
  // A page is shown also when this cannot be read: it then says nothing of withdrawals.
  const gone = await keptWithdrawals(installs.map((i) => String(i.pack_id))).catch(() => []);
  const why = new Map(gone.map((g) => [g.packId, g.reason]));
  return installs.flatMap((i) => {
    const reason = why.get(String(i.pack_id));
    return reason ? [{ installId: Number(i.id), reason }] : [];
  });
}

/** The newer Marketplace versions of this Workspace's installed Packs, by install, for Owners and Admins: what the Packs
 * page shows as an update to take. Asks the Marketplace first when the Installation has not asked today. */
export async function marketplaceUpdates(actor: Actor): Promise<{ installId: number; version: string }[]> {
  if ((actor as { key?: unknown }).key || (actor.role !== "owner" && actor.role !== "admin")) return [];
  // Asked in the background: the page shows what the last question found, and never waits on the Marketplace.
  void checkMarketplaceVersions(false, actor.workspaceId).catch(() => undefined);
  // A Pack that came with Ziffr takes its updates from the Marketplace only while the connection is on; off, the one
  // that comes with this Ziffr offers them (included-packs.ts).
  const sources = (await marketplaceOn()) ? ASKED : ["marketplace"];
  const { data: installs } = await db().from("pack_installs").select("id, pack_id, version").eq("workspace_id", actor.workspaceId).in("source", sources);
  if (!installs?.length) return [];
  const { data: newer } = await db().from("marketplace_versions").select("pack_id, version").in("pack_id", installs.map((i) => String(i.pack_id)));
  const latest = new Map((newer ?? []).map((n) => [String(n.pack_id), String(n.version)]));
  const parts = await solutionParts(actor.workspaceId);
  return installs.flatMap((i) => {
    const v = parts.has(String(i.pack_id)) ? undefined : latest.get(String(i.pack_id));
    return v && versionBelow(String(i.version), v) ? [{ installId: Number(i.id), version: v }] : [];
  });
}

/** Whether the Marketplace connection is on and set up, for the Packs page. */
export async function marketplaceOn(): Promise<boolean> {
  const c = marketplaceConfig(await marketplaceSettings());
  return c.on && !!c.url;
}

