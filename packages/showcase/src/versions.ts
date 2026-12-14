// Showcase Versions on the command line (GLOSSARY: Showcase Version, Showcase File; spec 0102 decisions 9, 10, 17, 18 and 23): where an
// apply came from (read from the standard variables of GitHub and GitLab, or from `--source-*` flags), the one line that says it, the
// ancestry rule and the names of the two sides of `diff`. Pure: git and the server come in from remote.ts. Everything the server says
// about a Version is untrusted text: every string is cut short and stripped of control characters before it is part of a line.

/** Where a file came from, as the pipeline states it (a key can state anything; only the CI system's token proves it, decision 20). */
export type GitSource = { kind: "git"; repository: string; commit: string; ref?: string; run?: string; actor?: string };

const REPO = /^[A-Za-z0-9._-]{1,100}(?:\/[A-Za-z0-9._-]{1,100}){1,3}$/;
const COMMIT = /^[0-9a-fA-F]{7,64}$/;
// Header-safe: printable ASCII only, because the source travels in a request header on an upload.
const ASCII = (max: number) => new RegExp(`^[\\x20-\\x7e]{1,${max}}$`);

/** One value of a source, or undefined when it is not plain printable ASCII of the right length (a doubtful value is left out, never repaired). */
function text(v: string | undefined, max: number): string | undefined {
  const t = (v ?? "").trim();
  return ASCII(max).test(t) ? t : undefined;
}

/** What the `--source-*` flags said. */
export type SourceFlags = { repository?: string; commit?: string; ref?: string; run?: string; actor?: string };

/** The source from the flags first, then from the variables of GitHub Actions or GitLab CI. A sentence when it cannot be made. */
export function readSource(env: Record<string, string | undefined>, flags: SourceFlags): { ok: true; source: GitSource } | { ok: false; message: string } {
  const gh = env.GITHUB_ACTIONS === "true";
  const gl = env.GITLAB_CI === "true";
  const fromEnv: SourceFlags = gh
    ? {
        repository: env.GITHUB_REPOSITORY, commit: env.GITHUB_SHA, ref: env.GITHUB_REF_NAME,
        ...(env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID ? { run: `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` } : {}),
        actor: env.GITHUB_ACTOR,
      }
    : gl
      ? { repository: env.CI_PROJECT_PATH, commit: env.CI_COMMIT_SHA, ref: env.CI_COMMIT_REF_NAME, run: env.CI_PIPELINE_URL, actor: env.GITLAB_USER_LOGIN }
      : {};
  const repository = flags.repository ?? fromEnv.repository;
  const commit = flags.commit ?? fromEnv.commit;
  if (!repository || !commit) return { ok: false, message: "This command must know the repository and the commit the file comes from. Run it in GitHub Actions or GitLab CI, or give --source-repository <owner/name> and --source-commit <commit>." };
  if (!REPO.test(repository)) return { ok: false, message: "The repository is written owner/name (letters, digits, dots, hyphens and underscores)." };
  if (!COMMIT.test(commit)) return { ok: false, message: "The commit is hexadecimal, 7 to 64 characters." };
  const ref = text(flags.ref ?? fromEnv.ref, 200);
  const runText = text(flags.run ?? fromEnv.run, 300);
  const run = runText && /^https:\/\//.test(runText) ? runText : undefined;
  const actor = text(flags.actor ?? fromEnv.actor, 80);
  return { ok: true, source: { kind: "git", repository, commit: commit.toLowerCase(), ...(ref ? { ref } : {}), ...(run ? { run } : {}), ...(actor ? { actor } : {}) } };
}

const CONTROL = new RegExp(`[\\u0000-\\u001f\\u007f-\\u009f${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`, "g");
/** Server text for a terminal: no control characters, at most `max` characters. */
export const clean = (s: unknown, max = 300): string => String(s ?? "").replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** One Version as `GET /versions` sends it (only the fields the line uses; everything is checked here). */
export type VersionRow = {
  seq: number; state: string; source: { kind?: string; repository?: string; commit?: string; ref?: string; actor?: string }; restoredFrom: number | null;
  provenance: string; appliedAt: string; metaLabel: string | null; pinned: boolean; bundleKept: boolean;
};

/** The Versions of a list reply, as far as they are well formed (a wrong row is left out, never guessed). */
export function readVersions(body: unknown): VersionRow[] {
  const rows = (body as { versions?: unknown } | null)?.versions;
  if (!Array.isArray(rows)) return [];
  const out: VersionRow[] = [];
  for (const r of rows.slice(0, 100) as Record<string, unknown>[]) {
    if (!r || typeof r !== "object" || !Number.isInteger(r.seq) || (r.seq as number) < 1) continue;
    const s = (r.source && typeof r.source === "object" ? r.source : {}) as Record<string, unknown>;
    out.push({
      seq: r.seq as number, state: clean(r.state, 20), restoredFrom: Number.isInteger(r.restoredFrom) ? (r.restoredFrom as number) : null,
      source: { kind: clean(s.kind, 20), repository: clean(s.repository, 200), commit: clean(s.commit, 64), ref: clean(s.ref, 200), actor: clean(s.actor, 80) },
      provenance: clean(r.provenance, 20), appliedAt: clean(r.appliedAt, 40), metaLabel: typeof r.metaLabel === "string" ? clean(r.metaLabel, 200) : null,
      pinned: r.pinned === true, bundleKept: r.bundleKept === true,
    });
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "12 Mar 14:02 UTC" from an ISO time, or the text itself when it is not a time. */
function when(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return clean(iso, 40);
  const d = new Date(t);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** The line of decision 17 for one Version; `newest` is the newest Version of the list, to say when the live one is not it. */
export function versionLine(v: VersionRow, newest?: VersionRow): string {
  const label = v.metaLabel ? ` '${v.metaLabel}'` : "";
  const how = v.source.kind === "git"
    ? `Applied from ${v.source.repository || "a repository"}${v.source.commit ? ` commit ${v.source.commit.slice(0, 7)}` : ""}${v.source.ref ? ` (${v.source.ref})` : ""}${v.source.actor ? ` by ${v.source.actor}` : ""}`
    : v.source.kind === "rollback"
      ? `Restored from Version ${v.restoredFrom ?? "?"} by a rollback`
      : "Applied by hand with the command line";
  const proof = v.provenance === "verified" ? "verified" : "stated by the pipeline, not verified";
  const own = `${how}, ${when(v.appliedAt)}, Version ${v.seq}${label}, check passed, ${proof}`;
  const behind = newest && newest.seq > v.seq ? `. Live is Version ${v.seq}; the repository is at Version ${newest.seq}` : "";
  const state = v.state === "held" ? ", held" : "";
  return `${own}${state}${behind}`;
}

/** The live Version of a list, and the newest one (a held Version can be newer than the live one). */
export function liveAndNewest(rows: VersionRow[]): { live?: VersionRow; newest?: VersionRow } {
  const live = rows.find((r) => r.state === "live");
  const newest = rows.reduce<VersionRow | undefined>((a, r) => (!a || r.seq > a.seq ? r : a), undefined);
  return { ...(live ? { live } : {}), ...(newest ? { newest } : {}) };
}

/** What the ancestry rule decides before an apply from git. `ask` is the git answer for the live commit: yes, no, or not in this checkout. */
export type Ancestry =
  | { go: true; expectLive: number | null; note?: string }
  | { go: false; message: string };

/** Decision 10: the live Version's commit must be an ancestor of HEAD, or the run is an old one and is refused in words. */
export function ancestryRule(rows: VersionRow[], repository: string, ask: (commit: string) => Promise<"yes" | "no" | "unknown">): Promise<Ancestry> {
  return (async (): Promise<Ancestry> => {
    const { live } = liveAndNewest(rows);
    if (!live) return { go: true, expectLive: null, note: "No Version yet: this is the first apply." };
    if (live.source.kind === "rollback") return { go: false, message: `Live is Version ${live.seq}, restored from Version ${live.restoredFrom ?? "?"} by a rollback. Applying the repository's file now would undo it. Run showcase unhold, or apply by hand, when that is what you want.` };
    if (live.source.kind !== "git" || (live.source.repository ?? "").toLowerCase() !== repository.toLowerCase()) {
      return { go: true, expectLive: live.seq, note: `Live is Version ${live.seq}, applied ${live.source.kind === "git" ? `from ${live.source.repository || "another repository"}` : "by hand"}, not from ${repository}. It will be replaced.` };
    }
    const commit = live.source.commit ?? "";
    // Only a whole hash (40 or 64): a shorter one could also be the name of a tag or branch in the checkout, which would stand in for the live commit.
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(commit)) return { go: false, message: `Live is Version ${live.seq}, but its commit is not one that can be compared. Apply by hand if you mean to replace it.` };
    const answer = await ask(commit);
    const short = commit.slice(0, 7);
    if (answer === "no") return { go: false, message: `The live Showcase is already at a newer commit (${short}). To go back, use showcase rollback.` };
    if (answer === "unknown") return { go: false, message: `The live Showcase is at commit ${short}, which this checkout does not hold, so its order cannot be checked. Check out the whole history (fetch-depth: 0 in GitHub Actions) and run again.` };
    return { go: true, expectLive: live.seq };
  })();
}

/** One side of `diff`: a Version number, `live`, `previous`, or a folder. */
export type DiffSide = { kind: "version"; seq: number } | { kind: "live" } | { kind: "previous" } | { kind: "folder"; folder: string };

/** Reads the name of a side. A number is a Version; the two words are the two words; anything else is a folder. */
export function diffSide(arg: string): DiffSide {
  if (/^[1-9]\d{0,8}$/.test(arg)) return { kind: "version", seq: Number(arg) };
  if (arg === "live") return { kind: "live" };
  if (arg === "previous") return { kind: "previous" };
  return { kind: "folder", folder: arg };
}

/** The Version number a side names, from the list (undefined for a folder); a sentence when the list has no such Version. */
export function sideSeq(side: DiffSide, rows: VersionRow[]): { seq?: number } | { message: string } {
  if (side.kind === "folder") return {};
  if (side.kind === "version") return rows.some((r) => r.seq === side.seq) ? { seq: side.seq } : { message: `There is no Version ${side.seq}. showcase versions lists them.` };
  const { live } = liveAndNewest(rows);
  if (!live) return { message: "There is no live Version yet." };
  if (side.kind === "live") return { seq: live.seq };
  const before = rows.filter((r) => r.seq < live.seq && r.state !== "held" && r.state !== "failed").sort((a, b) => b.seq - a.seq)[0];
  return before ? { seq: before.seq } : { message: "There is no Version before the live one." };
}

/** A plan from the server as far as `diffPlans` needs it, or undefined when it is not a plan of this format. */
export function asPlan(v: unknown): import("./plan.js").ShowcasePlan | undefined {
  const p = v as { format?: unknown; organisation?: unknown; workspaces?: unknown; themes?: unknown } | null;
  if (!p || p.format !== "ziffr.showcase.plan/1" || typeof p.organisation !== "string" || !Array.isArray(p.workspaces) || !Array.isArray(p.themes)) return undefined;
  return p as import("./plan.js").ShowcasePlan;
}
