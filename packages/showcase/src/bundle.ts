// The Showcase bundle over HTTP (GLOSSARY: Showcase File): a folder as one body, either a zip or a JSON object of files. These pure functions
// read it without trusting it, pack it, and give it a digest; the client runs the same code as the server, so a mistake is found
// before the upload (spec 0101 decision 15). The body is untrusted input (AGENTS.md rule 4): sizes, counts, paths and names are bounded, and
// every refusal is a plain sentence with a fix. No files, no database; only `fflate` for the zip bytes.
import { zipSync } from "fflate";
import { readZip, type ZipCaps } from "./bundle-zip.js";

/** The caps of a bundle (spec 0101 decision 15). */
export const BUNDLE_LIMITS = {
  /** The body as sent, zip or JSON. */
  bodyBytes: 5_000_000,
  /** All files together, unpacked. */
  totalBytes: 20_000_000,
  /** Entries, folders and ignored files included. */
  files: 200,
  /** One file, unpacked. */
  fileBytes: 2_000_000,
  /** A whole path. */
  pathLength: 100,
  /** One file may unpack to at most this many times its packed size (checked for files over 64 KB). */
  ratio: 100,
} as const;

/** One mistake in a bundle: what it is (a short code), the path it is about, a plain sentence and what to do. */
export type BundleError = { code: string; path?: string; message: string; fix: string };

/** A bundle read well: the files the format names, by path in sorted order, and the paths that were ignored. */
export type Bundle = { files: Map<string, Uint8Array>; ignored: string[] };

/** The answer of `readBundle`: the files, or every mistake found. */
export type BundleRead = ({ ok: true } & Bundle) | { ok: false; errors: BundleError[] };

/** The two shapes a bundle travels in. */
export type BundleShape = "zip" | "json";

const KNOWN = ["showcase.json", "brief.md"];
const LOGO = /^logo\/[a-z0-9][a-z0-9._-]{0,63}\.(png|jpg|jpeg)$/;
const LOGO_LIKE = /^logo\/.*\.(png|jpe?g)$/i;
const utf8 = new TextDecoder("utf-8", { fatal: true });
const sorted = <T>(entries: [string, T][]) => entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
const err = (code: string, message: string, fix: string, path?: string): BundleError => ({ code, message, fix, ...(path === undefined ? {} : { path }) });
/** A path for a sentence: cut short, and anything that is not plain printable ASCII shown as a question mark. */
const show = (s: string) => `“${(s.length > 60 ? `${s.slice(0, 57)}...` : s).replace(/[^\x20-\x7e]/g, "?")}”`;
const fileCount = (n: number) => err("too_many_files", `The bundle holds ${n} files; at most ${BUNDLE_LIMITS.files} are allowed.`, "Leave out what the Showcase does not need.");

/** The problem with a path as the zip or JSON names it, or undefined when it is a safe relative path of plain ASCII. */
function pathProblem(path: string): BundleError | undefined {
  const shown = path.replace(/[^\x20-\x7e]/g, "?").slice(0, 60);
  const bad = (code: string, message: string, fix = "Use a plain relative path such as logo/fund.png.") => err(code, message, fix, shown);
  if (path.length === 0) return bad("path_empty", "A file has no name.");
  if (path.length > BUNDLE_LIMITS.pathLength) return bad("path_long", `A path is longer than ${BUNDLE_LIMITS.pathLength} characters.`);
   
  if (/[\u0000-\u001f\u007f]/.test(path)) return bad("path_control", `The path ${show(path)} holds a control character.`);
  if (/[^\x20-\x7e]/.test(path)) return bad("path_ascii", `The path ${show(path)} holds a letter that is not plain ASCII.`, "Name the file with letters a to z, digits, dots and dashes.");
  if (path.includes("\\")) return bad("path_backslash", `The path ${show(path)} holds a backslash.`, "Use a forward slash between folders.");
  if (path.startsWith("/")) return bad("path_absolute", `The path ${show(path)} starts with a slash; paths must be relative to the folder.`);
  if (/^[A-Za-z]:/.test(path)) return bad("path_drive", `The path ${show(path)} starts with a drive letter; paths must be relative to the folder.`);
  for (const seg of path.split("/")) {
    if (seg === "..") return bad("path_traversal", `The path ${show(path)} climbs out of the folder with "..".`);
    if (seg === "." || seg === "") return bad("path_segment", `The path ${show(path)} has an empty or "." part.`);
  }
  return undefined;
}

/** Decides what a safe path is: kept, ignored, or a naming mistake (a name that is almost one the format names). */
function classify(path: string): "keep" | "ignore" | BundleError {
  if (KNOWN.includes(path) || LOGO.test(path)) return "keep";
  if (KNOWN.includes(path.toLowerCase()) || LOGO_LIKE.test(path))
    return err("name", `The file ${show(path)} is not named the way the format wants.`, "Use lower case letters, digits, dots and dashes, directly in logo/, such as logo/fund.png.", path);
  return "ignore";
}

/** Checks that a text file is UTF-8 without NUL; undefined when fine. */
function textProblem(path: string, bytes: Uint8Array): BundleError | undefined {
  let text: string;
  try { text = utf8.decode(bytes); } catch { return err("not_utf8", `${show(path)} is not text in UTF-8.`, "Save the file as UTF-8.", path); }
  if (text.includes("\u0000")) return err("nul", `${show(path)} holds a NUL character.`, "Remove it; a Showcase File is plain text.", path);
  return undefined;
}

/** Turns raw (path, bytes) pairs into a bundle: path rules, duplicates, case collisions, kept files, sizes. */
function assemble(raw: { path: string; bytes: Uint8Array }[], folders: string[]): BundleRead {
  const errors: BundleError[] = [];
  const seen = new Map<string, string>();
  const files = new Map<string, Uint8Array>();
  const ignored: string[] = [];
  let total = 0;
  for (const name of folders) { const p = pathProblem(name); if (p) errors.push(p); }
  for (const { path, bytes } of raw) {
    const problem = pathProblem(path);
    if (problem) { errors.push(problem); continue; }
    const before = seen.get(path.toLowerCase());
    if (before !== undefined) { errors.push(before === path ? err("duplicate", `The name ${show(path)} is in the bundle twice.`, "Keep one of them.", path) : err("case_collision", `${show(path)} and ${show(before)} differ only in upper and lower case.`, "Keep one of them.", path)); continue; }
    seen.set(path.toLowerCase(), path);
    if (bytes.length > BUNDLE_LIMITS.fileBytes) { errors.push(err("file_too_big", `${show(path)} is ${bytes.length.toLocaleString("en")} bytes; a file may weigh at most ${BUNDLE_LIMITS.fileBytes.toLocaleString("en")}.`, "Make the file smaller.", path)); continue; }
    total += bytes.length;
    const kind = classify(path);
    if (kind === "ignore") { ignored.push(path); continue; }
    if (kind !== "keep") { errors.push(kind); continue; }
    const text = path.endsWith(".json") || path.endsWith(".md") ? textProblem(path, bytes) : undefined;
    if (text) { errors.push(text); continue; }
    files.set(path, bytes);
  }
  if (total > BUNDLE_LIMITS.totalBytes) errors.push(err("too_big", `The files together are over ${BUNDLE_LIMITS.totalBytes.toLocaleString("en")} bytes.`, "Leave out what the Showcase does not need."));
  if (!files.has("showcase.json") && errors.length === 0) {
    const nested = ignored.find((p) => p.toLowerCase().endsWith("/showcase.json"));
    errors.push(err("no_showcase_json", "The bundle has no showcase.json.", nested ? `Zip the contents of the folder, not the folder itself (${show(nested)} is one level too deep).` : "Add the showcase.json file at the top of the folder."));
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, files: new Map(sorted([...files])), ignored: ignored.sort() };
}

/** The base64 text of bytes, as a JSON bundle carries a logo. */
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Strict base64 to bytes, or undefined when the text is not base64 or would unpack past the file cap. */
function fromBase64(text: string): Uint8Array | undefined {
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return undefined;
  if ((text.length / 4) * 3 > BUNDLE_LIMITS.fileBytes + 3) return undefined;
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Turns one value of the JSON `files` object into bytes: a logo is base64, anything else is text. */
function jsonFile(path: string, value: unknown): { bytes: Uint8Array } | BundleError {
  if (typeof value !== "string") return err("json_value", `The file ${show(path)} must be a string.`, "Text files go in as text, logos as base64.", path);
  if (LOGO.test(path)) {
    const b = fromBase64(value);
    return b ? { bytes: b } : err("base64", `The logo ${show(path)} is not valid base64, or is too big.`, "Send the PNG or JPEG as base64 text.", path);
  }
  // A lone surrogate would silently become U+FFFD when encoded; refuse it so the text that arrives is the text that was sent.
  if (/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(value)) return err("not_utf8", `The text of ${show(path)} is not valid Unicode.`, "Save the file as UTF-8.", path);
  if (value.length > BUNDLE_LIMITS.fileBytes) return err("file_too_big", `${show(path)} is too big.`, "Make the file smaller.", path);
  return { bytes: new TextEncoder().encode(value) };
}

/** Reads the JSON shape: `{ "files": { "showcase.json": "<text>", "logo/a.png": "<base64>" } }`. */
function readJsonBundle(bytes: Uint8Array): BundleRead {
  const shape = err("json_shape", "The JSON must be an object with one key, \"files\", holding the files by path.", "Send {\"files\": {\"showcase.json\": \"...\"}}.");
  let body: unknown;
  try { body = JSON.parse(utf8.decode(bytes)); } catch { return { ok: false, errors: [err("json", "The body is not JSON in UTF-8, or it is nested too deeply.", "Send {\"files\": {\"showcase.json\": \"...\"}}.")] }; }
  if (!isObject(body) || !isObject(body.files) || Object.keys(body).length !== 1) return { ok: false, errors: [shape] };
  const names = Object.keys(body.files);
  if (names.length > BUNDLE_LIMITS.files) return { ok: false, errors: [fileCount(names.length)] };
  const errors: BundleError[] = [];
  const raw: { path: string; bytes: Uint8Array }[] = [];
  for (const path of names) {
    const got = jsonFile(path, (body.files as Record<string, unknown>)[path]);
    if ("bytes" in got) raw.push({ path, bytes: got.bytes });
    else errors.push(got);
  }
  const read = assemble(raw, []);
  if (!read.ok) return { ok: false, errors: [...errors, ...read.errors] };
  return errors.length > 0 ? { ok: false, errors } : read;
}

/** The shape `readBundle` reads these bytes as: the named content type, else a zip's first bytes. One rule for the check and the store. */
export function bundleShapeOf(bytes: Uint8Array, contentType?: string): BundleShape {
  const type = contentType?.split(";")[0].trim().toLowerCase();
  const sniffZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  return type === "application/zip" ? "zip" : type === "application/json" ? "json" : sniffZip ? "zip" : "json";
}

/** Reads a bundle body without trusting it. `contentType` is `application/zip` or `application/json` (parameters are ignored); without it the bytes decide. Never throws. */
export function readBundle(bytes: Uint8Array, contentType?: string): BundleRead {
  if (bytes.length > BUNDLE_LIMITS.bodyBytes) return { ok: false, errors: [err("body_too_big", `The bundle is ${bytes.length.toLocaleString("en")} bytes; at most ${BUNDLE_LIMITS.bodyBytes.toLocaleString("en")} are allowed.`, "Make the logos smaller or leave out files.")] };
  const type = contentType?.split(";")[0].trim().toLowerCase();
  if (type !== undefined && type !== "application/zip" && type !== "application/json") return { ok: false, errors: [err("content_type", "The bundle must be sent as application/zip or application/json.", "Set the content type.")] };
  const shape = bundleShapeOf(bytes, contentType);
  if (shape === "json") return readJsonBundle(bytes);
  const caps: ZipCaps = { entries: BUNDLE_LIMITS.files, fileBytes: BUNDLE_LIMITS.fileBytes, totalBytes: BUNDLE_LIMITS.totalBytes, ratio: BUNDLE_LIMITS.ratio, ratioFloor: 65_536 };
  const zip = readZip(bytes, caps);
  if (!zip.ok) return { ok: false, errors: [err(zip.fault.code, zip.fault.message, zip.fault.fix)] };
  return assemble(zip.entries.map((e) => ({ path: e.name, bytes: e.bytes })), zip.directories);
}

/** Packs files into a bundle body of the given shape, and throws on what `readBundle` would refuse, so what a client sends always reads on the server. */
export function packBundle(files: ReadonlyMap<string, Uint8Array> | Record<string, Uint8Array>, shape: BundleShape): Uint8Array {
  const entries = sorted(files instanceof Map ? [...files] : Object.entries(files));
  let body: Uint8Array;
  if (shape === "zip") {
    // A fixed time so the same files always give the same bytes.
    body = zipSync(Object.fromEntries(entries.map(([p, b]) => [p, [b, { mtime: new Date(Date.UTC(1980, 0, 1)), level: 6 }]])));
  } else {
    const out: Record<string, string> = {};
    for (const [p, b] of entries) out[p] = LOGO.test(p) ? toBase64(b) : utf8.decode(b);
    body = new TextEncoder().encode(JSON.stringify({ files: out }));
  }
  const back = readBundle(body, shape === "zip" ? "application/zip" : "application/json");
  if (!back.ok) throw new Error(`The files do not make a valid bundle: ${back.errors.map((e) => e.message).join(" ")}`);
  return body;
}

/** The digest of a bundle's files, the same for both shapes: `sha256:` and the hex of SHA-256 over every path (sorted), its length and its bytes. */
export async function digestOf(files: ReadonlyMap<string, Uint8Array> | Record<string, Uint8Array>): Promise<string> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  for (const [path, bytes] of sorted(files instanceof Map ? [...files] : Object.entries(files))) parts.push(enc.encode(`${path}\u0000${bytes.length}\u0000`), bytes);
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", all));
  return `sha256:${[...hash].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
