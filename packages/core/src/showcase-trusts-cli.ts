// `pnpm showcase trust add|list|remove <showcase>` and `pnpm showcase unlink <showcase>` (GLOSSARY: Showcase Trust, Linked Showcase,
// Showcase Admin; spec 0102 decision 27): the Showcase Admin's commands, run as a person (`--as <email>`), never with a Showcase Key,
// since a key makes no Trust. On an Installation that hosts Partners `--partner <slug>` names the Partner; an Installation Admin may
// administer any Partner. Every rule is the core's (showcase-trusts.ts); this only reads the flags.
import { db } from "./db";
import { addShowcaseTrust, listShowcaseTrusts, removeShowcaseTrust, unlinkShowcase, type ShowcaseTrust } from "./showcase-trusts";

/** The usage lines of the Trust commands, appended to the runner's usage. */
export const TRUST_USAGE = [
  "  showcase trust add <showcase> --as <admin email> [--partner <slug>] --repo owner/name --repo-id <number> --owner-id <number> --ref refs/heads/main [--ref ...] --workflow .github/workflows/showcase.yml@refs/heads/main [--environment <name>] [--preview] [--max-previews 3]   say which repository may update the Showcase",
  "  showcase trust list <showcase> --as <email> [--partner <slug>]   the Showcase's Trust",
  "  showcase trust remove <showcase> --as <admin email> [--partner <slug>]   end the Trust; the Showcase stays as it is",
  "  showcase unlink <showcase> --as <admin email> [--partner <slug>]   as remove, recorded as an unlink: the Showcase takes a push from a person again",
];

const all = (args: string[], name: string) => args.flatMap((a, i) => (a === name && args[i + 1] !== undefined ? [args[i + 1]] : []));
const one = (args: string[], name: string) => all(args, name)[0];
const number = (v: string | undefined) => (v !== undefined && /^[0-9]{1,16}$/.test(v) ? Number(v) : undefined);

/** One Trust in plain words. */
function trustLines(t: ShowcaseTrust): string[] {
  return [
    `${t.showcase} is linked to ${t.repository} (repository ${t.repositoryId}, owner ${t.ownerId}).`,
    `  Branches: ${t.refs.join(", ")}. Workflow: ${t.workflow}.${t.environment ? ` Environment: ${t.environment}.` : ""}`,
    `  Previews: ${t.preview ? `on, ${t.maxPreviews} open at most` : "off"}.`,
  ];
}

/** Runs a Trust command (`argv[0]` is `trust` or `unlink`); returns what to print and the exit code. */
export async function runTrustCommand(argv: string[]): Promise<{ out: string[]; code: number }> {
  const unlink = argv[0] === "unlink";
  const sub = unlink ? "unlink" : argv[1];
  const showcase = unlink ? argv[1] : argv[2];
  const email = one(argv, "--as");
  if (!["add", "list", "remove", "unlink"].includes(sub ?? "") || !showcase || !email) return { out: ["Usage:", ...TRUST_USAGE], code: 2 };
  const { data: me } = await db().from("profiles").select("id").eq("email", email.trim().toLowerCase()).limit(1).maybeSingle();
  if (!me) return { out: [`No person has the address ${email}.`], code: 1 };
  try {
    let partnerId: string | null = null;
    const slug = one(argv, "--partner");
    if (slug !== undefined) {
      const { data: p } = await db().from("showcase_partners").select("id").eq("slug", slug).maybeSingle();
      if (!p) return { out: [`No Partner ${slug}.`], code: 1 };
      partnerId = p.id as string;
    }
    const actor = { personId: me.id as string, partnerId };
    if (sub === "list") {
      const trusts = await listShowcaseTrusts(actor, showcase);
      return { out: trusts.length ? trusts.flatMap(trustLines) : [`Showcase “${showcase}” has no Trust: it takes a push from a person.`], code: 0 };
    }
    if (sub === "remove" || sub === "unlink") {
      await (unlink ? unlinkShowcase : removeShowcaseTrust)(actor, showcase);
      return { out: [`Showcase “${showcase}” has no Trust now and takes a push from a person again.`], code: 0 };
    }
    const made = await addShowcaseTrust(actor, showcase, {
      repository: one(argv, "--repo"), repositoryId: number(one(argv, "--repo-id")), ownerId: number(one(argv, "--owner-id")), refs: all(argv, "--ref"),
      workflow: one(argv, "--workflow"), environment: one(argv, "--environment"), preview: argv.includes("--preview"),
      ...(one(argv, "--max-previews") === undefined ? {} : { maxPreviews: number(one(argv, "--max-previews")) ?? Number.NaN }),
    });
    return { out: trustLines(made), code: 0 };
  } catch (e) {
    return { out: [(e as Error).message], code: 1 };
  }
}
