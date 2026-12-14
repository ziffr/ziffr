// The Showcase kit's remote mode (GLOSSARY: Showcase Key, Showcase Partner): `status`, `list`, `push`, `apply`, `verify`, `reset`,
// `teardown`, `extend`, `link` and `login` talk to a Showcase service over its admin API (/api/showcase/v1; spec 0101). The machine holds a
// Showcase Key and the server's address, never a database key. The key is read from a file that only its owner may read, from the
// environment or from a prompt, never from the arguments; it is sent only as a bearer header over TLS (plain HTTP only to this
// machine), and it is never printed, logged or put in an address. Everything the server says is untrusted text: it is cut short and
// stripped of control characters before it reaches the terminal. All outside effects come in through `RemoteDeps`, so tests need no process.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { digestOf, packBundle, readBundle } from "./bundle.js";
import type { CheckResult } from "./check.js";
import { readJsonText } from "./json-text.js";
import { githubOutput } from "./github-format.js";
import { mistakeLines } from "./mistake-lines.js";
import { diffPlans, plan } from "./plan.js";
import { checkFolder, type RunResult } from "./run.js";
import { peopleToVisit } from "./wrapper.js";
import { SHOWCASE_FORMAT } from "./vocabulary.js";
import { ancestryRule, asPlan, clean, diffSide, liveAndNewest, readSource, readVersions, sideSeq, versionLine, type DiffSide, type GitSource, type SourceFlags, type VersionRow } from "./versions.js";

/** The commands of the remote mode. */
export const REMOTE_COMMANDS = ["status", "list", "push", "apply", "verify", "reset", "teardown", "versions", "diff", "rollback", "pin", "unpin", "hold", "unhold", "apply-from-git", "extend", "link", "login", "kpis", "run", "doctor"] as const;

/** The address used when none is given. */
export const DEFAULT_SERVER = "https://showcase.ziffr.net";

/** Everything the remote mode takes from outside, so a test can stand in for each. */
export type RemoteDeps = {
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  /** Waits this many milliseconds. */
  sleep: (ms: number) => Promise<void>;
  /** Asks for the key without showing it; undefined when there is no terminal. */
  promptKey?: () => Promise<string>;
  /** Shows one progress line; the real one rewrites the line on a terminal. */
  progress: (line: string) => void;
  /** Milliseconds since some start, for the waiting line. */
  now: () => number;
  /** Whether the file mode of a key file can be trusted (not on Windows). */
  checkMode: boolean;
  /** Asks git whether a commit is an ancestor of HEAD (`git merge-base --is-ancestor`): yes, no, or the commit is not in this checkout. Absent: not asked. */
  gitIsAncestor?: (commit: string) => Promise<"yes" | "no" | "unknown">;
};

const NAME = /^[a-z][a-z0-9-]{0,39}$/;
const KEY = /^zsk_[A-Za-z0-9_-]{8,200}$/;
const POLL_MS = 2000;
const WAIT_LIMIT_MS = 30 * 60_000;
const MAX_FAILS = 5;
const USAGE_REMOTE = [
  "Usage (with a Showcase Key; the key is read from --key-file <file>, ZIFFR_SHOWCASE_KEY_FILE, ZIFFR_SHOWCASE_KEY or a prompt, never from the arguments):",
  "  showcase status                       the Showcase Partner, its quota and what the server builds",
  "  showcase list                         the Partner's Showcases, when each ends",
  "  showcase push <name> <folder>         check the folder, then store it as the Showcase File of <name> (the Showcase is made if it is new)",
  "  showcase apply <name> [<folder>]      build or bring up to date from the stored file (push <folder> first when it is given)",
  "  showcase apply --dry-run <name> [<folder>]  say what an apply would do (which Workspaces would be built, rebuilt or left, what differs from the live Version) without changing anything",
  "                                        --expect-live <n|none>: refuse unless Version <n> is the live one (none: no Version yet); --source <owner/name>@<commit>: the repository and commit the file comes from",
  "  showcase apply-from-git <name> <folder>  for a CI job on the main branch: check, refuse an older commit than the live one, store with where it came from, apply, wait, read back; add --dry-run to only say what it would do",
  "                                        the repository, commit, branch, run and actor are read from GitHub Actions or GitLab CI, or given as --source-repository <owner/name>, --source-commit, --source-ref, --source-run, --source-actor",
  "  showcase versions <name>              the Versions, newest first, each with where it came from",
  "  showcase diff <name> <a> <b>          what two Versions build differently, in plain words; a and b are a Version number, live, previous or a folder (showcase diff <folder> <folder> needs no server)",
  "  showcase verify <name>                read the live Showcase back against the stored file",
  "  showcase rollback <name> <version>    apply the stored file of an older Version again, as a new Version",
  "  showcase pin <name> <version>         keep that Version's file past the newest ten (three at most) and hold the Showcase",
  "  showcase unpin <name> [<version>]     take a pin away (all when none is named); the last one ends the hold",
  "  showcase hold <name> | unhold <name>  keep what is live while pushed files wait, unchecked by a build; unhold applies the newest waiting one",
  "  showcase reset <name>                 take it down and build it again from the stored file",
  "  showcase teardown <name>              take it down and delete it with its stored file",
  "  showcase extend <name> <days>         move its end date out by 1 to 60 days",
  "  showcase link <name> <person>         a one-time sign-in link for one made-up person; --workspace <slug> when the person is in several",
  "  showcase login                        a one-time link that opens the Partner screen in your browser (works once, for ten minutes)",
  "  showcase kpis --industry <key> --use-type <type> [--function <name>]  numbers usually asked for, to propose in an interview (empty where the server has none for your Key)",
  "  showcase run <folder>                 check, store, build, read back, then print the Access Word (once) and sign-in links; --name <name> (default: the folder's name), --person <id>, --label <text>, --days <n>, --new-word",
  "  showcase doctor [<folder>]            check the key, the server, the clock, the quota and the end dates; one line each with its fix; changes nothing",
  "Options: --server <address> (or ZIFFR_SHOWCASE_SERVER; default " + DEFAULT_SERVER + "), --key-file <file>, --oidc (in a GitHub Actions job with id-token: write: no key, the job's own token is exchanged for a 15-minute key; needs a Trust and the name of the Showcase; --partner <slug> or ZIFFR_SHOWCASE_PARTNER where the server hosts Partners), --json, --format github (the result as GitHub annotations, safe for a job summary); --local keeps the old mode that builds on this machine (see the guide).",
];

/** A sentence for the person; ends the command with code 2. */
class Misuse extends Error {}
/** A refusal or failure in the server's own words; ends the command with code 1. */
class Failed extends Error {}

/** What a run says when it fails: our own two kinds in their words; anything else is a short sentence, never a stack and never an argument. */
function clientFailure(e: unknown): { out: string[]; code: number } {
  if (e instanceof Misuse) return { out: [e.message], code: 2 };
  if (e instanceof Failed) return { out: [e.message], code: 1 };
  return { out: ["Something went wrong in the client."], code: 1 };
}

/** Server text for a terminal: no control characters, at most 300 characters. */
const plain = (s: unknown) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);

/** The address of the server: TLS, or plain HTTP only to this machine; no sign-in part, query or fragment. */
export function serverAddress(given: string | undefined): string {
  let url: URL;
  try { url = new URL(given ?? DEFAULT_SERVER); } catch { throw new Misuse("The server address is not an address. Write it like https://showcase.ziffr.net."); }
  const here = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && here)) throw new Misuse("The Showcase Key is sent only over https (plain http works only to this machine). Use an https address.");
  if (url.username || url.password || url.search || url.hash) throw new Misuse("The server address holds a name, password, query or fragment. Write only its web address.");
  return url.origin;
}

/** Reads the key: a file only its owner may read, the environment or a prompt. It is never taken from the arguments. */
export async function readKey(keyFile: string | undefined, deps: RemoteDeps): Promise<string> {
  const file = keyFile ?? deps.env.ZIFFR_SHOWCASE_KEY_FILE;
  let key: string | undefined;
  if (file) {
    const st = statSync(file, { throwIfNoEntry: false });
    if (!st || !st.isFile()) throw new Misuse("The key file is not there, or is not a plain file.");
    if (deps.checkMode && (st.mode & 0o077) !== 0) throw new Misuse(`The key file may be read by others. Run: chmod 600 ${plain(file)}`);
    key = readFileSync(file, "utf8").trim();
  } else if (deps.env.ZIFFR_SHOWCASE_KEY) {
    key = deps.env.ZIFFR_SHOWCASE_KEY.trim();
  } else if (deps.promptKey) {
    key = (await deps.promptKey()).trim();
  } else {
    throw new Misuse("No Showcase Key. Put it in a file only you can read and pass --key-file <file>, or set ZIFFR_SHOWCASE_KEY.");
  }
  // The key is never shown, not even in this sentence.
  if (!KEY.test(key)) throw new Misuse("That is not a Showcase Key. It starts with zsk_ and has no spaces.");
  return key;
}

/** Asks GitHub for the job's ID token (audience: this server) and exchanges it for a Showcase Key that lasts 15 minutes. Neither the token nor
 * the key is printed. The job needs `permissions: id-token: write`; the server needs a Trust for the repository (spec 0102 decision 26). */
async function oidcKey(base: string, showcase: string, partner: string | undefined, deps: RemoteDeps): Promise<string> {
  const [from, bearer] = [deps.env.ACTIONS_ID_TOKEN_REQUEST_URL, deps.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN];
  if (!from || !bearer) throw new Misuse("No GitHub token. Give the job `permissions: id-token: write`, and run this inside GitHub Actions.");
  let ask: URL;
  try { ask = new URL(from); } catch { throw new Misuse("No GitHub token: the job's token address is not an address."); }
  if (ask.protocol !== "https:") throw new Misuse("No GitHub token: the job's token address is not https.");
  ask.searchParams.set("audience", base);
  const post = async (url: string, init: RequestInit): Promise<Record<string, unknown>> => {
    let res: Response;
    try { res = await deps.fetch(url, { ...init, redirect: "error" }); } catch { throw new Failed("The token exchange did not get an answer."); }
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !body) throw new Failed(res.status === 401 ? "The server did not accept the token." : "The token exchange failed.");
    return body;
  };
  const token = (await post(ask.toString(), { method: "GET", headers: { authorization: `Bearer ${bearer}`, accept: "application/json" } })).value;
  if (typeof token !== "string" || !token) throw new Failed("GitHub gave no token.");
  const made = await post(`${base}/api/showcase/v1/auth/exchange`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ token, showcase, ...(partner ? { partner } : {}) }) });
  if (typeof made.key !== "string" || !KEY.test(made.key)) throw new Failed("The server sent no key.");
  return made.key;
}

type Answer = { status: number; body: Record<string, unknown> | null; retryAfter?: number; serverDate?: number };

/** One call to the API. The key is in the header only; a redirect is an error, so the key never goes elsewhere. */
async function call(ctx: { base: string; key: string; deps: RemoteDeps }, method: string, path: string, body?: { bytes: Uint8Array | string; type: string; digest?: string; headers?: Record<string, string> }): Promise<Answer> {
  const headers: Record<string, string> = { authorization: `Bearer ${ctx.key}`, accept: "application/json" };
  if (body) headers["content-type"] = body.type;
  if (body?.digest) headers["x-showcase-digest"] = body.digest;
  if (body?.headers) Object.assign(headers, body.headers);
  let res: Response;
  try {
    res = await ctx.deps.fetch(`${ctx.base}${path}`, { method, headers, redirect: "error", ...(body ? { body: body.bytes as never } : {}) });
  } catch {
    throw new Failed(`The server at ${ctx.base} did not answer. Check the address and your connection, then run it again.`);
  }
  let parsed: Record<string, unknown> | null = null;
  try { parsed = (await res.json()) as Record<string, unknown>; } catch { parsed = null; }
  const retry = Number(res.headers.get("retry-after"));
  const date = Date.parse(res.headers.get("date") ?? "");
  return { status: res.status, body: parsed, ...(Number.isFinite(retry) && retry > 0 ? { retryAfter: Math.min(retry, 60) } : {}), ...(Number.isFinite(date) ? { serverDate: date } : {}) };
}

/** The sentence a failed answer holds, in the server's words, or ours when it said nothing readable. */
function refusal(a: Answer): string {
  const e = (a.body as { error?: { message?: unknown } } | null)?.error;
  if (typeof e?.message === "string" && e.message) return plain(e.message);
  if (a.status === 404) return "The server has no such page or Showcase.";
  if (a.status === 401) return "The key does not work.";
  return "The server could not do that.";
}

const ok = (a: Answer) => a.status >= 200 && a.status < 300 && a.body !== null;

/** Calls and ends the command with the server's sentence when the answer is not a success. */
async function must(ctx: Parameters<typeof call>[0], method: string, path: string, body?: Parameters<typeof call>[3]): Promise<Record<string, unknown>> {
  const a = await call(ctx, method, path, body);
  if (!ok(a)) throw new Failed(refusal(a));
  return a.body!;
}

/** The files a folder sends: its showcase.json, brief.md and logo files, plain files only (never a link, never anything else). */
function folderFiles(folder: string): Map<string, Uint8Array> {
  const root = resolve(folder);
  const files = new Map<string, Uint8Array>();
  const take = (rel: string) => {
    const st = lstatSync(join(root, rel), { throwIfNoEntry: false });
    if (st?.isFile()) files.set(rel, new Uint8Array(readFileSync(join(root, rel))));
  };
  take("showcase.json");
  take("brief.md");
  const logoDir = lstatSync(join(root, "logo"), { throwIfNoEntry: false });
  if (logoDir?.isDirectory()) for (const n of readdirSync(join(root, "logo")).sort()) take(`logo/${n}`);
  return files;
}

/** The format the file names, or undefined when it names none. */
function formatOf(text: string): string | undefined {
  const j = readJsonText(text);
  const f = j.ok && j.value && typeof j.value === "object" ? (j.value as { format?: unknown }).format : undefined;
  return typeof f === "string" ? f : undefined;
}

/** Refuses a file whose format the server does not build, before anything is sent (decision 17). */
function refuseFormat(format: string | undefined, formats: string[]): void {
  if (format === undefined || formats.includes(format)) return;
  const list = formats.map(plain).join(", ");
  if (formats.includes(SHOWCASE_FORMAT) || !formats.some((f) => f > SHOWCASE_FORMAT)) {
    throw new Failed(`This server builds ${list}, and the file is written as ${plain(format)}. Change the format line of showcase.json to ${plain(formats[0])}, or ask the server's Partner to update.`);
  }
  throw new Failed(`This server builds ${list}, which is newer than this client. Update it: npm install -g @ziffr/showcase@latest`);
}

type Ctx = Parameters<typeof call>[0];

/** The server's formats (and so a check that the key works). */
async function serverStatus(ctx: Ctx) {
  const s = await must(ctx, "GET", "/api/showcase/v1/status");
  return { formats: Array.isArray(s.formats) ? (s.formats as unknown[]).map(String) : [], s };
}

const quotaLine = (q: unknown) => {
  const x = q as { used?: number; max?: number } | undefined;
  return x && typeof x.used === "number" && typeof x.max === "number" ? `${x.used} of ${x.max} Showcases used` : undefined;
};

/** Checks the folder here, then stores it as the Showcase File of `name`; makes the Showcase when it is new. */
async function push(ctx: Ctx, name: string, folder: string, json: boolean, ask: Ask = {}): Promise<RunResult & { held?: boolean }> {
  const prepared = await prepare(ctx, folder);
  if ("result" in prepared) return prepared.result;
  const { body, files } = prepared;
  const there = await call(ctx, "GET", `/api/showcase/v1/showcases/${encodeURIComponent(name)}`);
  if (there.status === 404) await must(ctx, "POST", "/api/showcase/v1/showcases", { bytes: JSON.stringify({ name }), type: "application/json" });
  else if (!ok(there)) throw new Failed(refusal(there));
  const put = await call(ctx, "PUT", `/api/showcase/v1/showcases/${encodeURIComponent(name)}`, { bytes: body, type: "application/zip", digest: await digestOf(files), headers: askHeaders({ source: ask.source, ...(ask.expectLive === undefined ? {} : { expectLive: ask.expectLive }) }) });
  if (put.status === 422 && put.body) return { out: serverMistakes(put.body), code: 1 };
  if (!ok(put)) throw new Failed(refusal(put));
  if (json) return { out: [JSON.stringify({ name, ...put.body })], code: 0 };
  const n = Number(put.body!.workspaces);
  if (put.body!.status === "held") return { out: [`Kept as held Version ${Number(put.body!.version) || "?"}: ${name} is held, so it was checked but not built. Run showcase unhold ${name} to apply it.`], code: 0, held: true };
  return { out: [`${put.body!.status === "unchanged" ? "Already stored, unchanged" : "Stored"}: ${name}${Number.isFinite(n) ? ` (${n} Workspace${n === 1 ? "" : "s"})` : ""}.`], code: 0 };
}

/** Checks the folder here and packs it: the bundle to send, or the sentence that ends the command. */
async function prepare(ctx: Ctx, folder: string): Promise<{ body: Uint8Array; files: Map<string, Uint8Array> } | { result: RunResult }> {
  const { formats } = await serverStatus(ctx);
  const file = join(resolve(folder), "showcase.json");
  if (!existsSync(file) || !statSync(file).isFile()) return { result: { out: [`${folder} has no showcase.json.`], code: 2 } };
  refuseFormat(formatOf(readFileSync(file, "utf8")), formats);
  const checked = checkFolder(folder);
  if (typeof checked === "string") return { result: { out: [checked], code: 2 } };
  if (!checked.ok) return { result: { out: [`${folder}/showcase.json has mistakes; nothing was sent.`, ...mistakeLines(`${folder}/showcase.json`, checked)], code: 1 } };
  const files = folderFiles(folder);
  let body: Uint8Array;
  try { body = packBundle(files, "zip"); } catch (e) { return { result: { out: [`The folder cannot be sent: ${plain(e instanceof Error ? e.message : e)}`], code: 1 } }; }
  const read = readBundle(body, "application/zip");
  if (!read.ok) return { result: { out: ["The folder cannot be sent:", ...read.errors.flatMap((e) => [`  ${plain(e.message)}`, `  Fix: ${plain(e.fix)}`])], code: 1 } };
  return { body, files };
}

/** The mistakes the server found in a file, in the words `check` uses. */
function serverMistakes(body: Record<string, unknown>): string[] {
  const out = ["The server found mistakes; nothing was built."];
  const errors = Array.isArray(body.errors) ? (body.errors as { message?: unknown; fix?: unknown }[]) : [];
  for (const e of errors) out.push(`  ${plain(e.message)}`, `  Fix: ${plain(e.fix)}`);
  const mistakes = Array.isArray(body.mistakes) ? (body.mistakes as CheckResult["mistakes"]) : [];
  if (mistakes.length) {
    const clean = mistakes.slice(0, 100).map((m) => ({
      path: plain(m.path), message: plain(m.message), fix: plain(m.fix), line: Number(m.line) || undefined,
      ...(Array.isArray(m.allowed) ? { allowed: m.allowed.slice(0, 100).map(plain) } : {}), ...(m.limit ? { limit: plain(m.limit) } : {}), ...(m.didYouMean ? { didYouMean: plain(m.didYouMean) } : {}),
    }));
    out.push(...mistakeLines("showcase.json", { ok: false, mistakes: clean, warnings: [] } as unknown as CheckResult));
  }
  return out;
}

/** The lines the report of a finished job is told in. */
function reportLines(kind: string, report: unknown): { lines: string[]; failed: boolean } {
  const r = (report ?? {}) as Record<string, unknown>;
  if (kind === "delete") return { lines: ["Taken down and deleted."], failed: false };
  if (kind === "verify") {
    const diffs = Array.isArray(r.differences) ? (r.differences as { path?: unknown; expected?: unknown; found?: unknown }[]) : [];
    if (r.ok) return { lines: [`The live Showcase matches the file (${Number(r.total) || 0} items checked).`], failed: false };
    return { lines: [`The live Showcase differs from the file in ${Number(r.differenceCount) || diffs.length} place(s):`, ...diffs.slice(0, 20).map((d) => `  ${plain(d.path)}: the file says ${plain(d.expected)}, the Showcase has ${plain(d.found)}`)], failed: true };
  }
  const lines: string[] = [];
  const w = r.workspaces as { built?: number; rebuilt?: number; unchanged?: number } | number | undefined;
  if (r.unchanged) lines.push(`Already built today: nothing to do${typeof w === "number" ? ` (${Number(w) || 0} Workspaces)` : ""}.`);
  else if (w && typeof w === "object") lines.push(`Built: ${Number(w.built) || 0} new, ${Number(w.rebuilt) || 0} rebuilt, ${Number(w.unchanged) || 0} unchanged Workspaces.`);
  const todo = Array.isArray(r.todo) ? r.todo : [];
  if (todo.length) lines.push("Left for a person to connect:", ...todo.slice(0, 20).map((t) => `  - ${plain(t)}`));
  return { lines, failed: false };
}

/** Follows a job to its end with a progress line. A job of a deleted Showcase can be followed too: the server keeps answering for it. */
async function follow(ctx: Ctx, job: Record<string, unknown>, json: boolean): Promise<RunResult> {
  const id = String(job.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Failed("The server did not name the job.");
  const started = ctx.deps.now();
  let fails = 0;
  let last = "";
  for (;;) {
    const a = await call(ctx, "GET", `/api/showcase/v1/jobs/${id}`).catch((e: unknown) => { if (e instanceof Failed) return null; throw e; });
    if (a && a.status === 429) { await ctx.deps.sleep((a.retryAfter ?? 10) * 1000); continue; }
    const j = a && ok(a) ? ((a.body as { job?: Record<string, unknown> }).job ?? null) : null;
    if (!j) {
      // A wrong answer for a moment is waited out; a refusal that repeats ends the wait.
      if (a && a.status >= 400 && a.status < 500) throw new Failed(refusal(a));
      if (++fails >= MAX_FAILS) throw new Failed("The server stopped answering while it built. Run showcase list to see where it stands.");
    } else {
      fails = 0;
      const p = (j.progress ?? {}) as { done?: number; total?: number; step?: string };
      const state = String(j.state);
      const secs = Math.round((ctx.deps.now() - started) / 1000);
      const line = `${state === "queued" ? "Waiting in the queue" : plain(p.step) || "Working"}${typeof p.done === "number" && typeof p.total === "number" && p.total > 0 ? ` (${p.done} of ${p.total})` : ""}, ${secs}s`;
      if (line !== last) ctx.deps.progress(line);
      last = line;
      if (state === "done") {
        if (json) return { out: [JSON.stringify({ job: j })], code: 0 };
        const r = reportLines(String(j.kind), j.report);
        return { out: r.lines, code: r.failed ? 1 : 0 };
      }
      if (state === "failed") return { out: [`It did not finish: ${plain(j.error) || "the build failed."}`, "Run it again; it is safe to repeat."], code: 1 };
      if (state === "cancelled") return { out: ["The job was cancelled. The Showcase may be incomplete; apply it again."], code: 1 };
    }
    if (ctx.deps.now() - started > WAIT_LIMIT_MS) throw new Failed("It is still running after 30 minutes. Run showcase list later to see where it stands.");
    await ctx.deps.sleep(POLL_MS);
  }
}

/** The link the server sent, only when it is a plain address on the server's own origin; else undefined. */
export function safeLink(raw: string, base: string): string | undefined {
  if (/[\u0000-\u001f\u007f-\u009f]/.test(raw)) return undefined;
  try {
    const u = new URL(raw);
    return (u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))) && u.origin === base ? u.href : undefined;
  } catch { return undefined; }
}

/** How many sign-in links `run` asks for at most: what the server keeps waiting for one Showcase. */
const MAX_RUN_LINKS = 20;

/** A one-time sign-in link for one made-up person, or undefined when the server sends none that is safe to print. */
async function makeLink(ctx: Ctx, path: string, person: string, workspace?: string): Promise<string | undefined> {
  const a = await call(ctx, "POST", `${path}/links`, { bytes: JSON.stringify({ person, ...(workspace ? { workspace } : {}) }), type: "application/json" });
  if (!ok(a)) throw new Failed(a.status === 404 && !a.body ? "This server cannot make sign-in links yet." : refusal(a));
  return safeLink(String((a.body as { link?: unknown; url?: unknown }).link ?? (a.body as { url?: unknown }).url ?? ""), ctx.base);
}

/** Asks what an apply would do, with the folder's bundle (or the stored file when no folder is given), and tells it. Changes nothing. */
async function dryRun(ctx: Ctx, path: string, folder: string | undefined, ask: Ask, json: boolean): Promise<RunResult> {
  let body: { bytes: Uint8Array; type: string; digest: string; headers: Record<string, string> } | undefined;
  if (folder) {
    const prepared = await prepare(ctx, folder);
    if ("result" in prepared) return prepared.result;
    body = { bytes: prepared.body, type: "application/zip", digest: await digestOf(prepared.files), headers: askHeaders(ask) };
  }
  const a = await call(ctx, "POST", `${path}/apply?dryRun=1`, body ?? { bytes: "", type: "application/json", headers: askHeaders(ask) });
  if (a.status === 422 && a.body) return { out: serverMistakes(a.body), code: 1 };
  if (!ok(a)) throw new Failed(refusal(a));
  if (json) return { out: [JSON.stringify(a.body)], code: 0 };
  const r = a.body as { wouldApply?: unknown; refusals?: unknown; workspaces?: unknown; removed?: unknown; changes?: unknown; newVersion?: unknown; live?: unknown };
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 100).map(plain) : []);
  const spaces = (Array.isArray(r.workspaces) ? r.workspaces : []) as { slug?: unknown; action?: unknown }[];
  const count = (k: string) => spaces.filter((w) => w.action === k).length;
  const out = ["Dry run: nothing was changed.", `Would be built: ${count("built")} new, ${count("rebuilt")} rebuilt, ${count("unchanged")} unchanged Workspaces.`];
  for (const w of spaces.slice(0, 100)) out.push(`  ${plain(w.slug)}: ${plain(w.action)}`);
  const removed = list(r.removed);
  if (removed.length) out.push(`Would be taken down: ${removed.join(", ")}.`);
  out.push(r.newVersion ? "This would be a new Version." : "The file is the live Version already.", ...list(r.changes).map((c) => `  ${c}`));
  const refusals = list(r.refusals);
  if (refusals.length) out.push("An apply would be refused:", ...refusals.map((x) => `  ${x}`));
  return { out, code: r.wouldApply === false ? 1 : 0 };
}

/** Queues one job (apply, verify, reset, teardown) from the stored file and follows it to its end. */
async function runJob(ctx: Ctx, command: string, path: string, json: boolean, ask: Ask = {}): Promise<RunResult> {
  const route = command === "teardown" ? { method: "DELETE", path } : { method: "POST", path: `${path}/${command}` };
  const hasAsk = command === "apply" && (ask.expectLive !== undefined || ask.source);
  const queued = await call(ctx, route.method, route.path, hasAsk ? { bytes: JSON.stringify(ask), type: "application/json" } : undefined);
  if (!ok(queued)) throw new Failed(refusal(queued));
  const job = (queued.body as { job?: Record<string, unknown> }).job;
  if (!job) throw new Failed("The server did not start a job.");
  return await follow(ctx, job, json);
}

/** Takes `--flag value` out of the arguments. */
function takeFlag(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, v === undefined ? 1 : 2);
  if (v === undefined || v.startsWith("--")) throw new Misuse(`${flag} needs a value.`);
  return v;
}

/** What an apply or a dry run is told beyond the name: the Version it expects to be live and where the file came from. */
type Ask = { expectLive?: number | null; source?: GitSource };

/** Reads `--expect-live` and `--source` out of the arguments (a sentence for the person when one is badly written). */
function takeAsk(args: string[]): Ask {
  const expect = takeFlag(args, "--expect-live");
  const source = takeFlag(args, "--source");
  const ask: Ask = {};
  if (expect !== undefined) {
    if (expect !== "none" && !/^[1-9]\d{0,8}$/.test(expect)) throw new Misuse("--expect-live is the number of a Version, or none.");
    ask.expectLive = expect === "none" ? null : Number(expect);
  }
  if (source !== undefined) {
    const m = /^([A-Za-z0-9._-]{1,100}(?:\/[A-Za-z0-9._-]{1,100}){1,3})@([0-9a-fA-F]{7,64})$/.exec(source);
    if (!m) throw new Misuse("--source is written owner/name@commit, with the commit in hexadecimal.");
    ask.source = { kind: "git", repository: m[1]!, commit: m[2]!.toLowerCase() };
  }
  return ask;
}

/** The same two facts as request headers (the body of an upload or a dry run is the bundle). */
const askHeaders = (ask: Ask): Record<string, string> => ({
  ...(ask.expectLive === undefined ? {} : { "x-showcase-expect-live": ask.expectLive === null ? "none" : String(ask.expectLive) }),
  ...(ask.source ? { "x-showcase-source": JSON.stringify(ask.source) } : {}),
});

type Given = { json: boolean; keyFile: string | undefined; server: string | undefined };

/** The Showcase's name when none is given: the folder's own name, if it is one. */
function nameOfFolder(folder: string): string {
  const name = basename(resolve(folder)).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!NAME.test(name)) throw new Misuse("The folder's name is not a Showcase name (lower-case letters, digits and hyphens, starting with a letter). Give one with --name <name>.");
  return name;
}

/** The word as the server sent it: five groups of letters and digits. Anything else is not printed. */
const WORD = /^[A-Za-z0-9][A-Za-z0-9 -]{6,38}[A-Za-z0-9]$/;

/** `showcase run` and `showcase doctor`: the two wrappers of decision 49 that need the server. */
async function wrapperCommand(rest: string[], given: Given, deps: RemoteDeps): Promise<RunResult> {
  try {
    const args = [...rest];
    const command = args.shift()!;
    if (command === "doctor") {
      if (args.some((a) => a.startsWith("--")) || args.length > 1) return { out: USAGE_REMOTE, code: 2 };
      return await doctor(args[0], given, deps);
    }
    const nameFlag = takeFlag(args, "--name");
    const personFlag = takeFlag(args, "--person");
    const labelFlag = takeFlag(args, "--label");
    const daysFlag = takeFlag(args, "--days");
    const newWord = args.includes("--new-word");
    const left = args.filter((a) => a !== "--new-word");
    if (left.length !== 1 || left[0]!.startsWith("--")) return { out: USAGE_REMOTE, code: 2 };
    const folder = left[0]!;
    const name = nameFlag ?? nameOfFolder(folder);
    if (!NAME.test(name)) return { out: ["A Showcase's name is lower-case letters, digits and hyphens, starting with a letter."], code: 2 };
    const days = daysFlag === undefined ? undefined : Number(daysFlag);
    if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 365)) return { out: ["The days of an Access Word are a whole number from 1 to 365."], code: 2 };
    if (labelFlag !== undefined && (!labelFlag.trim() || labelFlag.length > 80 || /[\u0000-\u001f\u007f]/.test(labelFlag))) return { out: ["An Access Word's label is 1 to 80 characters, for your own list."], code: 2 };
    // The folder is checked here first, so a mistake costs no call and no key.
    const checked = checkFolder(folder);
    if (typeof checked === "string") return { out: [checked], code: 2 };
    if (!checked.ok || !checked.expanded) return { out: [`${folder}/showcase.json has mistakes; nothing was sent.`, ...mistakeLines(`${folder}/showcase.json`, checked)], code: 1 };
    const people = peopleToVisit(checked.expanded);
    const who = personFlag === undefined ? people[0] : people.find((p) => p.person === personFlag);
    if (!who) return { out: [personFlag === undefined ? "The file writes out no person, so there is nobody to open the Showcase as. Add a person to a Workspace." : `${plain(personFlag)} is not a written-out person of the file.`], code: 2 };
    const ctx: Ctx = { base: serverAddress(given.server ?? deps.env.ZIFFR_SHOWCASE_SERVER), key: await readKey(given.keyFile, deps), deps };
    const path = `/api/showcase/v1/showcases/${encodeURIComponent(name)}`;
    const out: string[] = [];
    const stage = async (r: Promise<RunResult>): Promise<RunResult | undefined> => {
      const x = await r;
      if (x.code !== 0) return { out: [...out, ...x.out], code: x.code };
      out.push(...x.out);
      return undefined;
    };
    deps.progress("Checking and storing the file");
    const stored = await stage(push(ctx, name, folder, false));
    if (stored) return stored;
    const built = await stage(runJob(ctx, "apply", path, false));
    if (built) return built;
    const read = await stage(runJob(ctx, "verify", path, false));
    if (read) return read;
    // From here the Showcase stands: a failure now still says so. The word is never written to a file or to the progress line.
    const links: { text: string; url: string }[] = [];
    let word: string | undefined;
    let note: string | undefined;
    let more = "";
    let ends = "";
    try {
      const there = await must(ctx, "GET", path);
      ends = plain((there.showcase as { expiresAt?: unknown } | undefined)?.expiresAt).slice(0, 10);
      const words = await must(ctx, "GET", `${path}/words`);
      const live = (Array.isArray(words.words) ? (words.words as { revoked?: unknown; expiresAt?: unknown }[]) : []).filter((w) => !w.revoked && Date.parse(String(w.expiresAt)) > Date.now()).length;
      if (live > 0 && !newWord) {
        note = `This Showcase has ${live} Access Word${live === 1 ? "" : "s"} already. A word is shown only when it is made, so it is not shown again. For another, run this again with --new-word.`;
      } else {
        const made = await must(ctx, "POST", `${path}/words`, { bytes: JSON.stringify({ person: who.person, workspace: who.workspace, label: labelFlag ?? "showcase run", ...(days === undefined ? {} : { days }) }), type: "application/json" });
        const w = String(made.word ?? "");
        if (!WORD.test(w)) throw new Failed("The server did not send a usable Access Word. Make one in the Partner screen.");
        word = w;
      }
      // One link per person per Workspace; each works once, for a few minutes. The server keeps at most 20 waiting per Showcase.
      let made = 0;
      for (const p of people.slice(0, MAX_RUN_LINKS)) {
        let url: string | undefined;
        try { url = await makeLink(ctx, path, p.person, p.workspace); } catch (e) {
          // With some links made the run still ends well (and prints the word); the rest can be asked for one by one.
          if (!(e instanceof Failed) || !links.length) throw e;
          more = `No more links were made: ${e.message}`;
          break;
        }
        made++;
        if (url) links.push({ text: `  ${plain(p.name)} (${plain(p.role)}, ${plain(p.workspace)}): ${url}`, url });
      }
      if (made < people.length) more = [more, `${people.length - made} more: showcase link ${name} <person> --workspace <slug>`].filter(Boolean).join(" ");
    } catch (e) {
      if (!(e instanceof Failed)) throw e;
      // A word made before the failure is lost on purpose: say so rather than print it late.
      return { out: [...out, `The Showcase is built, but the last step did not work: ${e.message}`, `Run showcase run ${folder} --new-word to try again.`], code: 1 };
    }
    if (given.json) return { out: [JSON.stringify({ name, ...(ends ? { endsOn: ends } : {}), ...(word ? { accessWord: word } : {}), links: links.map((l) => l.url) })], code: 0 };
    out.push(`${name} is ready${ends ? ` and ends on ${ends}` : ""}.`);
    if (word) out.push(`Access Word for ${plain(who.name)}, shown only now. Write it down; it cannot be shown again:`, `  ${word}`);
    if (note) out.push(note);
    if (links.length) out.push("One-time sign-in links (each works once, for a few minutes):", ...links.map((l) => l.text));
    if (more) out.push(more);
    return { out, code: 0 };
  } catch (e) {
    return clientFailure(e);
  }
}

/** `showcase doctor`: one line each for what a run needs, with the fix; it changes nothing. */
async function doctor(folder: string | undefined, given: Given, deps: RemoteDeps): Promise<RunResult> {
  const out: string[] = [];
  let bad = 0;
  const good = (what: string) => out.push(`ok       ${what}`);
  const fail = (what: string, fix: string) => { bad++; out.push(`NOT OK   ${what}`, `         Fix: ${fix}`); };
  if (folder !== undefined) {
    const checked = checkFolder(folder);
    if (typeof checked === "string") fail(checked, "Name the folder that holds showcase.json, or run showcase new <folder>.");
    else if (!checked.ok) fail(`${folder}/showcase.json has ${checked.mistakes.length} mistake${checked.mistakes.length === 1 ? "" : "s"}.`, `Run showcase check ${folder}; it lists each with its line.`);
    else good(`${folder}/showcase.json is a valid Showcase File.`);
  }
  let base: string | undefined;
  try { base = serverAddress(given.server ?? deps.env.ZIFFR_SHOWCASE_SERVER); good(`Server address: ${base}`); } catch (e) {
    fail(e instanceof Misuse ? e.message : "The server address is not usable.", "Set ZIFFR_SHOWCASE_SERVER or pass --server <address>, an https address.");
  }
  let key: string | undefined;
  try { key = await readKey(given.keyFile, deps); good("A Showcase Key is given, in a file only you can read or in the environment."); } catch (e) {
    fail(e instanceof Misuse ? e.message : "The Showcase Key could not be read.", "Put the key in a file, run chmod 600 on it and pass --key-file <file>, or set ZIFFR_SHOWCASE_KEY.");
  }
  if (!base || !key) {
    out.push("The checks against the server were skipped: they need the address and the key above.");
    return { out, code: 1 };
  }
  const ctx: Ctx = { base, key, deps };
  const status = await call(ctx, "GET", "/api/showcase/v1/status").catch(() => undefined);
  if (!status) {
    fail(`The server at ${base} did not answer.`, "Check the address and your connection; ask the server's operator whether it is up.");
    return { out, code: 1 };
  }
  if (status.status === 401) {
    fail("The server does not accept the key: it is wrong, expired, revoked, or its Showcase Partner is suspended.", "Make a new Showcase Key in the Partner screen (a key lasts 90 days by default).");
    return { out, code: 1 };
  }
  if (status.status === 403) {
    fail("The key may not read the server's status.", "Make a new key with the showcase:read scope.");
    return { out, code: 1 };
  }
  if (!ok(status)) {
    fail(`The server answered: ${refusal(status)}`, "Try again in a minute; if it stays, ask the server's operator.");
    return { out, code: 1 };
  }
  const s = status.body!;
  const p = s.partner as { name?: unknown } | undefined;
  good(`The key works for the Showcase Partner ${plain(p?.name)}, and may read.`);
  const formats = Array.isArray(s.formats) ? (s.formats as unknown[]).map(String) : [];
  if (formats.includes(SHOWCASE_FORMAT)) good(`The server builds ${SHOWCASE_FORMAT}, as this client writes (Runner version ${Number(s.runnerVersion) || "unknown"}).`);
  else if (formats.some((f) => f > SHOWCASE_FORMAT)) fail(`The server builds ${formats.map(plain).join(", ")}, which is newer than this client writes (${SHOWCASE_FORMAT}).`, "Update the client: npm install -g @ziffr/showcase@latest");
  else fail(`The server builds ${formats.map(plain).join(", ") || "no format"}, older than this client writes (${SHOWCASE_FORMAT}).`, "Change the format line of showcase.json to the server's, or ask the server's operator to update.");
  if (status.serverDate !== undefined) {
    const skew = Math.round(Math.abs(Date.now() - status.serverDate) / 1000);
    if (skew > 300) fail(`Your clock differs from the server's by about ${Math.round(skew / 60)} minutes.`, "Set your computer's clock automatically; a one-time link and a key end by the clock.");
    else good("Your clock agrees with the server's.");
  }
  const q = s.quota as { used?: number; max?: number } | undefined;
  if (q && typeof q.used === "number" && typeof q.max === "number") {
    if (q.used >= q.max) fail(`All ${q.max} Showcases of the quota are used.`, "Take one down with showcase teardown <name>, or ask the server's operator for more.");
    else good(`${q.used} of ${q.max} Showcases used.`);
  }
  const list = await call(ctx, "GET", "/api/showcase/v1/showcases").catch(() => undefined);
  const rows = list && ok(list) && Array.isArray(list.body!.showcases) ? (list.body!.showcases as { name?: unknown; expiresAt?: unknown; attention?: unknown }[]) : [];
  if (list && !ok(list)) fail(`The list of Showcases was refused: ${refusal(list)}`, "Make a new key with the showcase:read scope.");
  let trouble = 0;
  for (const r of rows) {
    const days = Math.floor((Date.parse(String(r.expiresAt)) - Date.now()) / 86_400_000);
    const n = plain(r.name);
    if (r.attention) { trouble++; fail(`${n} needs attention: ${plain(r.attention)}`, `Run showcase apply ${n} to build it again.`); }
    if (Number.isFinite(days) && days < 0) { trouble++; fail(`${n} has ended.`, `Run showcase extend ${n} <days>, or showcase teardown ${n}.`); }
    else if (Number.isFinite(days) && days <= 7) { trouble++; fail(`${n} ends in ${days} day${days === 1 ? "" : "s"}.`, `Run showcase extend ${n} <days> (1 to 60).`); }
  }
  if (rows.length > 0 && trouble === 0) good(`${rows.length} Showcase${rows.length === 1 ? "" : "s"}, none ending within a week.`);
  if (rows[0]) {
    // A read of the words list tells whether the key may make Access Words, and changes nothing.
    const w = await call(ctx, "GET", `/api/showcase/v1/showcases/${encodeURIComponent(plain(rows[0].name))}/words`).catch(() => undefined);
    if (w && w.status === 403) fail("The key may not make Access Words.", "Make a new key with the showcase:words scope.");
    else if (w && ok(w)) good("The key may make Access Words.");
  }
  out.push(bad ? `${bad} thing${bad === 1 ? "" : "s"} to fix before showcase run.` : "Everything a run needs is in place.");
  return { out, code: bad ? 1 : 0 };
}


/** The line of decision 17 for the live Version of a list (or nothing when there is none), as lines of `status` and `list`. */
function versionLines(got: { rows: VersionRow[] } | undefined): string[] {
  if (!got) return [];
  const { live, newest } = liveAndNewest(got.rows);
  return live ? [versionLine(live, newest)] : [];
}

/** The Versions of one Showcase, newest first (a wrong row is left out). */
async function versionsOf(ctx: Ctx, path: string): Promise<{ rows: VersionRow[]; body: Record<string, unknown> }> {
  const body = await must(ctx, "GET", `${path}/versions`);
  return { rows: readVersions(body), body };
}

/** `showcase versions <name>`: one line per Version, with where it came from (decision 17). */
async function versionsCommand(ctx: Ctx, path: string, json: boolean): Promise<RunResult> {
  const { rows, body } = await versionsOf(ctx, path);
  if (json) return { out: [JSON.stringify(body)], code: 0 };
  if (!rows.length) return { out: ["No Version yet. The first apply makes one."], code: 0 };
  const { newest } = liveAndNewest(rows);
  return { out: rows.map((r) => `${r.seq}  ${r.state}${r.pinned ? " (pinned)" : ""}${r.bundleKept ? "" : " (file no longer kept)"}  ${versionLine(r, r.state === "live" ? newest : undefined)}`), code: 0 };
}

/** The plan one side of `diff` stands for: a Version's stored plan, or a folder's plan made here (offline, nothing of the folder runs). */
async function planOfSide(ctx: Ctx, path: string, side: DiffSide, rows: VersionRow[]): Promise<{ label: string; plan: import("./plan.js").ShowcasePlan }> {
  if (side.kind === "folder") {
    const checked = checkFolder(side.folder);
    if (typeof checked === "string") throw new Misuse(checked);
    if (!checked.ok || !checked.expanded) throw new Failed(`${plain(side.folder)} has mistakes, so it cannot be compared yet. Run showcase check first.`);
    return { label: `the folder ${plain(side.folder)}`, plan: plan(checked.expanded) };
  }
  const seq = sideSeq(side, rows);
  if ("message" in seq) throw new Failed(seq.message);
  const got = await must(ctx, "GET", `${path}/versions/${seq.seq}`);
  const p = asPlan((got.version as { plan?: unknown } | undefined)?.plan);
  if (!p) throw new Failed(`The server's plan of Version ${seq.seq} is not one this client reads. Update the client: npm install -g @ziffr/showcase@latest`);
  return { label: `Version ${seq.seq}`, plan: p };
}

/** `showcase diff <name> <a> <b>`: what two Versions (or a Version and a folder) build differently, from their plans; no bundle is needed. */
async function diffCommand(ctx: Ctx, path: string, a: string, b: string, json: boolean): Promise<RunResult> {
  const sides = [diffSide(a), diffSide(b)] as const;
  const rows = sides.some((x) => x.kind !== "folder") ? (await versionsOf(ctx, path)).rows : [];
  const left = await planOfSide(ctx, path, sides[0], rows);
  const right = await planOfSide(ctx, path, sides[1], rows);
  const lines = diffPlans(left.plan, right.plan).map((l) => clean(l, 400));
  if (json) return { out: [JSON.stringify({ from: left.label, to: right.label, changes: lines })], code: 0 };
  return { out: [`${left.label} compared with ${right.label}:`, ...lines], code: 0 };
}

/** `showcase apply-from-git <name> <folder>` (spec 0102 decisions 7, 9, 10 and 21): the apply of a CI job on the main branch as one command. The file is
 * data: nothing in the folder runs. The live Version's commit must be an ancestor of this checkout's HEAD, or the run is refused in words. */
async function applyFromGit(ctx: Ctx, name: string, folder: string, source: GitSource, dry: boolean, json: boolean): Promise<RunResult> {
  const path = `/api/showcase/v1/showcases/${encodeURIComponent(name)}`;
  const { rows } = await versionsOf(ctx, path);
  const decision = await ancestryRule(rows, source.repository, async (commit) => (ctx.deps.gitIsAncestor ? await ctx.deps.gitIsAncestor(commit) : "unknown"));
  if (!decision.go) return { out: [decision.message], code: 1 };
  const ask: Ask = { expectLive: decision.expectLive, source };
  const out = decision.note ? [decision.note] : [];
  if (dry) {
    const r = await dryRun(ctx, path, folder, ask, json);
    return { out: json ? r.out : [...out, ...r.out], code: r.code };
  }
  const pushed = await push(ctx, name, folder, false, ask);
  if (pushed.code !== 0) return { out: [...out, ...pushed.out], code: pushed.code };
  if (pushed.held) return { out: [...out, ...pushed.out], code: 0 };
  for (const line of [...out, ...pushed.out]) ctx.deps.progress(line);
  const applied = await runJob(ctx, "apply", path, false, ask);
  if (applied.code !== 0) return { out: [...out, ...applied.out], code: applied.code };
  const read = await runJob(ctx, "verify", path, false);
  const after = liveAndNewest((await versionsOf(ctx, path)).rows);
  const done = after.live ? `Version ${after.live.seq} is live: ${versionLine(after.live, after.newest)}.` : "Applied.";
  if (json) return { out: [JSON.stringify({ name, version: after.live?.seq ?? null, verified: read.code === 0 })], code: read.code };
  return { out: [...out, ...applied.out, ...read.out, ...(read.code === 0 ? [done] : [])], code: read.code };
}

/** Takes the five `--source-*` flags out of the arguments. */
function takeSourceFlags(args: string[]): SourceFlags {
  const f: SourceFlags = {};
  for (const k of ["repository", "commit", "ref", "run", "actor"] as const) {
    const v = takeFlag(args, `--source-${k}`);
    if (v !== undefined) f[k] = v;
  }
  return f;
}

/** Runs one remote command with its arguments (without `node` and the script). `--format github` turns the result into annotations and summary lines. */
export async function runRemote(argv: string[], deps: RemoteDeps): Promise<RunResult> {
  const args = [...argv];
  let github = false;
  try { github = takeFlag(args, "--format") === "github"; } catch { return { out: ["--format takes github."], code: 2 }; }
  if (args.includes("--format")) return { out: ["--format takes github."], code: 2 };
  // In github mode the progress lines go through the same escaping as the result: one can name the live Version's repository, which the server sent.
  const safe: RemoteDeps = github ? { ...deps, progress: (line) => { for (const l of githubOutput([line], 0)) deps.progress(l); } } : deps;
  const r = await runRemoteInner(args, safe);
  return github ? { out: githubOutput(r.out, r.code), code: r.code } : r;
}

/** `status [<name>]`: the Partner, the quota, the formats, and the line of decision 17 for the named Showcase. */
async function statusCommand(ctx: Ctx, path: string, name: string | undefined, json: boolean): Promise<RunResult> {
  const { s } = await serverStatus(ctx);
  if (json) return { out: [JSON.stringify(s)], code: 0 };
  const p = s.partner as { name?: unknown; slug?: unknown } | undefined;
  const mine = name ? versionLines(await versionsOf(ctx, path).catch(() => undefined)) : [];
  return { out: [`Showcase Partner: ${plain(p?.name)} (${plain(p?.slug)})`, quotaLine(s.quota) ?? "", `The server builds: ${(Array.isArray(s.formats) ? s.formats : []).map(plain).join(", ")} (Runner version ${Number(s.runnerVersion) || "unknown"}).`, ...mine].filter(Boolean), code: 0 };
}

/** `list`: each Showcase, and under the first twenty the line of decision 17 (a Showcase whose Versions cannot be read simply has none). */
async function listCommand(ctx: Ctx, json: boolean): Promise<RunResult> {
  const l = await must(ctx, "GET", "/api/showcase/v1/showcases");
  if (json) return { out: [JSON.stringify(l)], code: 0 };
  const rows = (Array.isArray(l.showcases) ? l.showcases : []) as { name?: unknown; state?: unknown; expiresAt?: unknown; warning?: unknown; attention?: unknown }[];
  const out: string[] = [];
  let asked = 0;
  for (const r of rows) {
    out.push(`${plain(r.name)}  ${plain(r.state)}  ends ${plain(r.expiresAt).slice(0, 10)}${r.attention ? `  NEEDS ATTENTION: ${plain(r.attention)}` : ""}${r.warning ? `  ${plain(r.warning)}` : ""}`);
    if (asked++ < 20 && NAME.test(String(r.name))) out.push(...versionLines(await versionsOf(ctx, `/api/showcase/v1/showcases/${encodeURIComponent(String(r.name))}`).catch(() => undefined)).map((x) => `  ${x}`));
  }
  if (!rows.length) out.push("No Showcases yet. Make one with showcase push <name> <folder>.");
  return { out: [...out, quotaLine(l.quota) ?? ""].filter(Boolean), code: 0 };
}

/** The three words of `kpis`, taken out of the arguments as the server's query; other commands keep theirs. */
function takeKpiFlags(rest: string[]): URLSearchParams {
  const asked = new URLSearchParams();
  if (rest[0] !== "kpis") return asked;
  for (const [flag, field] of [["--industry", "industry"], ["--use-type", "useType"], ["--function", "function"]] as const) {
    const v = takeFlag(rest, flag);
    if (v !== undefined) asked.set(field, v);
  }
  return asked;
}

/** `kpis`: the server's suggestions for one industry and kind of use, each with where it comes from. Server text is untrusted and cut. */
async function kpisCommand(ctx: Ctx, asked: URLSearchParams, json: boolean): Promise<RunResult> {
  const got = await must(ctx, "GET", `/api/showcase/v1/kpis?${asked.toString()}`);
  if (json) return { out: [JSON.stringify(got)], code: 0 };
  const rows = (Array.isArray(got.kpis) ? got.kpis : []).slice(0, 100) as Record<string, unknown>[];
  if (!rows.length) return { out: ["No suggestions for this industry and kind of use."], code: 0 };
  const often = (v: unknown) => (Number(v) >= 3 ? `${Number(v)} or more` : "fewer than 3");
  return {
    out: rows.map((r) => {
      const good = r.goodDirection === "up" || r.goodDirection === "down" ? `${r.goodDirection} is good` : r.goodDirection === "range" ? "good within a range" : "";
      const facts = [plain(r.function), plain(r.unit), good, r.calculated === true ? `calculated${r.formula ? `: ${plain(r.formula)}` : ""}` : ""].filter(Boolean).join("; ");
      const from = r.source === "interviews" ? `from interviews: agreed ${often(r.agreed)}, accepted as proposed ${often(r.accepted)}, changed ${often(r.changed)}` : "starter suggestion, not yet backed by interviews";
      return `${plain(r.name)} (${facts}) [${from}]`;
    }),
    code: 0,
  };
}

/** rollback, pin, unpin, hold and unhold: one change to which Version is live, followed when it queues a job. */
async function pinCommand(ctx: Ctx, path: string, { change, name, version }: { change: string; name: string; version: string | undefined }, json: boolean): Promise<RunResult> {
  if (version !== undefined && !/^[1-9]\d{0,8}$/.test(version)) return { out: ["The Version is its number, as showcase versions lists it."], code: 2 };
  const done = await must(ctx, "POST", `${path}/${change}`, version === undefined ? undefined : { bytes: JSON.stringify({ version: Number(version) }), type: "application/json" });
  if (change === "rollback") return await follow(ctx, done.job as Record<string, unknown>, json);
  if (json) return { out: [JSON.stringify(done)], code: 0 };
  const pins = (Array.isArray(done.pinned) ? done.pinned : []).map(Number).filter(Number.isInteger);
  const line = `${name} is ${done.held === true ? "held" : "not held"}${pins.length ? `; pinned: Version ${pins.join(", ")}` : ""}.`;
  if (!done.job) return { out: [line], code: 0 };
  ctx.deps.progress(line);
  return await follow(ctx, done.job as Record<string, unknown>, json);
}

async function runRemoteInner(argv: string[], deps: RemoteDeps): Promise<RunResult> {
  const args = [...argv];
  try {
    const json = args.includes("--json");
    const rest = args.filter((a) => a !== "--json" && a !== "--oidc");
    const partnerFlag = takeFlag(rest, "--partner");
    const keyFile = takeFlag(rest, "--key-file");
    const server = takeFlag(rest, "--server");
    const sourceFlags = takeSourceFlags(rest);
    const asked = takeKpiFlags(rest);
    const ask = takeAsk(rest);
    const workspace = takeFlag(rest, "--workspace");
    // A CI job with no key of its own uses the job's identity token (decision 26): the key lasts 15 minutes and is never stored.
    const noKey = !keyFile && !deps.env.ZIFFR_SHOWCASE_KEY && !deps.env.ZIFFR_SHOWCASE_KEY_FILE;
    const oidc = args.includes("--oidc") || (rest[0] === "apply-from-git" && noKey && !!deps.env.ACTIONS_ID_TOKEN_REQUEST_URL);
    const partner = partnerFlag ?? (oidc ? deps.env.ZIFFR_SHOWCASE_PARTNER : undefined);
    const dry = rest.includes("--dry-run");
    if (dry) rest.splice(rest.indexOf("--dry-run"), 1);
    const fromGit = rest[0] === "apply-from-git";
    const sourceGiven = Object.keys(sourceFlags).length > 0;
    if ((dry || ask.expectLive !== undefined || ask.source || sourceGiven) && rest[0] !== "apply" && !(fromGit && !ask.source && ask.expectLive === undefined)) return { out: ["--dry-run, --expect-live, --source and --source-* belong to showcase apply; apply-from-git takes --dry-run and --source-*."], code: 2 };
    if (ask.source && sourceGiven) return { out: ["Give --source or the --source-* flags, not both."], code: 2 };
    if (rest[0] === "apply" && sourceGiven) {
      const made = readSource({}, sourceFlags);
      if (!made.ok) return { out: [made.message], code: 2 };
      ask.source = made.source;
    }
    if (workspace !== undefined && rest[0] !== "link") return { out: ["--workspace belongs to showcase link."], code: 2 };
    if (workspace !== undefined && !/^[a-z][a-z0-9-]{0,39}$/.test(workspace)) return { out: ["A Workspace is named by its slug, as in the Showcase File."], code: 2 };
    if (rest[0] === "run" || rest[0] === "doctor") return await wrapperCommand(rest, { json, keyFile, server }, deps);
    const [command, name, extra, ...more] = rest;
    if (rest.some((a) => a.startsWith("--")) || !command || !(REMOTE_COMMANDS as readonly string[]).includes(command)) return { out: USAGE_REMOTE, code: 2 };
    const needsName = command !== "status" && command !== "list" && command !== "login" && command !== "kpis";
    const optionalName = command === "status";
    const wanted = command === "diff" ? 2 : ["push", "extend", "link", "rollback", "pin", "apply-from-git"].includes(command) ? 1 : 0;
    const extras = [extra, ...more].filter((x) => x !== undefined).length;
    if ((needsName && !name) || (!needsName && !optionalName && name) || (command === "apply" || command === "unpin" ? extras > 1 : extras !== wanted)) return { out: USAGE_REMOTE, code: 2 };
    if ((needsName || (optionalName && name)) && !NAME.test(name!)) return { out: ["A Showcase's name is lower-case letters, digits and hyphens, starting with a letter."], code: 2 };
    const base = serverAddress(server ?? deps.env.ZIFFR_SHOWCASE_SERVER);
    if (oidc && (!needsName || keyFile)) return { out: ["--oidc needs the name of one Showcase and no key file."], code: 2 };
    if (fromGit) {
      // The pipeline's own facts first, so a missing one is said before any key is asked for or any token is exchanged.
      const source = readSource(deps.env, sourceFlags);
      if (!source.ok) return { out: [source.message], code: 2 };
      const folder = extra!;
      if (!existsSync(join(resolve(folder), "showcase.json"))) return { out: [`${plain(folder)} has no showcase.json.`], code: 2 };
      const key = oidc ? await oidcKey(base, name!, partner, deps) : await readKey(keyFile, deps);
      return await applyFromGit({ base, key, deps }, name!, folder, source.source, dry, json);
    }
    const ctx: Ctx = { base, key: oidc ? await oidcKey(base, name!, partner, deps) : await readKey(keyFile, deps), deps };
    const path = `/api/showcase/v1/showcases/${encodeURIComponent(name ?? "")}`;
    if (dry) return await dryRun(ctx, path, extra, ask, json);
    switch (command) {
      case "status": return await statusCommand(ctx, path, name, json);
      case "list": return await listCommand(ctx, json);
      case "versions": return await versionsCommand(ctx, path, json);
      case "diff": return await diffCommand(ctx, path, extra!, more[0]!, json);
      case "push": return await push(ctx, name!, extra!, json);
      case "rollback": case "pin": case "unpin": case "hold": case "unhold": return await pinCommand(ctx, path, { change: command, name: name!, version: extra }, json);
      case "extend": {
        const days = Number(extra);
        if (!Number.isInteger(days) || days < 1 || days > 60) return { out: ["The days are a whole number from 1 to 60."], code: 2 };
        const r = await must(ctx, "PATCH", path, { bytes: JSON.stringify({ extendDays: days }), type: "application/json" });
        const s = r.showcase as { expiresAt?: unknown } | undefined;
        return { out: json ? [JSON.stringify(r)] : [`${name} now ends on ${plain(s?.expiresAt).slice(0, 10)}.`], code: 0 };
      }
      case "kpis": return await kpisCommand(ctx, asked, json);
      case "login": {
        // The server answers {url, expiresAt}; the token is in the address after the # sign, so it is printed once and never logged.
        const r = await must(ctx, "POST", "/api/showcase/v1/login");
        const link = safeLink(String(r.url ?? ""), ctx.base);
        if (!link) throw new Failed("The server did not send a link.");
        return { out: json ? [JSON.stringify({ link, expiresAt: typeof r.expiresAt === "string" ? plain(r.expiresAt) : undefined })] : ["One-time sign-in link for your Partner screen. It works once and for ten minutes; do not share it:", link, "Open it, then press Sign in; the screen stays open for eight hours."], code: 0 };
      }
      case "link": {
        if (!/^[a-z][a-z0-9-]{0,39}$/.test(extra!)) return { out: ["A made-up person is named in lower-case letters, digits and hyphens, as in the Showcase File."], code: 2 };
        const link = await makeLink(ctx, path, extra!, workspace);
        if (!link) throw new Failed("The server did not send a link.");
        return { out: json ? [JSON.stringify({ link })] : ["One-time sign-in link (it works once, for a few minutes):", link], code: 0 };
      }
      default: {
        // apply, verify, reset, teardown: each queues a job from the stored file and follows it.
        if (command === "apply" && extra) {
          const pushed = await push(ctx, name!, extra, false, ask);
          if (pushed.code !== 0) return pushed;
          if (!json) for (const line of pushed.out) deps.progress(line);
        }
        return await runJob(ctx, command, path, json, ask);
      }
    }
  } catch (e) {
    return clientFailure(e);
  }
}
