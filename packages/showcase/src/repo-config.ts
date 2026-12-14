// The repository config of a Showcase kept in git (GLOSSARY: Showcase File; spec 0102 decision 2): `ziffr-showcase.yml`
// names which folder is which Showcase. Untrusted input (AGENTS.md rule 4): a small closed shape, a size cap, no anchors,
// aliases or tags, no secret. Pure: whether a folder holds a `showcase.json` is asked through a function the caller gives.
import { LineCounter, isAlias, isMap, parseDocument, visit } from "yaml";
import { secrets } from "./check.js";
import type { Mistake } from "./expand.js";

/** The file name at the repository root. */
export const REPO_CONFIG_FILE = "ziffr-showcase.yml";
/** The most bytes the config may have: it is a list of folders, never data. */
export const REPO_CONFIG_BYTES = 16_000;
/** The most Showcases one repository may name. */
export const REPO_SHOWCASES_MAX = 50;
/** The longest `id`: the server adds a Partner prefix and `-pr<number>` within 40 characters (spec 0102 decision 4). */
export const REPO_ID_MAX = 20;
const TOP_KEYS = ["version", "server", "showcases"] as const;
const ENTRY_KEYS = ["folder", "id", "branch", "preview", "expires"] as const;

/** One Showcase of a repository, as the config names it. */
export type RepoShowcase = { folder: string; id: string; branch: string; preview: boolean; expires?: string };
/** A checked config. */
export type RepoConfig = { version: 1; server?: string; showcases: RepoShowcase[] };
/** What `checkRepoConfig` answers. */
export type RepoCheckResult = { ok: boolean; mistakes: Mistake[]; config?: RepoConfig };
/** What the check needs besides the text: whether `<folder>/showcase.json` exists as a plain file inside the repository. */
export type RepoCheckOptions = { hasShowcase: (folder: string) => boolean };

const ID = /^[a-z0-9][a-z0-9-]*$/;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const EXPIRES = /^([1-9][0-9]{0,2})d$/;

/** Why a folder path is not acceptable, or null. Relative, forward slashes, no `..`, no empty parts. */
export function folderProblem(folder: string): string | null {
  if (folder === ".") return null;
  if (folder.length === 0 || folder.length > 200) return "a folder is 1 to 200 characters";
  if (/[\u0000-\u001f\u007f\\]/.test(folder)) return "a folder holds no control character or backslash";
  if (folder.startsWith("/") || /^[A-Za-z]:/.test(folder)) return "a folder is relative to the repository, not absolute";
  const parts = folder.split("/");
  if (parts.some((p) => p === "..")) return "a folder never uses `..`";
  if (parts.some((p) => p === "" || p === ".")) return "a folder has no empty or `.` part";
  if (parts.some((p) => p.toLowerCase() === ".git")) return "a folder is never inside .git";
  return null;
}

/** Reads the config text and says every mistake at once, each with a line when it has one. */
export function checkRepoConfig(text: string, opts: RepoCheckOptions): RepoCheckResult {
  const mistakes: Mistake[] = [];
  const add = (m: Mistake) => mistakes.push(m);
  if (Buffer.byteLength(text, "utf8") > REPO_CONFIG_BYTES) {
    add({ path: "(file)", message: `${REPO_CONFIG_FILE} is larger than ${REPO_CONFIG_BYTES} bytes.`, limit: `${REPO_CONFIG_BYTES} bytes`, fix: "It only lists folders and ids; remove what is not that." });
    return { ok: false, mistakes };
  }
  const lc = new LineCounter();
  const doc = parseDocument(text, { schema: "core", uniqueKeys: true, lineCounter: lc, strict: true });
  const lineOf = (path: (string | number)[]): number | undefined => {
    const node = doc.getIn(path, true) as { range?: [number, number, number] } | undefined;
    const at = node?.range?.[0];
    return at === undefined ? undefined : lc.linePos(at).line;
  };
  for (const e of [...doc.errors, ...doc.warnings]) add({ path: "(file)", line: e.linePos?.[0].line, message: `${REPO_CONFIG_FILE} is not plain YAML: ${e.message.split("\n")[0]}`, fix: "Use plain keys, lists and values only: no anchors (&), aliases (*), tags (!) or merges." });
  // Anchors, aliases and tags can build a huge value from a tiny text, or name a type: none is allowed.
  visit(doc, (_key, node) => {
    const n = node as { anchor?: string; tag?: string } | null;
    if (n && typeof n === "object" && (isAlias(node) || n.anchor || n.tag)) add({ path: "(file)", message: `${REPO_CONFIG_FILE} uses an anchor, alias or tag, which it does not allow.`, fix: "Write every value out in full: plain keys, lists and values only." });
  });
  if (mistakes.length) return { ok: false, mistakes: mistakes.slice(0, 1) };
  if (!isMap(doc.contents)) {
    add({ path: "(file)", message: `${REPO_CONFIG_FILE} must be a list of keys: version, server, showcases.`, fix: "Start from `showcase new --repo`." });
    return { ok: false, mistakes };
  }
  const value = doc.toJS({ maxAliasCount: 0 }) as Record<string, unknown>;
  const keyCheck = (obj: Record<string, unknown>, allowed: readonly string[], path: (string | number)[]) => {
    for (const k of Object.keys(obj)) if (!allowed.includes(k)) add({ path: [...path, k].join("."), line: lineOf([...path, k]), message: `“${k.slice(0, 40)}” is not a key ${REPO_CONFIG_FILE} knows.`, allowed: [...allowed], fix: `Use one of: ${allowed.join(", ")}.` });
  };
  keyCheck(value, TOP_KEYS, []);
  if (value.version !== 1) add({ path: "version", line: lineOf(["version"]), message: "`version` must be 1.", allowed: ["1"], fix: "Write `version: 1`." });
  if (value.server !== undefined) {
    const s = value.server;
    let ok = false;
    if (typeof s === "string" && s.length <= 200) {
      try {
        const u = new URL(s);
        ok = (u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) && !u.username && !u.password && !u.search && !u.hash;
      } catch { ok = false; }
    }
    if (!ok) add({ path: "server", line: lineOf(["server"]), message: "`server` must be a web address that starts with https:// (http:// only for localhost), with no password, query or fragment.", fix: "Write the address of the Showcase Installation, such as https://showcase.ziffr.net." });
  }
  const list = value.showcases;
  const entries: RepoShowcase[] = [];
  if (!Array.isArray(list) || list.length === 0) add({ path: "showcases", line: lineOf(["showcases"]), message: "`showcases` must be a list with at least one Showcase.", fix: "Name each folder with its `folder` and `id`." });
  else if (list.length > REPO_SHOWCASES_MAX) add({ path: "showcases", line: lineOf(["showcases"]), message: `${list.length} Showcases are named; at most ${REPO_SHOWCASES_MAX} are allowed.`, limit: `${REPO_SHOWCASES_MAX} Showcases`, fix: "Keep the others in a repository of their own." });
  else {
    const ids = new Map<string, number>();
    const folders = new Map<string, number>();
    list.forEach((raw: unknown, i: number) => {
      const at = `showcases[${i}]`;
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) { add({ path: at, line: lineOf(["showcases", i]), message: "Each Showcase is a set of keys (folder, id, ...).", fix: "Write `- folder: ...` and `id: ...`." }); return; }
      const e = raw as Record<string, unknown>;
      keyCheck(e, ENTRY_KEYS, ["showcases", i]);
      const before = mistakes.length;
      const { folder, id } = e;
      if (typeof folder !== "string") add({ path: `${at}.folder`, line: lineOf(["showcases", i]), message: "`folder` is missing or not text.", fix: "Write the folder that holds showcase.json, relative to the repository." });
      else {
        const p = folderProblem(folder);
        const shown = folder.slice(0, 80);
        if (p) add({ path: `${at}.folder`, line: lineOf(["showcases", i, "folder"]), message: `The folder “${shown}” is not allowed: ${p}.`, fix: "Write a relative path such as orion/fund." });
        else if (!opts.hasShowcase(folder)) add({ path: `${at}.folder`, line: lineOf(["showcases", i, "folder"]), message: `The folder “${shown}” does not exist or holds no showcase.json.`, fix: "Check the spelling, or create the folder with `showcase new`." });
        const dup = folders.get(folder);
        if (dup !== undefined) add({ path: `${at}.folder`, line: lineOf(["showcases", i, "folder"]), message: `The folder “${shown}” is named twice (also showcases[${dup}]).`, fix: "One folder is one Showcase." });
        else folders.set(folder, i);
      }
      if (typeof id !== "string") add({ path: `${at}.id`, line: lineOf(["showcases", i]), message: "`id` is missing or not text.", fix: "Write a short name in lower case letters, digits and hyphens." });
      else {
        if (id.length > REPO_ID_MAX || !ID.test(id)) add({ path: `${at}.id`, line: lineOf(["showcases", i, "id"]), message: `The id “${id.slice(0, 40)}” must be 1 to ${REPO_ID_MAX} characters of lower case letters, digits and hyphens, not starting with a hyphen.`, limit: `${REPO_ID_MAX} characters`, fix: "Shorten it: the server adds your Partner name and, for a pull request, `-pr<number>`." });
        const dup = ids.get(id);
        if (dup !== undefined) add({ path: `${at}.id`, line: lineOf(["showcases", i, "id"]), message: `The id “${id.slice(0, 40)}” is used twice (also showcases[${dup}]).`, fix: "Each folder needs an id of its own." });
        else ids.set(id, i);
      }
      const b = e.branch;
      if (b !== undefined && !(typeof b === "string" && b.length <= 100 && BRANCH.test(b) && !b.includes("..") && !b.endsWith("/") && !b.endsWith(".lock"))) add({ path: `${at}.branch`, line: lineOf(["showcases", i, "branch"]), message: "`branch` is not a plain branch name.", fix: "Write a name such as main." });
      if (e.preview !== undefined && typeof e.preview !== "boolean") add({ path: `${at}.preview`, line: lineOf(["showcases", i, "preview"]), message: "`preview` is true or false.", allowed: ["true", "false"], fix: "Write `preview: true` or leave it out." });
      const x = e.expires;
      if (x !== undefined && !(typeof x === "string" && EXPIRES.test(x) && Number(x.slice(0, -1)) <= 365)) add({ path: `${at}.expires`, line: lineOf(["showcases", i, "expires"]), message: "`expires` is a number of days from 1 to 365, such as 60d.", fix: "Write `expires: 60d`." });
      if (mistakes.length === before && typeof folder === "string" && typeof id === "string") entries.push({ folder, id, branch: typeof b === "string" ? b : "main", preview: e.preview === true, ...(typeof x === "string" ? { expires: x } : {}) });
    });
  }
  // A secret anywhere, by name or by shape, whatever else is wrong.
  const found: Mistake[] = [];
  secrets(value, "", found);
  for (const m of found) {
    const path = m.path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean).map((p) => (/^\d+$/.test(p) ? Number(p) : p));
    add({ ...m, line: lineOf(path), fix: "Remove it. The config holds no key: the pipeline's secret store does." });
  }
  if (mistakes.length) return { ok: false, mistakes };
  return { ok: true, mistakes, config: { version: 1, ...(typeof value.server === "string" ? { server: value.server } : {}), showcases: entries } };
}
