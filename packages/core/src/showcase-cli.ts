// The Showcase Runner's command (GLOSSARY: Showcase, Showcase File; spec 0098): `pnpm showcase apply|reset|teardown <folder>`
// with `--as <email>` (the Installation Admin who runs it) and `--id <showcase id>` (default: the folder's name). It reads
// the folder (showcase.json and the logo files it names, never anything outside it), checks the file, and calls the core's
// operations as that Installation Admin; the database it reaches is the one SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY name.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { buildState, checkShowcaseText, doctorLines, metaLine, peopleToVisit } from "@ziffr/showcase";
import { db } from "./db";
import { verifyLines } from "./showcase-verify-compare";
import { applyShowcase, resetShowcase, RUNNER_VERSION, teardownShowcase, verifyShowcase, type ApplyReport } from "./showcase-runner";
import { isInstallationAdmin } from "./installation-admins";
import { showcasesAreOn } from "./showcase-switch";
import { offersAreOn } from "./accepts-offers";
import { makeShowcaseLink } from "./showcase-visit";
import { listAccessWords, makeAccessWord, revokeAccessWord } from "./showcase-word";
import { runTrustCommand, TRUST_USAGE } from "./showcase-trusts-cli";

const USAGE = ["Usage:", "  showcase apply <folder> --as <admin email> [--id <id>]      build or update the Showcase", "  showcase reset <folder> --as <admin email> [--id <id>]      delete it, then build it again", "  showcase verify <folder> --as <admin email> [--id <id>] [--json] [--today <YYYY-MM-DD>]   read the live Showcase back and compare it with the file (changes nothing; exit 1 on any difference)", "  showcase run <folder> --as <admin email> [--id <id>] [--today <YYYY-MM-DD>] [--minutes 10]   check, build, verify, then print a visit link for every made-up person; stops at the first failure; no browser", "  showcase gate <folder> --as <admin email> [--id <id>] [--today <YYYY-MM-DD>]   run, then the browser check of the built app (scripts/showcase-conformance.mjs); the last step before a Showcase is shared; exit 1 on any difference", "  showcase doctor [--as <admin email>]   whether Showcases are on, the database is set, the admin is an Installation Admin, the versions", "  showcase teardown <folder> --as <admin email> [--id <id>]   delete its Workspaces and Organisation, nothing else", "  showcase signin <folder> <person> --as <admin email> [--workspace <slug>] [--minutes 10] [--id <id>]   print a one-time link that signs in as that made-up person (set ZIFFR_SITE_URL to the app's address)", "  showcase word <folder> <person> --as <admin email> --label <name> [--days 30] [--workspace <slug>] [--id <id>]   make an Access Word that opens the Showcase as that made-up person; printed once, kept nowhere", "  showcase words <folder> --as <admin email> [--id <id>]   list the Showcase's words (never the words themselves)", "  showcase revoke-word <folder> <word id> --as <admin email>   revoke a word at once; the visits it opened end", ...TRUST_USAGE];

/** The words after a flag, or undefined. */
function flag(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

/** The lines that say what a run did and what the file asks for that is not built. */
export function reportLines(r: ApplyReport): string[] {
  return [
    `Showcase “${r.showcase}”: ${r.workspaces.length} Workspaces, ${r.offers} Offers.`,
    ...r.workspaces.map((w) => `  ${w.slug}: ${w.action}`),
    ...(r.todo.length ? ["Not built (to do by hand or in a later step):", ...r.todo.map((t) => `  ${t}`)] : []),
  ];
}

/** Reads a file of the folder, never one outside it. */
export const folderReader = (root: string) => (p: string): Uint8Array | undefined => {
  const at = resolve(root, p);
  return at.startsWith(root + sep) && existsSync(at) && statSync(at).isFile() ? new Uint8Array(readFileSync(at)) : undefined;
};

/** Whether a program listens on the port; `null` when that cannot be found out. */
function portIsFree(port: number): Promise<boolean | null> {
  return new Promise((done) => {
    const s = createServer();
    s.once("error", (e: NodeJS.ErrnoException) => done(e.code === "EADDRINUSE" ? false : null));
    s.once("listening", () => s.close(() => done(true)));
    s.listen(port, "127.0.0.1");
  });
}

/** Whether Playwright's Chromium is installed where Playwright looks for it; `null` when that cannot be found out. */
function playwrightReady(): boolean | null {
  const where = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (process.platform === "darwin" ? join(homedir(), "Library/Caches/ms-playwright") : join(homedir(), ".cache/ms-playwright"));
  try { return readdirSync(where).some((n) => n.startsWith("chromium")); } catch { return existsSync(where) ? null : false; }
}

/** The doctor: facts about this machine and Installation, never a key. A database that does not answer gives "unknown", not "no". */
async function doctor(email: string | undefined): Promise<{ out: string[]; code: number }> {
  const supabaseUrlSet = Boolean(process.env.SUPABASE_URL);
  const serviceKeySet = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  let showcasesOn: boolean | null = null;
  let offersOn: boolean | null = null;
  let adminIsInstallationAdmin: boolean | null = null;
  if (supabaseUrlSet && serviceKeySet) {
    try { showcasesOn = await showcasesAreOn(); } catch { showcasesOn = null; }
    try { offersOn = await offersAreOn(); } catch { offersOn = null; }
    if (email) {
      try {
        const { data: me } = await db().from("profiles").select("id").eq("email", email.trim().toLowerCase()).limit(1).maybeSingle();
        adminIsInstallationAdmin = me ? await isInstallationAdmin({ personId: me.id as string }) : false;
      } catch { adminIsInstallationAdmin = null; }
    }
  }
  const lines = doctorLines({ showcasesOn, offersOn, supabaseUrlSet, serviceKeySet, adminEmail: email, adminIsInstallationAdmin, runnerVersion: RUNNER_VERSION, appBuild: buildState(process.cwd()), playwrightReady: playwrightReady(), port3000Free: await portIsFree(3000) });
  return { out: lines, code: lines[lines.length - 1].startsWith("Something") ? 1 : 0 };
}

/** Runs the command; returns what to print and the exit code (0 well, 1 a mistake or a refusal, 2 misused). */
export async function runRunner(argv: string[]): Promise<{ out: string[]; code: number }> {
  const [command, folder] = argv;
  const email = flag(argv, "--as");
  if (command === "doctor") return doctor(email);
  if (command === "trust" || command === "unlink") return runTrustCommand(argv);
  if (!["apply", "reset", "teardown", "verify", "signin", "run", "gate", "word", "words", "revoke-word"].includes(command ?? "") || !folder || !email || ((command === "signin" || command === "word") && !argv[2]?.match(/^[a-z][a-z0-9-]{0,39}$/)) || (command === "revoke-word" && !argv[2])) return { out: USAGE, code: 2 };
  const root = resolve(folder);
  const text = existsSync(join(root, "showcase.json")) ? readFileSync(join(root, "showcase.json"), "utf8") : null;
  if (text === null) return { out: [`${folder} has no showcase.json.`], code: 2 };
  const readFile = folderReader(root);
  const showcase = flag(argv, "--id") ?? basename(root).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 40);
  const { data: me } = await db().from("profiles").select("id").eq("email", email.trim().toLowerCase()).limit(1).maybeSingle();
  if (!me) return { out: [`No person has the address ${email}.`], code: 1 };
  const actor = { personId: me.id as string };
  try {
    if (command === "words") {
      const words = await listAccessWords(actor, showcase);
      return { out: words.length ? words.map((w) => `${w.id}  ${w.revoked ? "revoked" : `until ${w.expiresAt}`}  ${w.label} (as ${w.person}, used ${w.uses} times${w.lastUsedAt ? `, last ${w.lastUsedAt}` : ""})`) : [`Showcase “${showcase}” has no Access Words.`], code: 0 };
    }
    if (command === "revoke-word") {
      await revokeAccessWord(actor, String(argv[2]));
      return { out: ["Revoked. The visits that word opened are over."], code: 0 };
    }
    if (command === "signin" || command === "word") {
      // The person is named as the file does (their id); the file says which address they were made with. Where two Workspaces of the
      // file have a person of that id, --workspace says which.
      const checked = checkShowcaseText(text, { readFile });
      if (!checked.ok || !checked.expanded) return { out: [`${folder}/showcase.json has mistakes: run showcase check ${folder}.`], code: 1 };
      const wanted = flag(argv, "--workspace");
      const found = checked.expanded.workspaces.flatMap((w) => (wanted === undefined || w.slug === wanted ? (w.people ?? []).filter((p) => p.id === argv[2]).map((p) => ({ slug: w.slug, email: p.email })) : []));
      if (found.length === 0) return { out: [`${argv[2]} is not a written-out person of ${wanted ? `Workspace ${wanted}` : "any Workspace"} in the file.`], code: 1 };
      if (found.length > 1) return { out: [`More than one Workspace has a person ${argv[2]}: add --workspace <${found.map((f) => f.slug).join("|")}>.`], code: 1 };
      if (command === "word") {
        const daysText = flag(argv, "--days");
        const made = await makeAccessWord(actor, { showcase, workspaceSlug: found[0].slug, email: found[0].email.replace(/\.invalid$/i, `.${showcase}.invalid`), label: flag(argv, "--label") ?? "", ...(daysText === undefined ? {} : { days: Number(daysText) }) });
        return { out: [made.word, `Opens “${showcase}” as ${made.person} in ${made.workspace} until ${made.expiresAt}. Shown once and kept nowhere: write it down now. Id for revoking: ${made.id}.`], code: 0 };
      }
      const minutesText = flag(argv, "--minutes");
      const link = await makeShowcaseLink(actor, { showcase, workspaceSlug: found[0].slug, email: found[0].email.replace(/\.invalid$/i, `.${showcase}.invalid`), ...(minutesText === undefined ? {} : { minutes: Number(minutesText) }) });
      const site = (process.env.ZIFFR_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
      return { out: [`${site}/showcase/enter?t=${link.token}`, `Opens “${link.showcase}” as ${link.person} in ${link.workspace}, once, until ${link.expiresAt}. Do not share it.`], code: 0 };
    }
    if (command === "teardown") {
      const gone = await teardownShowcase(actor, showcase);
      return { out: [`Showcase “${showcase}”: ${gone.workspaces} Workspaces deleted${gone.organisation ? ", and its Organisation" : ""}.`], code: 0 };
    }
    const checked = checkShowcaseText(text, { readFile });
    if (!checked.ok || !checked.expanded) return { out: [`${folder}/showcase.json has mistakes: run showcase check ${folder}.`], code: 1 };
    // `verify --today` is the day the Showcase was built, when that was not today (a Metric's newest period is the build day's).
    const today = flag(argv, "--today");
    if (today !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(today)) return { out: ["--today is a day written 2026-12-09."], code: 2 };
    const ctx = { now: today ? new Date(`${today}T12:00:00Z`) : new Date(), readFile };
    if (command === "verify") {
      const report = await verifyShowcase(actor, showcase, checked.expanded, ctx);
      return { out: argv.includes("--json") ? [JSON.stringify(report, null, 2)] : verifyLines(report), code: report.ok ? 0 : 1 };
    }
    if (command === "run" || command === "gate") {
      // check (done above), then apply (which reads the live Showcase back), then verify, then a link for each made-up person: the first
      // failure ends it with its own plain message. The link is the one `signin` makes, for each person of each Workspace.
      const built = await applyShowcase(actor, showcase, checked.expanded, ctx);
      const verified = built.verified ?? (await verifyShowcase(actor, showcase, checked.expanded, ctx));
      const out = [...(metaLine(checked.expanded) ? [metaLine(checked.expanded) as string] : []), ...reportLines(built), ...verifyLines(verified)];
      if (!verified.ok) return { out: [...out, "The built Showcase differs from the file, so no visit links are printed."], code: 1 };
      const minutesText = flag(argv, "--minutes");
      const site = (process.env.ZIFFR_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
      out.push("Visit links (each opens once; do not share them):");
      for (const p of peopleToVisit(checked.expanded)) {
        const link = await makeShowcaseLink(actor, { showcase, workspaceSlug: p.workspace, email: p.email.replace(/\.invalid$/i, `.${showcase}.invalid`), ...(minutesText === undefined ? {} : { minutes: Number(minutesText) }) });
        out.push(`  ${p.workspace} / ${p.name} (${p.role}): ${site}/showcase/enter?t=${link.token}`);
      }
      return { out, code: 0 };
    }
    const report = command === "apply" ? await applyShowcase(actor, showcase, checked.expanded, ctx) : await resetShowcase(actor, showcase, checked.expanded, ctx);
    return { out: [...reportLines(report), ...(report.verified ? verifyLines(report.verified) : [])], code: 0 };
  } catch (e) {
    return { out: [(e as Error).message], code: 1 };
  }
}
