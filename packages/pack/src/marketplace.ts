// The Marketplace contract (specs 0059, 0072 and 0073, GLOSSARY: Marketplace, Pack, Pack Tag, Featured Pack, Signed
// Statement, Status Key): what a Marketplace answers and what Ziffr takes, as JSON Schemas, with the one check of an answer that a service and Ziffr
// share. Node only (it hashes and verifies), so it is `@ziffr/pack/marketplace` and never part of the package's index;
// what a page needs to publish is in `marketplace-publish.ts`.
// Security: every answer is untrusted. Each is held to a size, a depth and a shape before it is read; a signature is an
// Ed25519 signature of a statement's exact bytes; the statement names the file by id, version and SHA-256; a Pack is
// withdrawn, or a withdrawal taken back, only by a signed statement with a sequence number, so an older one never
// replaces a newer one; only a reserve key revokes a signing key; web addresses are built here from checked parts and
// from nothing else. A listing is not signed: its description, audience, tags, sizes it says it was made for, First Steps mark and featured line say what to show
// and decide nothing, and what of them a reader does not take is dropped. The status of a Hand-over is not signed, so it only says what to show: nothing is installed,
// withdrawn or trusted because of it, and its file must be the one that was handed over.
import { knownContains, knownWorksWith, WORKS_WITH_LIMITS, type PackContains } from "./classify.js";
import { createHash, createPublicKey, verify, type KeyObject } from "node:crypto";
import { AUDIENCE_PARTS, knownAudience, type PackAudience } from "./audience.js";
import { APP_REFUSED, appText, isWholeText, plainText } from "./file-text.js";
import { checkSchema, MAX_PROBLEMS, parseJson, under, type FormatCheck, type Problem, type Schema } from "./json-check.js";
import { checkMadeFor, knownMadeFor, MADE_FOR_SCHEMA, PACK_SIZE_SCHEMA, type PackSize } from "./made-for.js";
import { HAND_OVER_SCHEMAS, packNaming, packWithHandle, TOKEN, UNCHOSEN_HANDLE } from "./marketplace-publish.js";
import { checkPack, PACK_LICENSES, PACK_LIMITS, PACK_SCHEMA, PACK_FLOW_LIMITS } from "./pack.js";
import { checkCarriedFlows, type CarriedFlow } from "./carried-flows.js";
import { PACK_SOLUTION_LIMITS, SOLUTION_FIELDS, type PackPrice } from "./pack-solutions.js";
import { checkPackTags, knownPackTags, PACK_TAG_SCHEMA, PACK_TAGS_SCHEMA } from "./pack-tag.js";

export { isWholeText };

/** The format of the statement a Marketplace signs about one file. */
export const STATEMENT_FORMAT = "ziffr.pack-signature/1";
/** The format of the statement that withdraws a Pack, or takes a withdrawal back. */
export const WITHDRAWAL_FORMAT = "ziffr.pack-withdrawal/1";
/** The format of a downloaded Starter Kit that carries its signature: the file, the statement about it and the signature. */
export const DOWNLOAD_FORMAT = "ziffr.pack-download/1";
/** The format of the statement that takes a signing key out of use. */
export const REVOCATION_FORMAT = "ziffr.key-revocation/1";
/** The path, under the Marketplace's address, that a Hand-over's status is asked at. */
export const STATUS_PATH = "v1/publish/status";

/** The limits of the contract: bytes of an answer, entries of a list, and characters of a text. */
export const MARKETPLACE_CONTRACT = {
  listBytes: 262_144,
  /** The updates answer carries a signed statement for each withdrawn Pack asked about. */
  updatesBytes: 1_048_576,
  /** A version answer carries the file and its flows as JSON texts, where escaping can double their bytes. */
  versionBytes: (PACK_LIMITS.bytes + PACK_FLOW_LIMITS.totalBytes + 4_096) * 2,
  statementBytes: 4_096,
  /** Screenshots a listing names, and the characters of a picture's path and of its description. */
  screenshots: 8,
  picturePath: 200,
  pictureAlt: 140,
  results: 50,
  installed: 5_000,
  updates: 500,
  revocations: 10,
  reason: 200,
  query: 100,
  searchRequestBytes: 4_096,
  /** Packs featured at once, and the characters of the line that says why. */
  featured: 3,
  featuredLine: 140,
  /** Keys a listing names in one part of its audience or as topics, and the characters of a key, a filter or a version. */
  keys: 100,
  key: 40,
  statusRequestBytes: 512,
  leadRequestBytes: 2_048,
  /** A Signal about a Starter Kit, and a page of its Comments: bytes, Comments on a page, Replies to one, and the
   * characters of one (spec 0141). */
  signalRequestBytes: 256,
  /** The daily message of an Installation: bytes (spec 0070). */
  installationRequestBytes: 256,
  commentsBytes: 2_097_152,
  comments: 20,
  replies: 20,
  commentText: 2_000,
  /** Room for every finding at its longest, with each character escaped. */
  statusBytes: 262_144,
  reasons: 10,
  findings: MAX_PROBLEMS,
  findingPath: 200,
  findingMessage: 300,
} as const;

/** The licenses a Marketplace offers until it takes payments: the free ones. */
export const FREE_LICENSES: readonly string[] = PACK_LICENSES.filter((l) => l !== "Ziffr-Pack-1.0");

const ID_RULE = PACK_SCHEMA.properties!.id;
const VERSION_RULE = PACK_SCHEMA.properties!.version;
const ID = new RegExp(ID_RULE.pattern!);
const VERSION = new RegExp(VERSION_RULE.pattern!);
const SIGNATURE: Schema = { type: "string", pattern: "^[A-Za-z0-9+/]{86}==$", description: "an Ed25519 signature in base64" };
const KEY_ID: Schema = { type: "string", pattern: "^[0-9a-f]{32}$", description: "a key's id: the first 32 hex characters of the SHA-256 of its 32 raw bytes" };
const MOMENT: Schema = { type: "string", maxLength: 30, pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\\.[0-9]{1,3})?Z$", description: "a moment in UTC, such as “2026-11-26T09:00:00Z”" };
// A statement travels as a text, so the bytes that were signed arrive unchanged; its own schema checks what it says.
const STATEMENT_TEXT: Schema = { type: "string", maxLength: MARKETPLACE_CONTRACT.statementBytes, description: "the exact text that was signed" };

const object = (properties: Record<string, Schema>, required: string[], extra: Partial<Schema> = {}): Schema => ({ type: "object", properties, required, ...extra });
const list = (items: Schema, maxItems: number, description: string): Schema => ({ type: "array", maxItems, items, description });
const NAMED_VERSION = object({ id: ID_RULE, version: VERSION_RULE }, ["id", "version"]);
const SIGNED_ENTRY = object({ statement: STATEMENT_TEXT, signature: SIGNATURE }, ["statement", "signature"]);
const FLOWS: Schema = list(object({ file: { type: "string", maxLength: 85, pattern: PACK_FLOW_LIMITS.name }, text: { type: "string", maxLength: PACK_FLOW_LIMITS.fileBytes } }, ["file", "text"], { additionalProperties: false }), PACK_FLOW_LIMITS.flows, "The automation flows the file lists (ziffr.pack/9), each with its exact text. Each text's SHA-256 is the one the file lists, so the signature covers it.");
const SHA256: Schema = { type: "string", pattern: "^[0-9a-f]{64}$", description: "the SHA-256 of the file's bytes, in hex" };
const REVOCATIONS = list(SIGNED_ENTRY, MARKETPLACE_CONTRACT.revocations, `Keys taken out of use, each a ${REVOCATION_FORMAT} statement signed by the reserve key.`);

/** The release an asker counts as when its search states none: the last one before Pack Tags (spec 0072). A Marketplace
 * names to each asker the newest version whose `ziffr` minimum it meets. */
export const UNSTATED_ZIFFR = "0.21.0";

/** The filters of a search by their parameter, each with the part of the Pack Audience it narrows. */
export const MARKETPLACE_FILTERS = { function: "functions", industry: "industries", size: "employeeBands", customer: "segments" } as const;

// Plain texts, not today's fixed lists: a key added later is dropped by an older reader and never hides the Pack.
const LISTED_KEY: Schema = { type: "string", minLength: 1, maxLength: MARKETPLACE_CONTRACT.key };
const LISTED_AUDIENCE = object(
  Object.fromEntries([...AUDIENCE_PARTS, "any"].map((part) => [part, list(LISTED_KEY, MARKETPLACE_CONTRACT.keys, `As “${part}” of the manifest’s audience.`)])),
  [],
  { description: "Whom the Pack is for, the parts as in the manifest. A reader drops the keys and parts it does not know." },
);
const FEATURED = object(
  {
    rank: { type: "integer", minimum: 1, maximum: MARKETPLACE_CONTRACT.featured, description: "Its place among the featured Packs; each is used once." },
    line: { ...plainText(MARKETPLACE_CONTRACT.featuredLine), minLength: 1, description: "Why the moderator features it: plain text with no web address." },
  },
  ["rank", "line"],
  { description: "Set on a Featured Pack, by the Marketplace’s moderator only. A withdrawn Pack is never featured." },
);

/** The paths a listing may name a picture by, as the source of a regular expression. */
export const MARKETPLACE_PICTURE_PATTERN =
  "^(?:pictures/[1-9][0-9]{0,15}|shots/[a-z0-9-]{1,80}\\.webp|packs/[a-z0-9][a-z0-9-]{0,38}/[a-z0-9][a-z0-9-]{0,59}/logo\\?version=[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6})$";

// A picture is named by one of the paths the Marketplace serves it at, under its own address: never a whole address, so
// a listing cannot send a reader's server anywhere else. Pictures are in no signed file: a reader fetches them as untrusted.
const PICTURE: Schema = {
  type: "string",
  maxLength: MARKETPLACE_CONTRACT.picturePath,
  pattern: MARKETPLACE_PICTURE_PATTERN,
  description: "A path under the Marketplace’s address: “pictures/…”, “shots/….webp” or a Pack’s logo. A reader accepts PNG, JPEG and WebP only, judged by content, and limits size and number.",
};
const SCREENSHOT = object(
  {
    path: PICTURE,
    alt: { ...plainText(MARKETPLACE_CONTRACT.pictureAlt), description: "What the picture shows, in words." },
    phone: { type: "boolean", description: "true for a picture of a phone screen." },
  },
  ["path"],
);

/** The most characters of a flow's name a listing carries. */
const FLOW_NAME = 120;

/** The names a Marketplace lists for the flows of a version: each flow's own name, cut to what a listing holds, or
 * nothing where it has none that is plain text. */
export function packFlowNames(texts: string[]): string[] {
  const rule: Schema = plainText(FLOW_NAME);
  const names = texts.slice(0, PACK_FLOW_LIMITS.flows).map((text) => {
    try {
      const name = (JSON.parse(text) as { name?: unknown }).name;
      return typeof name === "string" ? name.trim().slice(0, FLOW_NAME) : "";
    } catch {
      return "";
    }
  });
  return [...new Set(names.filter((n) => n && !checkSchema(rule, n).length))];
}

const LISTING = object(
  {
    id: ID_RULE,
    name: { ...plainText(PACK_LIMITS.name), minLength: 1 },
    summary: plainText(PACK_LIMITS.summary),
    author: { ...plainText(PACK_LIMITS.author), minLength: 1 },
    license: { enum: [...PACK_LICENSES], description: "A free license, or Ziffr’s own for a priced Starter Kit of a partner." },
    price: SOLUTION_FIELDS.price,
    priceDescription: plainText(PACK_SOLUTION_LIMITS.priceDescription),
    trialDays: { type: "integer", minimum: 1, maximum: PACK_SOLUTION_LIMITS.trialDays, description: "Days of trial of a priced Starter Kit." },
    version: VERSION_RULE,
    newCreator: { type: "boolean", description: "true while the creator is new (spec 0059)." },
    description: { ...plainText(PACK_LIMITS.summary), minLength: 1, description: "Set only when the Marketplace’s moderator replaced the Pack’s description: plain text with no web address." },
    audience: LISTED_AUDIENCE,
    contains: list({ type: "string", maxLength: MARKETPLACE_CONTRACT.key }, MARKETPLACE_CONTRACT.keys, "What the signed file holds, derived by `packContains`. A reader drops what it does not know."),
    worksWith: list({ type: "string", maxLength: WORKS_WITH_LIMITS.name }, WORKS_WITH_LIMITS.systems, "The systems its numbers can come from, derived from the signed file by `packWorksWith`."),
    flows: list({ ...plainText(FLOW_NAME), minLength: 1 }, PACK_FLOW_LIMITS.flows, "The names of the automation flows the file brings, derived from the signed file by `packFlowNames`. Filter and label only."),
    partner: { type: "boolean", description: "true when a partner published it." },
    published: { ...MOMENT, description: "When this version was published." },
    tags: PACK_TAGS_SCHEMA,
    madeFor: { ...MADE_FOR_SCHEMA, description: "As the manifest’s “madeFor”: the publisher’s own statement. A reader drops what it does not know." },
    firstSteps: { type: "boolean", description: "true when First Steps offers the Pack as a ready-made set (spec 0070)." },
    topics: list(LISTED_KEY, MARKETPLACE_CONTRACT.keys, "The First Steps topics a Pack for private use fits (spec 0070). A reader drops those it does not know."),
    featured: FEATURED,
    icon: { ...PICTURE, description: `The square picture of the Pack. ${PICTURE.description}` },
    screenshots: list(SCREENSHOT, MARKETPLACE_CONTRACT.screenshots, "Screenshots, the first one for a card."),
    installs: { type: "integer", minimum: 0, description: "How often Ziffr servers said they installed it (spec 0141). Previews and downloads of the file do not count. Absent from an older Marketplace." },
    favourites: { type: "integer", minimum: 0, description: "Favourites of marketplace accounts and of Ziffr servers together." },
    ratingCount: { type: "integer", minimum: 0, description: "Ratings by marketplace accounts; 0 means “No ratings yet”." },
    ratingAverage: { type: "number", minimum: 1, maximum: 5, description: "The average of the ratings in stars, to one decimal; only with ratingCount above 0." },
    commentCount: { type: "integer", minimum: 0, description: "Comments and Replies that are shown." },
  },
  ["id", "name", "summary", "author", "license", "version"],
);

const titled = (title: string, description: string, s: Schema): Schema => ({ title, description, ...s });

const COMMENT_FIELDS = {
  id: { type: "integer", minimum: 1 },
  name: { type: "string", minLength: 1, maxLength: 80, description: "The writer’s publisher name with “@”, or “A marketplace user”. Never an address of email." },
  byAuthor: { type: "boolean", description: "true when the Starter Kit’s publisher wrote it." },
  at: MOMENT,
  text: { type: "string", maxLength: MARKETPLACE_CONTRACT.commentText, description: "Untrusted plain text with line ends. Show it as text; make no address in it a link." },
} satisfies Record<string, Schema>;
const COMMENT_REQUIRED = ["id", "name", "byAuthor", "at", "text"];

// One of the two things a withdrawal statement says; only a withdrawal gives a reason.
const withdrawalSchema = (state: "withdrawn" | "restored"): Schema => {
  const reason: Record<string, Schema> = state === "withdrawn" ? { reason: { ...plainText(MARKETPLACE_CONTRACT.reason), minLength: 1, description: "Why, in plain words with no web address." } } : {};
  // `state` stands first: it is what tells the two apart.
  return object({
    state: { const: state },
    format: { const: WITHDRAWAL_FORMAT },
    id: ID_RULE,
    ...reason,
    sequence: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER, description: "Higher in every later statement about the same Pack." },
    key: KEY_ID,
    signed: MOMENT,
  }, ["state", "format", "id", ...Object.keys(reason), "sequence", "key", "signed"], { additionalProperties: false });
};

// One state a Hand-over can be in, with what is said about the file in it. `state` stands first: it tells them apart.
const statusOf = (state: string, extra: Record<string, Schema> = {}): Schema =>
  object({ state: { const: state }, id: ID_RULE, version: VERSION_RULE, sha256: SHA256, ...extra }, ["state", "id", "version", "sha256", ...Object.keys(extra)], { additionalProperties: false });
const REASON: Schema = { ...plainText(MARKETPLACE_CONTRACT.reason), minLength: 1, description: "Why, in plain words with no web address." };
const FINDING = object(
  {
    path: appText(MARKETPLACE_CONTRACT.findingPath),
    line: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    message: { ...appText(MARKETPLACE_CONTRACT.findingMessage), minLength: 1 },
  },
  ["path", "message"],
  { additionalProperties: false },
);
const STATUS: Schema = {
  oneOf: [
    statusOf("waiting-for-person"),
    statusOf("waiting-for-signer"),
    statusOf("waiting-for-release"),
    statusOf("held", { reasons: { ...list(REASON, MARKETPLACE_CONTRACT.reasons, "Why the version is held for a closer look."), minItems: 1 } }),
    statusOf("refused", { findings: { ...list(FINDING, MARKETPLACE_CONTRACT.findings, "What the publication checks found."), minItems: 1 } }),
    statusOf("published"),
    statusOf("withdrawn", { reason: REASON }),
    // Nothing is left to say about a file the Marketplace no longer keeps.
    object({ state: { const: "expired" } }, ["state"], { additionalProperties: false }),
  ],
};

/** The JSON Schemas of the contract, by name: the one definition the checks run and docs/reference is generated from.
 * Answers may hold fields a reader does not know (it ignores them); the signed statements, what Ziffr sends, a status
 * answer and what crosses between a page and the Marketplace's window may not. */
export const MARKETPLACE_SCHEMAS = {
  installationRequest: titled("Marketplace: POST v1/installations (request)", "The daily message by which Installations are counted: a random number the Installation made and its Ziffr version. No other field is taken.", object({
    installation: { type: "string", maxLength: 36, pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", description: "The Installation ID." },
    ziffr: { type: "string", maxLength: MARKETPLACE_CONTRACT.key, pattern: "^[0-9]{1,6}[.][0-9]{1,6}[.][0-9]{1,6}$", description: "The Installation’s Ziffr version." },
  }, ["installation", "ziffr"], { additionalProperties: false })),
  signalRequest: titled("Marketplace: POST v1/signals (request)", "An anonymous Signal from a Ziffr server: a Starter Kit and what happened. Nothing of a person, a Workspace or the server is in it, and no other field is taken.", object({
    kit: ID_RULE,
    signal: { enum: ["installed", "favourited", "unfavourited"], description: "“installed” only for a real install, never a preview." },
  }, ["kit", "signal"], { additionalProperties: false })),
  comments: titled("Marketplace: GET v1/packs/{handle}/{slug}/comments", "One page (parameter page, from 1) of a Starter Kit’s Comments, newest first, each with its Replies, oldest first. A hidden Comment is not among them.", object({
    comments: list(object({ ...COMMENT_FIELDS, replies: list(object(COMMENT_FIELDS, COMMENT_REQUIRED), MARKETPLACE_CONTRACT.replies, "The publisher’s Replies.") }, [...COMMENT_REQUIRED, "replies"]), MARKETPLACE_CONTRACT.comments, "The Comments of this page."),
    total: { type: "integer", minimum: 0, description: "Comments shown in all, without Replies." },
    more: { type: "boolean", description: "true when there is a next page." },
    writeAt: { type: "string", maxLength: 300, description: "Where on the Marketplace’s site a person writes a Comment. A reader links it only when it is under the Marketplace’s own address." },
  }, ["comments", "total", "more", "writeAt"])),
  searchRequest: titled("Marketplace: GET v1/packs (request)", "The parameters of a search, each at most once and each optional. Nothing of a Workspace is among them.", object({
    q: { type: "string", maxLength: MARKETPLACE_CONTRACT.query, description: "Words looked for in name, summary, author, tags and the names of automation flows." },
    ziffr: { type: "string", maxLength: MARKETPLACE_CONTRACT.key, description: `The asker’s version, such as “0.22.0”. A request without it counts as ${UNSTATED_ZIFFR}.` },
    function: { ...LISTED_KEY, description: "One Business Function." },
    industry: { ...LISTED_KEY, description: "One industry." },
    size: { ...LISTED_KEY, description: "One employee band: the company size." },
    customer: { ...LISTED_KEY, description: "One segment: the kind of customer." },
    tag: PACK_TAG_SCHEMA,
    madeFor: { ...PACK_SIZE_SCHEMA, description: "Only the Packs whose publisher says they made them for this size of screen." },
    firstSteps: { enum: ["true"], description: "Only the Packs First Steps offers." },
  }, [], { additionalProperties: false })),
  packs: titled("Marketplace: GET v1/packs", "The Packs that match a search, newest first; with an empty search, the newest of all, and every featured Pack even if it is older than those. With a filter, all chosen filters must fit: a Pack that names other values is left out, and one that names nothing for a filter comes after those that name every chosen one, those naming more of them first. Filters and order are applied before the answer is cut to its length. Each Pack stands with its newest version the asker can read.", object({ packs: list(LISTING, MARKETPLACE_CONTRACT.results, "Listings; Ziffr reads the first of them and drops one that does not pass.") }, ["packs"])),
  version: titled("Marketplace: GET v1/packs/{handle}/{slug}/versions/{version}", "One published version: the Pack's text, the statement about it and the statement's signature.", object({
    file: { type: "string", maxLength: PACK_LIMITS.bytes, description: "The Pack file's exact text, at most 1 MiB in UTF-8." },
    statement: STATEMENT_TEXT,
    signature: SIGNATURE,
    revocations: REVOCATIONS,
    flows: FLOWS,
    partner: { ...plainText(PACK_LIMITS.author), minLength: 1, description: "The partner who published the Pack. Ziffr offers to send them the name and address of the person installing it." },
  }, ["file", "statement", "signature"])),
  download: titled(`Marketplace: a signed download (${DOWNLOAD_FORMAT})`, "One published version as a file a person downloads and takes to an Installation that cannot reach the Marketplace: the version answer’s file, statement, signature and revocations, under a format of its own. The signature is checked like the version answer’s.", object({
    format: { const: DOWNLOAD_FORMAT },
    file: { type: "string", maxLength: PACK_LIMITS.bytes, description: "The Pack file's exact text, at most 1 MiB in UTF-8." },
    statement: STATEMENT_TEXT,
    signature: SIGNATURE,
    revocations: REVOCATIONS,
    flows: FLOWS,
  }, ["format", "file", "statement", "signature"], { additionalProperties: false })),
  leadRequest: titled("Marketplace: POST v1/leads (request)", "Sent after an install, only when the person agreed: their name and address, for the partner who published the Pack. Answered 202.", object({
    id: ID_RULE,
    name: { ...plainText(120), minLength: 1 },
    email: { type: "string", minLength: 3, maxLength: 254 },
    consent: { const: true },
    partner: { ...plainText(PACK_LIMITS.author), minLength: 1, description: "The partner named to the person when they agreed; a lead for another partner is refused." },
    trialEndsOn: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
  }, ["id", "name", "email", "consent", "partner"], { additionalProperties: false })),
  updatesRequest: titled("Marketplace: POST v1/updates (request)", "What an Installation sends: Ziffr's version and the Packs it took from the Marketplace, each once, with its oldest installed version. Nothing else.", object({
    ziffr: { type: "string", maxLength: 40 },
    installed: list({ ...NAMED_VERSION, additionalProperties: false }, MARKETPLACE_CONTRACT.installed, "Packs installed from the Marketplace."),
  }, ["ziffr", "installed"], { additionalProperties: false })),
  updates: titled("Marketplace: POST v1/updates (answer)", "Which of the asked Packs have a newer version, and which were withdrawn.", object({
    updates: list(NAMED_VERSION, MARKETPLACE_CONTRACT.updates, "The newest version of each asked Pack that has a newer one."),
    withdrawals: list(SIGNED_ENTRY, MARKETPLACE_CONTRACT.updates, `For each asked Pack that was ever withdrawn, its newest ${WITHDRAWAL_FORMAT} statement, signed: withdrawn, or restored. A Pack left out says nothing about it.`),
    revocations: REVOCATIONS,
  }, ["updates"])),
  statement: titled(`Marketplace: the signed statement (${STATEMENT_FORMAT})`, "What a Marketplace signs about one file. Ed25519 signs the statement's exact bytes.", object({
    format: { const: STATEMENT_FORMAT },
    id: ID_RULE,
    version: VERSION_RULE,
    sha256: SHA256,
    key: KEY_ID,
    signed: MOMENT,
    reviewed: { type: "boolean", description: "true only when a moderator looked at this version" },
    partner: { ...plainText(PACK_LIMITS.author), minLength: 1, description: "Only for a file a partner published with a price or links: the partner a Partner Lead may go to. Signed, so only the signing key can say it." },
  }, ["format", "id", "version", "sha256", "key", "signed", "reviewed"], { additionalProperties: false })),
  withdrawal: titled(`Marketplace: a withdrawal (${WITHDRAWAL_FORMAT})`, "That a Pack is withdrawn, or that its withdrawal is taken back. Ed25519 signs the statement's exact bytes. Of two about one Pack, the one with the higher sequence counts.", { oneOf: [withdrawalSchema("withdrawn"), withdrawalSchema("restored")] }),
  revocation: titled(`Marketplace: a key revocation (${REVOCATION_FORMAT})`, "Takes a signing key out of use. Only the reserve key's signature counts.", object({
    format: { const: REVOCATION_FORMAT },
    key: KEY_ID,
    signed: MOMENT,
  }, ["format", "key", "signed"], { additionalProperties: false })),
  handOver: HAND_OVER_SCHEMAS.handOver,
  statusKeyMessage: HAND_OVER_SCHEMAS.statusKeyMessage,
  statusRequest: titled(`Marketplace: POST ${STATUS_PATH} (request)`, "The Status Key of one Hand-over. Nothing else.", object({ statusKey: TOKEN }, ["statusKey"], { additionalProperties: false })),
  status: titled(`Marketplace: POST ${STATUS_PATH} (answer)`, "Where that Hand-over stands. Not signed: it says what to show and decides nothing else.", STATUS),
} as const satisfies Record<string, Schema>;

/** The contract as one JSON Schema document, a definition for each answer and statement. */
export const MARKETPLACE_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/marketplace.json",
  title: "Marketplace contract",
  description: "What a Marketplace answers, what Ziffr and a person's browser send it, and what it signs (specs 0059 and 0073). Check each against the definition of its kind.",
  $defs: MARKETPLACE_SCHEMAS,
};

/** A Pack as a Marketplace lists it. */
export type MarketplaceListing = {
  id: string; name: string; summary: string; author: string; license: string; version: string; newCreator?: boolean;
  /** The moderator's words in the place of the Pack's own description, when they replaced it. */
  description?: string;
  audience?: PackAudience; tags?: string[]; madeFor?: PackSize[];
  /** What the signed file holds and works with, whether a partner published it, and when (spec 0140). Filter and label only. */
  contains?: PackContains[]; worksWith?: string[]; /** The names of its automation flows. */ flows?: string[]; partner?: boolean; published?: string; firstSteps?: boolean; topics?: string[]; featured?: FeaturedPlace;
  /** The paths of its pictures under the Marketplace's address (spec 0143); absent from an older Marketplace. */
  icon?: string;
  screenshots?: ListedScreenshot[];
  /** Counts and the rating (spec 0141); all absent from an older Marketplace. */
  installs?: number;
  favourites?: number;
  ratingCount?: number;
  ratingAverage?: number;
  commentCount?: number;
  /** What a partner asks for it; absent is free. Shown, never charged. */
  price?: PackPrice; priceDescription?: string; trialDays?: number;
};
/** A screenshot as a listing names it: its path, what it shows, and whether it is of a phone screen. */
export type ListedScreenshot = { path: string; alt?: string; phone?: boolean };
/** A signed download of one version (`ziffr.pack-download/1`). */
export type MarketplaceDownload = { format: typeof DOWNLOAD_FORMAT; file: string; statement: string; signature: string; revocations?: VersionAnswer["revocations"]; flows?: CarriedFlow[] };
/** A Featured Pack's place among the featured ones and the moderator's line saying why. */
export type FeaturedPlace = { rank: number; line: string };
/** What a search asks for: its words, the asker's version, one value for each filter, one tag and one size of screen. */
export type MarketplaceSearch = { q?: string; ziffr?: string; function?: string; industry?: string; size?: string; customer?: string; tag?: string; madeFor?: PackSize; firstSteps?: boolean };
/** The signed statement about one file, as read from its text. */
export type PackStatement = { format: typeof STATEMENT_FORMAT; id: string; version: string; sha256: string; key: string; signed: string; reviewed: boolean; partner?: string };
/** A statement with its signature, as an answer carries a revocation. */
export type SignedText = { statement: string; signature: string };
/** The answer for one version of a Pack. */
export type VersionAnswer = { file: string; flows?: CarriedFlow[]; revocations?: SignedText[]; partner?: string } & SignedText;
/** What a person who agreed to it sends about themselves to the partner who published a Starter Kit. */
export type PartnerLead = { id: string; name: string; email: string; consent: true; partner: string; trialEndsOn?: string };
/** A withdrawal statement, as read from its text: a Pack withdrawn with its reason, or a withdrawal taken back. */
export type PackWithdrawal = { format: typeof WITHDRAWAL_FORMAT; id: string; sequence: number; key: string; signed: string } & ({ state: "withdrawn"; reason: string } | { state: "restored" });
/** The answer to the updates question. */
export type UpdatesAnswer = { updates: { id: string; version: string }[]; withdrawals?: SignedText[]; revocations?: SignedText[] };
/** A revocation that holds: the key it takes out of use, and the reserve key that signed it. */
export type Revocation = { key: string; by: string; signed: string };
/** The public keys a reader trusts, each base64 of the raw 32 bytes, by its part. */
export type MarketplaceKeys = { signing: readonly string[]; reserve: readonly string[] };

// The raw key wrapped as SubjectPublicKeyInfo: the fixed Ed25519 prefix, then the 32 bytes.
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/** A trusted key read: its id and the key to verify with, or null when it is not 32 bytes in base64. */
function readKey(base64: string): { id: string; key: KeyObject } | null {
  try {
    const raw = Buffer.from(base64, "base64");
    if (raw.length !== 32) return null;
    return { id: createHash("sha256").update(raw).digest("hex").slice(0, 32), key: createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" }) };
  } catch {
    return null;
  }
}

/** A public key's id, as statements name it, or null when the text is not a key. */
export const marketplaceKeyId = (publicKey: string): string | null => readKey(publicKey)?.id ?? null;

/** The SHA-256 of a Pack file's bytes, in hex, as a statement names it. */
export const packSha256 = (file: string): string => createHash("sha256").update(file, "utf8").digest("hex");

/** The key of `keys` whose signature of the text's exact bytes holds, or null. */
function signer(text: string, signature: string, keys: readonly string[]): string | null {
  if (typeof text !== "string" || typeof signature !== "string" || !new RegExp(SIGNATURE.pattern!).test(signature)) return null;
  const bytes = Buffer.from(text, "utf8");
  const sig = Buffer.from(signature, "base64");
  for (const k of keys.map(readKey)) {
    try { if (k && verify(null, bytes, k.key, sig)) return k.id; } catch { /* A key that cannot verify signs nothing. */ }
  }
  return null;
}

/** A signed statement's text read and held to its schema; a field given twice is refused, so one text says one thing. */
function readSigned<T>(text: string, s: Schema): FormatCheck<T> {
  const parsed = parseJson(text, { maxBytes: MARKETPLACE_CONTRACT.statementBytes, maxDepth: 3 });
  if (!parsed.ok) return parsed;
  const problems = checkSchema(s, parsed.value, parsed.lines);
  return problems.length ? { ok: false, problems } : { ok: true, value: parsed.value as T };
}

/** A revocation that holds: signed by a trusted reserve key, well formed, and naming a key that is not a reserve key.
 * Null for any other, a signing key's own revocation included. */
export function checkRevocation(entry: SignedText, keys: MarketplaceKeys): Revocation | null {
  const by = signer(entry?.statement, entry?.signature, keys.reserve);
  if (!by) return null;
  const read = readSigned<{ key: string; signed: string }>(entry.statement, MARKETPLACE_SCHEMAS.revocation);
  if (!read.ok || keys.reserve.some((k) => marketplaceKeyId(k) === read.value.key)) return null;
  return { key: read.value.key, by, signed: read.value.signed };
}

// Whether a key may sign statements about Packs now: a signing key not revoked, or a reserve key that has revoked one.
const maySign = (by: string, keys: MarketplaceKeys, revoked: readonly Pick<Revocation, "key" | "by">[]) =>
  !revoked.some((r) => r.key === by) && (keys.signing.some((k) => marketplaceKeyId(k) === by) || revoked.some((r) => r.by === by));

/** A withdrawal statement that holds: signed by a trusted key that may sign, naming that key, and well formed. Null for
 * any other. Whether it is newer than one seen before is the reader's to compare, by its sequence. */
export function checkWithdrawal(entry: SignedText, keys: MarketplaceKeys, revoked: readonly Pick<Revocation, "key" | "by">[]): PackWithdrawal | null {
  if (typeof entry?.statement !== "string" || !isWholeText(entry.statement)) return null;
  const by = signer(entry.statement, entry.signature, [...keys.signing, ...keys.reserve]);
  if (!by || !maySign(by, keys, revoked)) return null;
  const read = readSigned<PackWithdrawal>(entry.statement, MARKETPLACE_SCHEMAS.withdrawal);
  return read.ok && read.value.key === by ? read.value : null;
}

/** Why a signed file is not taken: the file is not whole text; no trusted key signed the statement; the key is revoked;
 * a reserve key signed before it took any key out of use; the statement is not one this reader knows; or it is about
 * another file. */
export type StatementRefusal = "file" | "signature" | "revoked" | "reserve" | "statement" | "other-file";

/** Whether a version answer's statement holds for its file: signed by a trusted key that may sign (a signing key not
 * revoked, or a reserve key that has revoked one), naming that key, the id and version asked for, and the file's hash. */
export function verifyPackStatement(answer: { file: string } & SignedText, asked: { id: string; version: string }, keys: MarketplaceKeys, revoked: readonly Pick<Revocation, "key" | "by">[]): { ok: true; statement: PackStatement } | { ok: false; refusal: StatementRefusal } {
  const refused = (refusal: StatementRefusal) => ({ ok: false as const, refusal });
  // Before anything is hashed.
  if (!isWholeText(answer.file)) return refused("file");
  const by = signer(answer.statement, answer.signature, [...keys.signing, ...keys.reserve]);
  if (!by) return refused("signature");
  if (revoked.some((r) => r.key === by)) return refused("revoked");
  if (!maySign(by, keys, revoked)) return refused("reserve");
  const read = readSigned<PackStatement>(answer.statement, MARKETPLACE_SCHEMAS.statement);
  if (!read.ok || read.value.key !== by) return refused("statement");
  const s = read.value;
  if (s.id !== asked.id || s.version !== asked.version || s.sha256 !== packSha256(answer.file)) return refused("other-file");
  return { ok: true, statement: s };
}

/** The path of a search under the Marketplace's address: its words, and each parameter given, every value encoded. */
export function marketplaceSearchPath(search: MarketplaceSearch): string {
  const given = (["ziffr", "function", "industry", "size", "customer", "tag", "madeFor"] as const).flatMap((name) => (search[name] ? [[name, search[name]!]] : []));
  const params = [["q", search.q ?? ""], ...given, ...(search.firstSteps ? [["firstSteps", "true"]] : [])];
  // Half a character, such as a cut leaves behind, cannot be encoded: it is replaced.
  return `v1/packs?${params.map(([name, value]) => `${name}=${encodeURIComponent(value.replace(/\p{Cs}/gu, "\uFFFD"))}`).join("&")}`;
}

/** What a listing says beyond what it must, as a reader takes it from an answer it does not trust: unknown audience
 * keys, malformed tags, unknown sizes of screen, a malformed description and a malformed featured place are dropped, never the listing. That no more than a few Packs are
 * featured is the reader's to hold over the whole list. */
export function listedExtras(listing: unknown): Pick<MarketplaceListing, "description" | "audience" | "contains" | "worksWith" | "flows" | "partner" | "published" | "tags" | "madeFor" | "firstSteps" | "topics" | "featured" | "icon" | "screenshots" | "installs" | "favourites" | "ratingCount" | "ratingAverage" | "commentCount"> {
  const o = (listing && typeof listing === "object" ? listing : {}) as Record<string, unknown>;
  const audience = knownAudience(o.audience);
  const tags = knownPackTags(o.tags);
  const contains = knownContains(o.contains);
  const worksWith = knownWorksWith(o.worksWith);
  const flows = (Array.isArray(o.flows) ? o.flows.slice(0, PACK_FLOW_LIMITS.flows) : []).filter((n): n is string => typeof n === "string" && !checkSchema(LISTING.properties!.flows!.items!, n).length);
  const madeFor = knownMadeFor(o.madeFor);
  const topics = Array.isArray(o.topics) ? [...new Set(o.topics.slice(0, MARKETPLACE_CONTRACT.keys).filter((t): t is string => checkSchema(LISTED_KEY, t).length === 0))] : [];
  const featured = checkSchema(FEATURED, o.featured).length ? null : (o.featured as FeaturedPlace);
  const description = o.description !== undefined && checkSchema(LISTING.properties!.description!, o.description).length === 0 ? (o.description as string) : null;
  const icon = o.icon !== undefined && checkSchema(PICTURE, o.icon).length === 0 ? (o.icon as string) : null;
  const screenshots = (Array.isArray(o.screenshots) ? o.screenshots.slice(0, MARKETPLACE_CONTRACT.keys) : []).flatMap((x: unknown) => {
    const shot = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    if (checkSchema(PICTURE, shot.path).length) return [];
    const alt = shot.alt !== undefined && checkSchema(SCREENSHOT.properties!.alt!, shot.alt).length === 0 ? (shot.alt as string) : null;
    return [{ path: shot.path as string, ...(alt ? { alt } : {}), ...(shot.phone === true ? { phone: true } : {}) }];
  }).slice(0, MARKETPLACE_CONTRACT.screenshots);
  const counts: Pick<MarketplaceListing, "installs" | "favourites" | "ratingCount" | "ratingAverage" | "commentCount"> = {};
  for (const k of ["installs", "favourites", "ratingCount", "commentCount"] as const) if (Number.isSafeInteger(o[k]) && (o[k] as number) >= 0) counts[k] = o[k] as number;
  if (counts.ratingCount && typeof o.ratingAverage === "number" && o.ratingAverage >= 1 && o.ratingAverage <= 5) counts.ratingAverage = o.ratingAverage;
  return {
    ...counts,
    ...(description ? { description } : {}),
    ...(audience ? { audience } : {}),
    ...(contains.length ? { contains } : {}),
    ...(worksWith.length ? { worksWith } : {}),
    ...(flows.length ? { flows } : {}),
    ...(o.partner === true ? { partner: true } : {}),
    ...(o.published !== undefined && checkSchema(MOMENT, o.published).length === 0 ? { published: o.published as string } : {}),
    ...(tags.length ? { tags } : {}),
    ...(madeFor.length ? { madeFor } : {}),
    ...(o.firstSteps === true ? { firstSteps: true } : {}),
    ...(topics.length ? { topics } : {}),
    ...(featured ? { featured: { rank: featured.rank, line: featured.line } } : {}),
    ...(icon ? { icon } : {}),
    ...(screenshots.length ? { screenshots } : {}),
  };
}

/** The path of a version's answer under the Marketplace's address, or null when the id or version is not one. */
export const marketplaceVersionPath = (id: string, version: string): string | null =>
  ID.test(id) && VERSION.test(version) ? `v1/packs/${id}/versions/${version}` : null;

/** Where a Ziffr server sends an anonymous Signal. */
export const MARKETPLACE_SIGNALS_PATH = "v1/signals";

/** Where an Installation sends its daily message (spec 0070). */
export const MARKETPLACE_INSTALLATIONS_PATH = "v1/installations";
/** The path of a page of a Starter Kit's Comments, or null when the id is not one. */
export const marketplaceCommentsPath = (id: string, page = 1): string | null =>
  checkSchema(ID_RULE, id).length || !Number.isInteger(page) || page < 1 || page > 9_999 ? null : `v1/packs/${id}/comments${page > 1 ? `?page=${page}` : ""}`;

/** Where the lead of a person who agreed to it is sent after an install. */
export const MARKETPLACE_LEAD_PATH = "v1/leads";

/** The path of a Pack's web page under the Marketplace's address, or null when the id is not one. */
export const marketplacePackPath = (id: string): string | null => (ID.test(id) ? `packs/${id}` : null);

/** The path of the form that reports a Pack, with the version meant, or null when the id or version is not one. */
export const marketplaceReportPath = (id: string, version: string): string | null =>
  ID.test(id) && VERSION.test(version) ? `packs/${id}/report?version=${version}` : null;

/** One thing the publication checks found in a file. */
export type StatusFinding = { path: string; line?: number; message: string };
/** Where a Hand-over stands, with what is said about its file in each state. */
export type HandOverStatus =
  | ({ id: string; version: string; sha256: string } & (
      | { state: "waiting-for-person" | "waiting-for-signer" | "waiting-for-release" | "published" }
      | { state: "held"; reasons: string[] }
      | { state: "refused"; findings: StatusFinding[] }
      | { state: "withdrawn"; reason: string }
    ))
  | { state: "expired" };

const CONTROLS = new RegExp(`[${APP_REFUSED}]`, "gu");
const clipped = (text: string, max: number) => [...text.replace(CONTROLS, " ")].slice(0, max).join("");

/** Problems of a file as a status answer carries them: the first ones, each cut to the contract's lengths, with
 * characters it refuses turned into spaces. */
export const statusFindings = (problems: readonly Problem[]): StatusFinding[] =>
  problems.slice(0, MARKETPLACE_CONTRACT.findings).map((p) => ({
    path: clipped(p.path, MARKETPLACE_CONTRACT.findingPath),
    ...(p.line ? { line: p.line } : {}),
    message: clipped(p.message, MARKETPLACE_CONTRACT.findingMessage),
  }));

/** A Signal as a Ziffr server sends it. */
export type MarketplaceSignal = { kit: string; signal: "installed" | "favourited" | "unfavourited" };
/** A Comment or Reply as a Marketplace answers it. */
export type MarketplaceReply = { id: number; name: string; byAuthor: boolean; at: string; text: string };
/** A page of a Starter Kit's Comments as a Marketplace answers it. */
export type MarketplaceComments = { comments: (MarketplaceReply & { replies: MarketplaceReply[] })[]; total: number; more: boolean; writeAt: string };

/** The kinds of answers a service sends, and the requests it receives. */
export type MarketplaceAnswerKind = "searchRequest" | "packs" | "version" | "updates" | "updatesRequest" | "status" | "statusRequest" | "leadRequest" | "signalRequest" | "installationRequest" | "comments" | "download";

/** The problems of a version answer that a schema cannot say: the file is a free or priced Pack Ziffr installs, and the statement
 * is about it; with trusted keys, also that its signature and every revocation hold. */
function versionProblems(v: VersionAnswer, keys: MarketplaceKeys | undefined, at: (path: string, message: string) => void): void {
  // Refused before anything is hashed: its SHA-256 would be another text's too.
  if (!isWholeText(v.file)) return at("file", "holds half a character (a lone surrogate), so it is not the text of a file.");
  if (Buffer.byteLength(v.file) > PACK_LIMITS.bytes) at("file", `is more than ${PACK_LIMITS.bytes.toLocaleString("en")} bytes.`);
  const pack = checkPack(v.file);
  if (!pack.ok) at("file", `is not a Starter Kit Ziffr installs: ${pack.problems[0].path} ${pack.problems[0].message}`.trim());
  else if (!FREE_LICENSES.includes(pack.pack.license) && !pack.pack.price) at("file", "has a paid license and names no price.");
  if (pack.ok) {
    const flows = checkCarriedFlows(pack.pack, v.flows);
    if (!flows.ok) at("flows", flows.problem);
  }
  const read = readSigned<PackStatement>(v.statement, MARKETPLACE_SCHEMAS.statement);
  if (!read.ok) return read.problems.forEach((p) => at(under("statement", p).path, p.message));
  const s = read.value;
  if (s.sha256 !== packSha256(v.file)) at("statement.sha256", "is not the SHA-256 of the file.");
  if (pack.ok && (s.id !== pack.pack.id || s.version !== pack.pack.version)) at("statement.id", "and version are not the file's.");
  if (!keys) return;
  const revoked = (v.revocations ?? []).flatMap((r) => checkRevocation(r, keys) ?? []);
  const held = verifyPackStatement(v, s, keys, revoked);
  if (!held.ok && held.refusal !== "other-file") at("signature", `does not hold (${held.refusal}).`);
}

/** The problems of an updates answer's withdrawal statements: each reads as one, one for a Pack, no update offered for
 * a withdrawn Pack; with trusted keys, also that each holds, counting the answer's own revocations. */
function withdrawalProblems(v: UpdatesAnswer, keys: MarketplaceKeys | undefined, at: (path: string, message: string) => void): void {
  const revoked = keys ? (v.revocations ?? []).flatMap((r) => checkRevocation(r, keys) ?? []) : [];
  const seen = new Set<string>();
  for (const [n, entry] of (v.withdrawals ?? []).entries()) {
    const path = `withdrawals[${n}]`;
    const read = readSigned<PackWithdrawal>(entry.statement, MARKETPLACE_SCHEMAS.withdrawal);
    if (!read.ok) { read.problems.forEach((p) => at(under(`${path}.statement`, p).path, p.message)); continue; }
    const { id, state } = read.value;
    if (seen.has(id)) at(`${path}.statement.id`, `“${id}” is listed twice.`);
    seen.add(id);
    if (state === "withdrawn" && v.updates.some((u) => u.id === id)) at(`${path}.statement.id`, "is offered an update too; a withdrawn Starter Kit has none.");
    if (keys && !checkWithdrawal(entry, keys, revoked)) at(path, "is not a statement signed by a key that may sign.");
  }
}

/** The problems of a status answer that a schema cannot say: which states a Pack without a handle may be in, and
 * that only Ziffr's own Packs wait for a release. */
function statusProblems(v: HandOverStatus, at: (path: string, message: string) => void): void {
  if (v.state === "expired") return;
  const handle = v.id.split("/")[0];
  if (handle === UNCHOSEN_HANDLE && v.state !== "waiting-for-person" && v.state !== "refused") at("id", "has no handle yet, which only a version nobody confirmed or a refused one may.");
  if (v.state === "waiting-for-release" && handle !== "ziffr") at("state", "is for Starter Kits under “ziffr/” only.");
}

/** Reads a status answer for the Hand-over of `file`, the exact text that was handed over. Beyond the contract it must
 * be about that file: the same version, the same id (or a handle put in the place of `UNCHOSEN_HANDLE`) and the
 * SHA-256 of the bytes that follow from it. `file` in the result is the text as the Marketplace now holds it. */
export function checkHandOverStatus(text: string, file: string): { ok: true; value: HandOverStatus; file: string } | { ok: false; problems: Problem[] } {
  const read = checkMarketplaceAnswer<HandOverStatus>("status", text);
  if (!read.ok) return read;
  const s = read.value;
  if (s.state === "expired") return { ok: true, value: s, file };
  const refused = (path: string, message: string) => ({ ok: false as const, problems: [{ path, line: null, message }] });
  const sent = packNaming(file);
  if (!sent) return refused("", "The file handed over names no id and version.");
  const held = s.id === sent.id ? file : packWithHandle(file, s.id.split("/")[0]);
  if (held === null || packNaming(held)?.id !== s.id) return refused("id", "is not the id of the file handed over.");
  if (s.version !== sent.version) return refused("version", "is not the version of the file handed over.");
  if (s.sha256 !== packSha256(held)) return refused("sha256", "is not the SHA-256 of the file handed over.");
  return { ok: true, value: s, file: held };
}

/** Holds one answer, or a request, to the contract: what a service runs on what it sends, so Ziffr takes it.
 * With `keys`, signatures and revocations are verified too. */
export function checkMarketplaceAnswer<T = unknown>(kind: MarketplaceAnswerKind, text: string, keys?: MarketplaceKeys): FormatCheck<T> {
  const c = MARKETPLACE_CONTRACT;
  const maxBytes = { searchRequest: c.searchRequestBytes, packs: c.listBytes, version: c.versionBytes, updates: c.updatesBytes, updatesRequest: c.listBytes, status: c.statusBytes, statusRequest: c.statusRequestBytes, leadRequest: c.leadRequestBytes, signalRequest: c.signalRequestBytes, installationRequest: c.installationRequestBytes, comments: c.commentsBytes, download: c.versionBytes }[kind];
  const parsed = parseJson(text, { maxBytes, maxDepth: 6 });
  if (!parsed.ok) return parsed;
  const problems: Problem[] = checkSchema(MARKETPLACE_SCHEMAS[kind], parsed.value, parsed.lines);
  if (problems.length) return { ok: false, problems };
  const at = (path: string, message: string) => void problems.push({ path, line: parsed.lines.get(path) ?? null, message });
  const once = (path: string, ids: string[]) => ids.forEach((id, n) => { if (ids.indexOf(id) !== n) at(`${path}[${n}].id`, `“${id}” is listed twice.`); });
  const value = parsed.value as { packs?: MarketplaceListing[]; installed?: { id: string }[] } & Partial<UpdatesAnswer>;
  if (kind === "packs") {
    once("packs", value.packs!.map((p) => p.id));
    const ranks = new Set<number>();
    value.packs!.forEach((p, n) => {
      if (!FREE_LICENSES.includes(p.license) && !p.price) at(`packs[${n}].license`, "is a paid license; only free or priced Starter Kits are offered.");
      if (p.tags) checkPackTags(p.tags, (path, message) => at(`packs[${n}].${path}`, message));
      if (p.madeFor) checkMadeFor(p.madeFor, (path, message) => at(`packs[${n}].${path}`, message));
      if (p.featured && ranks.has(p.featured.rank)) at(`packs[${n}].featured.rank`, `${p.featured.rank} is given to two Starter Kits.`);
      if (p.featured) ranks.add(p.featured.rank);
    });
  } else if (kind === "version" || kind === "download") {
    versionProblems(parsed.value as VersionAnswer, keys, at);
  } else if (kind === "updates") {
    once("updates", value.updates!.map((p) => p.id));
    withdrawalProblems(value as UpdatesAnswer, keys, at);
    if (keys) for (const [n, r] of (value.revocations ?? []).entries()) if (!checkRevocation(r, keys)) at(`revocations[${n}]`, "is not a revocation signed by a reserve key.");
  } else if (kind === "updatesRequest") {
    once("installed", value.installed!.map((p) => p.id));
  } else if (kind === "status") {
    statusProblems(parsed.value as HandOverStatus, at);
  }
  return problems.length ? { ok: false, problems } : { ok: true, value: parsed.value as T };
}
