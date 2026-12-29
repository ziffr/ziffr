// Publishing a Pack on a Marketplace (spec 0073, GLOSSARY: Marketplace, Hand-over, Status Key): the form a person's
// browser sends, the one message the Marketplace's window answers with, and the one change a Marketplace may make to a
// file. A page and a server both use it, so it imports nothing of Node's: `@ziffr/pack/marketplace-publish`. The
// status question and its answer are in `marketplace.ts`. The reasons for each rule are in docs/reference/marketplace.md.
// Security: both directions are untrusted. The form carries no cookie and no Ziffr credential; the message is taken
// only from the window that was opened, at the Marketplace's origin, for the hand-over that is waiting; each is held to
// a size and an exact shape before anything is read.
// What the Marketplace's upload check calls on a handed-over file, after `checkPack` (spec 0140).
export { classificationProblem } from "./audience.js";
export { packContains, packWorksWith } from "./classify.js";
import { isWholeText } from "./file-text.js";
import { checkSchema, parseJson, type FormatCheck, type Schema } from "./json-check.js";
import { PACK_FLOW_LIMITS, PACK_LIMITS, PACK_SCHEMA } from "./pack.js";
import type { CarriedFlow } from "./carried-flows.js";

/** The format of the form that hands a Pack file to a Marketplace. */
export const HAND_OVER_FORMAT = "ziffr.pack-hand-over/1";
/** The format of the message that carries a Status Key back to the page that handed the file over. */
export const STATUS_KEY_FORMAT = "ziffr.pack-status-key/1";
/** The path, under the Marketplace's address, that the hand-over form is posted to. */
export const HAND_OVER_PATH = "publish";
/** The handle of a Pack id whose publisher has none yet; the Marketplace puts theirs in its place and gives it to nobody. */
export const UNCHOSEN_HANDLE = "unpublished";

/** The limits of a hand-over: bytes of the file, of the whole form body and of the message, characters of an origin, and
 * the seconds a Marketplace keeps a file nobody confirmed. */
export const HAND_OVER_LIMITS = {
  fileBytes: PACK_LIMITS.bytes,
  /** The flows as JSON, where escaping can double their bytes. */
  flowsBytes: PACK_FLOW_LIMITS.totalBytes * 2 + 4_096,
  /** The file and its flows in base64url, which is four characters for three bytes, beside three short fields. */
  bodyBytes: Math.ceil(((PACK_LIMITS.bytes + PACK_FLOW_LIMITS.totalBytes * 2 + 4_096) * 4) / 3) + 1_024,
  messageBytes: 512,
  origin: 300,
  unconfirmedSeconds: 3_600,
} as const;

/** A nonce or a Status Key: 32 random bytes in base64url. */
export const TOKEN: Schema = { type: "string", pattern: "^[A-Za-z0-9_-]{43}$", description: "43 characters of base64url: 32 random bytes" };

// https anywhere, or http on the machine the browser runs on. `isHandOverOrigin` also asks that it is written as a
// browser writes an origin.
const ORIGIN_PATTERN = "^(?:https://(?:[a-z0-9_.\\-]+|\\[[0-9a-f:.]+\\])|http://(?:localhost|127\\.0\\.0\\.1|\\[::1\\]))(?::[0-9]{1,5})?$";

/** The schemas of the two things that cross between a page and a Marketplace's window. */
export const HAND_OVER_SCHEMAS = {
  handOver: {
    title: "Marketplace: POST publish (the hand-over form)",
    description: "The fields of an application/x-www-form-urlencoded form that a person's browser posts into a new window, each once and no other.",
    type: "object",
    properties: {
      format: { const: HAND_OVER_FORMAT },
      pack: { type: "string", minLength: 1, maxLength: Math.ceil((PACK_LIMITS.bytes * 4) / 3), pattern: "^[A-Za-z0-9_-]+$", description: "the Pack file's bytes in UTF-8, in base64url without padding" },
      origin: { type: "string", maxLength: HAND_OVER_LIMITS.origin, pattern: ORIGIN_PATTERN, description: "the origin of the page that sends the form, over https or on localhost" },
      nonce: TOKEN,
      flows: { type: "string", minLength: 1, maxLength: Math.ceil(((PACK_FLOW_LIMITS.totalBytes * 2 + 4_096) * 4) / 3), pattern: "^[A-Za-z0-9_-]+$", description: "Only for a file that lists flows (ziffr.pack/9): a JSON array of {file, text}, in UTF-8, in base64url without padding." },
    },
    required: ["format", "pack", "origin", "nonce"],
    additionalProperties: false,
  },
  statusKeyMessage: {
    title: `Marketplace: the window's message (${STATUS_KEY_FORMAT})`,
    description: "A JSON text the Marketplace's window sends with postMessage to the page that opened it, at the origin the form came from.",
    type: "object",
    properties: { format: { const: STATUS_KEY_FORMAT }, nonce: TOKEN, statusKey: TOKEN },
    required: ["format", "nonce", "statusKey"],
    additionalProperties: false,
  },
} as const satisfies Record<string, Schema>;

/** The fields of the hand-over form. */
export type HandOverFields = { format: typeof HAND_OVER_FORMAT; pack: string; origin: string; nonce: string; flows?: string };
/** A hand-over read: the file's exact text, the origin it came from and the sender's nonce. */
export type HandOver = { file: string; origin: string; nonce: string; flows?: CarriedFlow[] };

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  // In pieces: one call takes only so many arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The text of base64url that was made of UTF-8 text, or null: only the one spelling that encoding gives is taken.
function textOfBase64Url(value: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    return toBase64Url(bytes) === value ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) : null;
  } catch {
    return null;
  }
}

/** A new nonce for one hand-over, from the platform's secure random numbers. A Status Key has the same shape. */
export const newToken = (): string => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

/** Whether a text is an origin a hand-over may name: written exactly as a browser writes it, over https, or over http on
 * localhost. Over http elsewhere, anyone on the way could rewrite the page and hand over a file under its address. */
export function isHandOverOrigin(origin: string): boolean {
  if (origin.length > HAND_OVER_LIMITS.origin || !new RegExp(ORIGIN_PATTERN).test(origin)) return false;
  try {
    return new URL(origin).origin === origin;
  } catch {
    return false;
  }
}

const refuse = (path: string, message: string) => ({ ok: false as const, problems: [{ path, line: null, message }] });

/** The fields of the form that hands `file` over from a page at `origin`, or why it cannot be sent. The file travels in
 * base64url because a browser rewrites the line breaks of a text field, which would change the file and its SHA-256. */
export function handOverFields(file: string, origin: string, nonce: string, flows: CarriedFlow[] = []): FormatCheck<HandOverFields> {
  if (!isWholeText(file)) return refuse("pack", "holds half a character (a lone surrogate), so it is not the text of a file.");
  const bytes = new TextEncoder().encode(file);
  if (!bytes.length || bytes.length > HAND_OVER_LIMITS.fileBytes) return refuse("pack", `must be 1 to ${HAND_OVER_LIMITS.fileBytes.toLocaleString("en")} bytes.`);
  if (!isHandOverOrigin(origin)) return refuse("origin", "must be an origin over https, or on localhost.");
  const carried = new TextEncoder().encode(flows.length ? JSON.stringify(flows.map(({ file, text }) => ({ file, text }))) : "");
  if (carried.length > HAND_OVER_LIMITS.flowsBytes) return refuse("flows", "The flows are too large.");
  const value: HandOverFields = { format: HAND_OVER_FORMAT, pack: toBase64Url(bytes), origin, nonce, ...(flows.length ? { flows: toBase64Url(carried) } : {}) };
  const problems = checkSchema(HAND_OVER_SCHEMAS.handOver, value);
  return problems.length ? { ok: false, problems } : { ok: true, value };
}

/** What a Marketplace reads from a hand-over request: its body (urlencoded) and its `Origin` header. The header must be
 * the origin the form names, so that in a browser the Status Key can go only to the site that sent the file. A program
 * can write any header: who may continue a Hand-over is decided by the cookie the Marketplace sets on its answer (see
 * the contract). This holds the transport only; the file is still to be checked (`checkPack`), and its flows against it
 * (`checkCarriedFlows`, which also refuses a file that lists flows and came without them). */
export function readHandOver(body: string, originHeader: string | null): FormatCheck<HandOver> {
  // Bytes, not characters. The length comes first, as it is never more than the bytes and costs nothing.
  if (body.length > HAND_OVER_LIMITS.bodyBytes || new TextEncoder().encode(body).length > HAND_OVER_LIMITS.bodyBytes) return refuse("", `The form is more than ${HAND_OVER_LIMITS.bodyBytes.toLocaleString("en")} bytes.`);
  // Counted before the body is taken apart, so a body of very many fields costs nothing.
  const names = Object.keys(HAND_OVER_SCHEMAS.handOver.properties);
  if (body.split("&", names.length + 1).length > names.length) return refuse("", "The form has too many fields.");
  const given = [...new URLSearchParams(body)];
  if (new Set(given.map(([name]) => name)).size !== given.length) return refuse("", "A field is given twice.");
  const fields = Object.fromEntries(given);
  const problems = checkSchema(HAND_OVER_SCHEMAS.handOver, fields);
  if (problems.length) return { ok: false, problems };
  const { pack, origin, nonce, flows: sent } = fields as HandOverFields;
  if (!isHandOverOrigin(origin)) return refuse("origin", "is not written as a browser writes an origin.");
  if (originHeader !== origin) return refuse("origin", "is not the origin the request came from.");
  const file = textOfBase64Url(pack);
  if (file === null) return refuse("pack", "is not UTF-8 text in base64url.");
  if (new TextEncoder().encode(file).length > HAND_OVER_LIMITS.fileBytes) return refuse("pack", `is more than ${HAND_OVER_LIMITS.fileBytes.toLocaleString("en")} bytes.`);
  if (sent === undefined) return { ok: true, value: { file, origin, nonce } };
  const text = textOfBase64Url(sent);
  const parsed = text === null ? null : parseJson(text, { maxBytes: HAND_OVER_LIMITS.flowsBytes, maxDepth: 3 });
  const flows = parsed?.ok ? parsed.value : null;
  const shaped = (f: unknown) => !!f && typeof (f as CarriedFlow).file === "string" && typeof (f as CarriedFlow).text === "string";
  if (!Array.isArray(flows) || flows.length > PACK_FLOW_LIMITS.flows || !flows.every(shaped)) return refuse("flows", "is not a list of flows.");
  return { ok: true, value: { file, origin, nonce, flows: flows as CarriedFlow[] } };
}

/** The message a Marketplace's window sends to the page that handed a file over. */
export const statusKeyMessage = (nonce: string, statusKey: string): string => JSON.stringify({ format: STATUS_KEY_FORMAT, nonce, statusKey });

/** The Status Key a `message` event carries for the hand-over that is waiting, or null for every other event. All of it
 * must hold: the event comes from the window that was opened, at the origin of the Marketplace's address, and its data
 * is the message's JSON text with this hand-over's nonce. Of several that hold, the latest counts. */
export function readStatusKeyMessage(
  event: { origin: string; source: unknown; data: unknown },
  waiting: { marketplace: string; window: unknown; nonce: string },
): string | null {
  if (!waiting.window || event.source !== waiting.window) return null;
  let origin: string;
  try {
    origin = new URL(waiting.marketplace).origin;
  } catch {
    return null;
  }
  // "null" is the origin of every sandboxed or local page alike, so it never stands for the Marketplace.
  if (origin === "null" || event.origin !== origin || typeof event.data !== "string") return null;
  const parsed = parseJson(event.data, { maxBytes: HAND_OVER_LIMITS.messageBytes, maxDepth: 2 });
  if (!parsed.ok || checkSchema(HAND_OVER_SCHEMAS.statusKeyMessage, parsed.value).length) return null;
  const message = parsed.value as { nonce: string; statusKey: string };
  return message.nonce === waiting.nonce ? message.statusKey : null;
}

const ID = new RegExp(PACK_SCHEMA.properties!.id.pattern!);
const HANDLE = /^[a-z0-9][a-z0-9-]{0,38}$/;

/** The id and version a Pack file's text names, or null when it has no sound ones. */
export function packNaming(file: string): { id: string; version: string } | null {
  const parsed = parseJson(file, { maxBytes: PACK_LIMITS.bytes, maxDepth: PACK_LIMITS.depth });
  if (!parsed.ok) return null;
  const { id, version } = (parsed.value ?? {}) as { id?: unknown; version?: unknown };
  return typeof id === "string" && ID.test(id) && typeof version === "string" && new RegExp(PACK_SCHEMA.properties!.version.pattern!).test(version) ? { id, version } : null;
}

/** The one change a Marketplace makes to a file: `UNCHOSEN_HANDLE` in its id replaced by the publisher's handle, every
 * other byte kept, so both sides get the same SHA-256. Null when the handle is not one, the file's handle is already
 * chosen, its id is not written once as plain JSON, or the result is no longer a file of at most 1 MiB. */
export function packWithHandle(file: string, handle: string): string | null {
  const named = packNaming(file);
  if (!named || !HANDLE.test(handle) || handle === UNCHOSEN_HANDLE || !named.id.startsWith(`${UNCHOSEN_HANDLE}/`)) return null;
  const id = `${handle}/${named.id.slice(UNCHOSEN_HANDLE.length + 1)}`;
  const around = file.split(JSON.stringify(named.id));
  if (around.length !== 2) return null;
  const changed = around.join(JSON.stringify(id));
  return packNaming(changed)?.id === id ? changed : null;
}
