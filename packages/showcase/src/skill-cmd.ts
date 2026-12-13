// `showcase skill print | install | version | zip` (GLOSSARY: Showcase File): the skill that tells Claude how to write a Showcase File is not
// installed in full but as a tiny stub that runs `skill print`; the current full text comes from the Showcase server when a Showcase Key
// is at hand (the same ways as everywhere: key file or environment, never a prompt here) and otherwise from the copy packaged with this
// command. The server's text is untrusted data: it is cut to a size, stripped of control characters and only printed, never run. A failed
// fetch falls back to the packaged copy and says so on stderr.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { strToU8, zipSync } from "fflate";
import { FORM_FILE } from "./interview-form.js";
import { readKey, serverAddress, type RemoteDeps } from "./remote.js";
import { SKILL_TEXT, SKILL_VERSION, STUB_TEXT } from "./skill.generated.js";
import { STUB_MARK } from "./skill-text.js";

/** The most the client accepts of the server's skill text. */
const MAX_TEXT = 200_000;
const VERSION = /^[0-9a-f]{10}$/;

/** What a skill command gives back: lines for stdout, notes for stderr, an exit code. */
export type SkillResult = { out: string[]; notes: string[]; code: number };

/** Where the command found the text. */
type Found = { version: string; text: string; from: "server" | "packaged"; tier?: "basic" | "partner"; note?: string; changed?: string };

/** How long the client keeps the server's answer (milliseconds); the server itself keeps nothing. */
const CACHE_MS = 5 * 60_000;
type Cached = { at: number; server: string; keyHash: string; version: string; tier: "basic" | "partner"; text: string };
/** A hash of the key, so a cached answer is only given back to the key it was fetched with. */
const hashKey = (k: string) => createHash("sha256").update(k).digest("hex");
const cacheFile = (home: string) => join(home, ".cache", "ziffr-showcase", "skill.json");
function readCache(home: string): Cached | null {
  try {
    const c = JSON.parse(readFileSync(cacheFile(home), "utf8")) as Cached;
    return typeof c.at === "number" && typeof c.server === "string" && typeof c.keyHash === "string" && VERSION.test(c.version) && (c.tier === "basic" || c.tier === "partner") && typeof c.text === "string" && c.text.length <= MAX_TEXT ? c : null;
  } catch { return null; }
}
function writeCache(home: string, c: Cached): void {
  try { mkdirSync(dirname(cacheFile(home)), { recursive: true, mode: 0o700 }); writeFileSync(cacheFile(home), JSON.stringify(c), { mode: 0o600 }); chmodSync(cacheFile(home), 0o600); } catch { /* a cache that cannot be written is only slower */ }
}

const USAGE = [
  "Usage:",
  "  showcase skill print                  the current text of the skill, from the server when a Showcase Key is set, else the packaged copy",
  "  showcase skill install [--user]       write the stub skill to .claude/skills/showcase-file in this folder (--user: in your home folder); --force replaces any file there",
  "  showcase skill version                the version of the text in use and where it comes from",
  "  showcase skill zip [--out <file.zip>] the skill as a ZIP to upload to claude.ai or Claude Desktop, from the packaged public text; --force replaces the file",
  "Options: --server <address> (or ZIFFR_SHOWCASE_SERVER), --key-file <file> (or ZIFFR_SHOWCASE_KEY_FILE, ZIFFR_SHOWCASE_KEY), --offline (use the packaged copy only).",
];

const clean = (s: string) => s.replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
const packaged = (note?: string): Found => ({ version: SKILL_VERSION, text: SKILL_TEXT, from: "packaged", ...(note ? { note } : {}) });

function takeFlag(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) throw new Error(`${flag} needs a value.`);
  args.splice(i, 2);
  return v;
}

/** The text in use: from the server when a key is at hand, else (or when that fails, with a note) the packaged copy. */
async function find(keyFile: string | undefined, server: string | undefined, offline: boolean, deps: RemoteDeps, home: string): Promise<Found> {
  const haveKey = keyFile !== undefined || deps.env.ZIFFR_SHOWCASE_KEY_FILE !== undefined || deps.env.ZIFFR_SHOWCASE_KEY !== undefined;
  if (offline || !haveKey) return packaged();
  try {
    const base = serverAddress(server ?? deps.env.ZIFFR_SHOWCASE_SERVER);
    const key = await readKey(keyFile, { ...deps, promptKey: undefined });
    const keyHash = hashKey(key);
    const before = readCache(home);
    if (before && before.server === base && before.keyHash === keyHash && deps.now() - before.at >= 0 && deps.now() - before.at < CACHE_MS) return { version: before.version, text: before.text, from: "server", tier: before.tier };
    const res = await deps.fetch(`${base}/api/showcase/v1/skill`, { method: "GET", headers: { authorization: `Bearer ${key}`, accept: "application/json" }, redirect: "error" });
    if (!res.ok) return packaged(`The server answered ${res.status}; using the copy packaged with this command (version ${SKILL_VERSION}).`);
    const raw = await res.text();
    if (raw.length > MAX_TEXT + 1000) return packaged(`The server's answer was too large; using the copy packaged with this command (version ${SKILL_VERSION}).`);
    const body = JSON.parse(raw) as { version?: unknown; text?: unknown; tier?: unknown; why?: unknown };
    if (typeof body.version !== "string" || !VERSION.test(body.version) || typeof body.text !== "string" || body.text.length === 0 || body.text.length > MAX_TEXT) {
      return packaged(`The server's answer was not a skill text; using the copy packaged with this command (version ${SKILL_VERSION}).`);
    }
    const tier = body.tier === "partner" ? "partner" : "basic";
    const text = clean(body.text);
    writeCache(home, { at: deps.now(), server: base, keyHash, version: body.version, tier, text });
    const why = tier === "basic" && typeof body.why === "string" ? ` ${clean(body.why).slice(0, 300)}` : "";
    const changed = before && before.server === base && before.keyHash === keyHash && before.version !== body.version ? `The skill text changed since it was last fetched: version ${before.version} is now ${body.version}.` : undefined;
    return { version: body.version, text, from: "server", tier, ...(why ? { note: `The server gave the basic text.${why}` } : {}), ...(changed ? { changed } : {}) };
  } catch {
    return packaged(`The server could not be asked; using the copy packaged with this command (version ${SKILL_VERSION}).`);
  }
}

/** claude.ai takes a description of at most 200 characters in an uploaded skill, so the ZIP carries a shorter one. */
export const ZIP_DESCRIPTION = "Write a Ziffr Showcase File (a made-up company as showcase.json and brief.md) by interviewing the person. Use when asked for a Showcase, a demo company or a sector file.";

/** The uploadable ZIP: one folder named like the skill, holding SKILL.md and the Interview Form. Only the packaged public text goes in. */
export function skillZip(): Uint8Array {
  const text = SKILL_TEXT.replace(/^description: .*$/m, () => `description: ${JSON.stringify(ZIP_DESCRIPTION)}`);
  return zipSync({ "showcase-file": { "SKILL.md": strToU8(text), "interview-form.html": strToU8(readFileSync(FORM_FILE, "utf8")) } });
}

/** Runs a `skill` command; `argv` is what follows the word `skill`. */
export async function runSkill(argv: string[], deps: RemoteDeps, cwd: string, home: string = homedir()): Promise<SkillResult> {
  const args = [...argv];
  try {
    const keyFile = takeFlag(args, "--key-file");
    const server = takeFlag(args, "--server");
    const out = takeFlag(args, "--out");
    const flag = (f: string) => (args.includes(f) ? (args.splice(args.indexOf(f), 1), true) : false);
    const [offline, user, force] = [flag("--offline"), flag("--user"), flag("--force")];
    const [cmd, ...extra] = args;
    if (extra.length || args.some((a) => a.startsWith("--")) || (out !== undefined && cmd !== "zip")) return { out: USAGE, notes: [], code: 2 };
    if (cmd === "print") {
      const f = await find(keyFile, server, offline, deps, home);
      return { out: [f.text.replace(/\n+$/, "")], notes: [...(f.tier ? [`Skill text: ${f.tier === "partner" ? "richer Partner text" : "basic text"}, version ${f.version}.`] : []), ...(f.changed ? [f.changed] : []), ...(f.note ? [f.note] : [])], code: 0 };
    }
    if (cmd === "version") {
      const f = await find(keyFile, server, offline, deps, home);
      const lines = [`Skill version ${f.version} (${f.from === "server" ? `from the server, ${f.tier === "partner" ? "richer Partner text" : "basic text"}` : "packaged with this command"}).`];
      if (f.changed) lines.push(f.changed);
      if (f.from === "server" && f.tier === "basic" && f.version !== SKILL_VERSION) lines.push(`The copy packaged with this command is version ${SKILL_VERSION}.`);
      return { out: lines, notes: f.note ? [f.note] : [], code: 0 };
    }
    if (cmd === "zip") {
      const target = out ?? "showcase-file-skill.zip";
      // "wx" refuses an existing file and a link, also one that points nowhere.
      try { writeFileSync(resolve(cwd, target), skillZip(), { flag: force ? "w" : "wx" }); }
      catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        return { out: [`${target} exists already. Nothing was written; run it again with --force to replace it.`], notes: [], code: 1 };
      }
      return { out: [`Wrote ${target}. Upload it in claude.ai or Claude Desktop under Customize, Skills (code execution must be on).`], notes: [], code: 0 };
    }
    if (cmd === "install") {
      const file = join(user ? home : cwd, ".claude", "skills", "showcase-file", "SKILL.md");
      if (existsSync(file) && !force && !readFileSync(file, "utf8").includes(STUB_MARK)) {
        return { out: [`${file} already holds a skill that is not this stub. Nothing was written; run it again with --force to replace it.`], notes: [], code: 1 };
      }
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, STUB_TEXT);
      return { out: [`Wrote the stub skill to ${file}. It runs "showcase skill print", so it never needs installing again.`], notes: [], code: 0 };
    }
    return { out: USAGE, notes: [], code: 2 };
  } catch (e) {
    return { out: [e instanceof Error && e.message.endsWith("needs a value.") ? e.message : "The skill command did not work."], notes: [], code: 2 };
  }
}
