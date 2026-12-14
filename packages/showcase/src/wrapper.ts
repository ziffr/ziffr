// The pure parts of the wrapper commands `showcase new`, `run` and `doctor` (GLOSSARY: Showcase File, Showcase Runner): scaffolding
// a folder from an example, the list of made-up people whose visit links `run` prints, and the lines of the doctor's report. No
// database here: the Runner's own apply, verify and signin do the building, and the doctor's facts are read by the caller.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { BuildState } from "./build-state.js";
import { checklistText, type Sector } from "./brief-questions.js";
import type { ExpandedShowcase } from "./format.js";
import { readJsonText } from "./json-text.js";
import { SHOWCASE_FORMAT } from "./vocabulary.js";

/** The examples `showcase new --from` may copy: the folders under docs/guides/examples/showcases. */
export const EXAMPLES = ["fund", "kestrel-precision", "boreal-chemicals", "alpenflug-rescue"] as const;

/** The examples folder of this repository, found from this file (the source and the build sit at the same depth). */
export const EXAMPLES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases");

/** The neutral fund that ships inside the package (the source and the build both sit one folder below the package root). */
export const PACKAGED_FUND = resolve(dirname(fileURLToPath(import.meta.url)), "../examples/fund-with-brief");

/** What a scaffolded folder keeps out of git: Showcase Keys and Access Words are secrets, and the handover is made again on demand. */
export const SCAFFOLD_GITIGNORE = ["# A Showcase Key or an Access Word is a secret: never commit one.", "*.key", "zsk_*", ".env", ".env.*", "*.word", "handover.md", "handover.html", ""].join("\n");

/** The name a scaffolded file carries until a person or an LLM replaces it. */
export const PLACEHOLDER_NAME = "TODO Organisation name";

/** The file of an example with the Organisation's name replaced by a placeholder; everything else is kept as the model. */
export function scaffoldFile(text: string): string {
  const read = readJsonText(text);
  if (!read.ok) throw new Error(`The example is not readable: ${read.message}`);
  const doc = read.value as { organisation?: { name?: string } };
  const { format, mode, organisation, ...rest } = doc as Record<string, unknown>;
  delete rest.meta;
  const body = { format, ...(mode === undefined ? {} : { mode }), meta: { name: "TODO name of this file", version: "0.1", author: "TODO your name or firm", licence: "Proprietary" }, organisation: { ...(organisation as object), name: PLACEHOLDER_NAME }, ...rest };
  return `${SCAFFOLD_HEADER}${JSON.stringify(body, null, 2)}\n`;
}

/** The comment a scaffolded file starts with: comments are allowed in a Showcase File, and the file is its author's own. */
export const SCAFFOLD_HEADER = [
  "// A Ziffr Showcase File (format ziffr.showcase/1). Comments like this one are allowed; Ziffr ignores them.",
  "// This file is yours: keep it in your own (private) git repository and choose its licence in `meta`. The format and tools are MIT.",
  "// Check it with: pnpm showcase check <folder>. Re-running apply rebuilds only what changed; `verify` names any difference.",
  "",
].join("\n");

/** The brief a scaffolded folder starts with: the order to write a file in, each step still to do. */
export function scaffoldBrief(from: string): string {
  return [
    "# Brief: TODO one line on who this is",
    "",
    `Started from the example “${from}”. Write this brief first, then change showcase.json to match it. Delete what does not fit.`,
    "",
    "Who they are: TODO a made-up company, its size and sector. No real names, people, addresses or figures; every address ends in `.invalid`.",
    "",
    "Workspaces: TODO how many, and what each is for.",
    "",
    "People: TODO who is in each Workspace, their Role and the channel they answer by.",
    "",
    "Numbers that matter: TODO the Metrics, in the units of the sector, and which are Derived or Totals.",
    "",
    "Story: TODO what the numbers say: what is in decline, what is recovering, what is late.",
    "",
    "Arrival: TODO per group of Metrics, how each number arrives (channel) and when (schedule); everything is simulated and every message stays in the Outbox.",
    "",
    "Look: TODO a Theme looked up on the company's site and confirmed: accent colour, font set and a logo (PNG or JPEG, at most 150 KB; replace the copied one). The company's trademark is in it, so keep the Showcase private behind its Access Word.",
    "",
    "Connections: TODO what a person must connect by hand afterwards (the file builds no Connector).",
    "",
    "",
    "## Requirements",
    "",
    "TODO one line each, numbered R1, R2 and so on, with its level (must, should or nice), read back and confirmed. Each needs a result in the file's coverage map, or a named gap.",
    "",
    "- R1 (must): TODO",
    "",
    "## Open questions",
    "",
    "TODO what is not settled, numbered O1, O2 and so on: why (unclear, postponed, waiting on someone, decided later), who owns it, an optional date, and the assumption the file uses meanwhile (a guess).",
    "",
    "- O1: TODO (reason; owner; date) Assumption (a guess): TODO",
    "",
  ].join("\n");
}

/** Makes `folder` from an example: its showcase.json with a placeholder name, a TODO brief and its logo folder. Refuses a folder that
 * exists and holds anything. Returns what to print. */
export function newFolder(folder: string, from: string, examplesDir: string = EXAMPLES_DIR, interview = false): { out: string[]; code: number } {
  if (!(EXAMPLES as readonly string[]).includes(from)) return { out: [`There is no example “${from}”. Use one of: ${EXAMPLES.join(", ")}.`], code: 2 };
  let source = join(examplesDir, from);
  // The published package carries no docs folder: the neutral fund travels with it instead.
  if (!existsSync(join(source, "showcase.json")) && from === "fund") source = PACKAGED_FUND;
  if (!existsSync(join(source, "showcase.json"))) return { out: [`The example “${from}” was not found at ${source}.`], code: 2 };
  const target = resolve(folder);
  if (existsSync(target) && readdirSync(target).length > 0) return { out: [`${folder} exists and is not empty; choose a new folder.`], code: 2 };
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "showcase.json"), scaffoldFile(readFileSync(join(source, "showcase.json"), "utf8")));
  writeFileSync(join(target, "brief.md"), scaffoldBrief(from));
  writeFileSync(join(target, ".gitignore"), SCAFFOLD_GITIGNORE);
  if (existsSync(join(source, "logo"))) cpSync(join(source, "logo"), join(target, "logo"), { recursive: true });
  if (interview) {
    // The questions as a checklist for a person without Claude; the example's suggested answers show what a good answer looks like.
    writeFileSync(join(target, "brief-interview.md"), `${checklistText(from as Sector).join("\n")}\n`);
    return { out: [`Made ${folder} from “${from}”: brief-interview.md, brief.md, showcase.json, .gitignore and logo/.`, `Next: answer the questions in ${folder}/brief-interview.md, write brief.md from them, change showcase.json to match, then run: pnpm showcase check ${folder}`], code: 0 };
  }
  return { out: [`Made ${folder} from “${from}”: brief.md, showcase.json, .gitignore and logo/.`, `Next: write brief.md, change showcase.json to match, then run: pnpm showcase check ${folder}`], code: 0 };
}

/** One made-up person of the file, written out in a Workspace: whom `run` prints a visit link for. */
export type VisitPerson = { workspace: string; person: string; name: string; role: string; email: string };

/** Every written-out person of every Workspace of the checked file, in the file's order. */
export function peopleToVisit(file: Pick<ExpandedShowcase, "workspaces">): VisitPerson[] {
  return file.workspaces.flatMap((w) => (w.people ?? []).map((p) => ({ workspace: w.slug, person: p.id, name: p.name, role: p.role, email: p.email })));
}

/** What the doctor found out: only facts, never a key. `null` means it could not be found out. */
export type DoctorFacts = {
  showcasesOn: boolean | null;
  /** Whether Offers are switched on (ZIFFR_OFFERS); `null` or left out when it could not be found out. */
  offersOn?: boolean | null;
  supabaseUrlSet: boolean;
  serviceKeySet: boolean;
  adminEmail: string | undefined;
  adminIsInstallationAdmin: boolean | null;
  runnerVersion: number;
  /** The built web app against the code it is built from (the gate needs a fresh one). */
  appBuild: BuildState;
  /** Whether Playwright's browsers are installed; `null` when it could not be found out. */
  playwrightReady: boolean | null;
  /** Whether port 3000 is free for the gate's app; `null` when it could not be found out. */
  port3000Free: boolean | null;
};

/** What a person is told when offered widgets cannot be built because Offers are off (instead of a bare "Forbidden"). */
export const OFFERS_OFF_MESSAGE = "this Installation needs Offers switched on (ZIFFR_OFFERS) to build offered widgets.";

/** The doctor's report: one line each, with what to do when something is off. Never prints a key or an address other than the admin's. */
export function doctorLines(f: DoctorFacts): string[] {
  const mark = (ok: boolean | null) => (ok === null ? "unknown" : ok ? "ok" : "NOT OK");
  const lines = [
    `Schema version: ${SHOWCASE_FORMAT}`,
    `Runner version: ${f.runnerVersion}`,
    `Supabase URL (SUPABASE_URL): ${f.supabaseUrlSet ? "set" : "NOT SET"}`,
    `Supabase service key (SUPABASE_SERVICE_ROLE_KEY): ${f.serviceKeySet ? "set" : "NOT SET"}`,
    `Showcases switched on (ZIFFR_SHOWCASES): ${f.showcasesOn === null ? "unknown (the database was not reached)" : f.showcasesOn ? "yes" : "NO"}`,
    `Offers switched on (ZIFFR_OFFERS): ${f.offersOn == null ? "unknown (the database was not reached)" : f.offersOn ? "yes" : `NO: ${OFFERS_OFF_MESSAGE}`}`,
    f.adminEmail === undefined
      ? "Admin: no --as <admin email> given, so it was not checked."
      : `Admin ${f.adminEmail} is an Installation Admin: ${f.adminIsInstallationAdmin === null ? "unknown (the database was not reached)" : f.adminIsInstallationAdmin ? "yes" : "NO"}`,
    `Built app for the gate (apps/web/.next): ${f.appBuild.missing ? "not built; gate builds it" : f.appBuild.stale ? `STALE, ${f.appBuild.reason}; gate rebuilds it` : "fresh"}`,
    `Playwright browsers for the gate: ${f.playwrightReady === null ? "unknown" : f.playwrightReady ? "installed" : "NOT INSTALLED (run: pnpm --filter @ziffr/web exec playwright install chromium)"}`,
    `Port 3000 for the gate's app: ${f.port3000Free === null ? "unknown" : f.port3000Free ? "free" : "in use (the gate uses a running app only if it is current; otherwise stop it)"}`,
  ];
  const bad = [!f.supabaseUrlSet, !f.serviceKeySet, f.showcasesOn === false, f.adminIsInstallationAdmin === false].some(Boolean);
  lines.push(bad ? "Something above is not ready: fix it before showcase run." : `Status: ${mark(f.showcasesOn && f.supabaseUrlSet && f.serviceKeySet)}`);
  return lines;
}
