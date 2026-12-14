// Showcase Trusts (GLOSSARY: Showcase Trust, Linked Showcase, Showcase Admin; spec 0102 decisions 26 to 28, ticket 8a): the Partner's
// statement that one repository, from named branches and one named workflow, may update one Showcase. A Showcase with a Trust is
// linked. This file only stores, lists and ends Trusts; the token exchange that uses them is ticket 8b and makes no call from here.
// SECURITY: a Trust widens who may change a live Showcase, so it is set, changed and ended by a Showcase Admin who comes in as a
// person, never by a Showcase Key (a key manages no person and no Trust, `showcaseGate` "admin"), and never by the Builder who writes
// the workflow. Every value is outside input: the repository, the numeric ids, the refs (exact, no wildcards), the workflow and the
// environment are checked by shape here and again by the database. Another Partner's Showcase and a missing one give the same answer
// (ShowcaseNotFound). A change is audited with the Showcase's name and never a value. Nothing here makes a network call.
import { Refused } from "./actor";
import { db } from "./db";
import { auditWords, recordInstallationEvent } from "./installation-admins";
import { ShowcaseNotFound, showcaseGate, type ShowcaseServiceActor } from "./showcase-service";
import { ShowcaseRefused } from "./showcase-switch";

/** Previews a Trust allows at once when none is asked for, and the most (decision 14). */
export const SHOWCASE_TRUST_DEFAULT_PREVIEWS = 3;
/** The most open Preview Showcases one Trust may allow. */
export const SHOWCASE_TRUST_MAX_PREVIEWS = 10;
/** The most branches one Trust names. */
export const SHOWCASE_TRUST_MAX_REFS = 5;

/** A Trust as the Partner's people see it: nothing secret is in it, only what to match a token against. */
export type ShowcaseTrust = {
  showcase: string; /** Whose tokens count: GitHub's only, today (the table's `issuer` field makes a second one an addition). */ issuer: string; repository: string; repositoryId: number; ownerId: number; refs: string[]; workflow: string;
  environment: string | null; preview: boolean; maxPreviews: number; createdBy: string | null; createdAt: string;
};
/** What a Showcase Admin says when making a Trust. */
export type ShowcaseTrustInput = {
  repository: unknown; repositoryId: unknown; ownerId: unknown; refs: unknown; workflow: unknown; environment?: unknown; preview?: unknown; maxPreviews?: unknown;
};

const NAME = /^[a-z][a-z0-9-]{0,38}$/;
const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const REF = /^refs\/heads\/[A-Za-z0-9._/-]{1,200}$/;
const WORKFLOW = /^(\.github\/workflows\/[A-Za-z0-9._-]{1,100}\.ya?ml)@(refs\/heads\/[A-Za-z0-9._/-]{1,200})$/;
const ENVIRONMENT = /^[A-Za-z0-9._-]{1,60}$/;
const TRUST_COLUMNS = "repository, repository_id, github_account_id, refs, workflow, environment, preview, max_previews, issuer, created_by, created_at, showcases(name)";

/** A branch name git accepts as written: no "..", no empty part, no trailing slash or ".lock". */
const goodRef = (r: string) => REF.test(r) && !r.includes("..") && !r.includes("//") && !r.endsWith("/") && !r.endsWith(".lock");
const numericId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** Checks what the Admin typed and gives the row to store, or says in plain words what is wrong. Pure. The ids are GitHub's numeric
 * ones (the Action's `claims` mode prints them); a repository name alone is never enough, so a renamed or recreated repository does
 * not inherit the Trust. Refs are exact branch names: a star or a tag is refused. */
export function checkShowcaseTrust(input: ShowcaseTrustInput): Omit<ShowcaseTrust, "showcase" | "issuer" | "createdBy" | "createdAt"> {
  const i = (input ?? {}) as ShowcaseTrustInput;
  if (typeof i.repository !== "string" || !REPOSITORY.test(i.repository)) throw new Refused("The repository is written owner/name, for example orion-studio/showcases.");
  if (!numericId(i.repositoryId) || !numericId(i.ownerId)) throw new Refused("A Trust needs the repository's numeric id and its owner's numeric id (the Showcase Action's `claims` step prints them).");
  if (!Array.isArray(i.refs) || i.refs.length < 1 || i.refs.length > SHOWCASE_TRUST_MAX_REFS || !i.refs.every((r) => typeof r === "string" && goodRef(r))) {
    throw new Refused(`Name 1 to ${SHOWCASE_TRUST_MAX_REFS} branches exactly, each written refs/heads/main. No stars, no tags.`);
  }
  const refs = [...new Set(i.refs as string[])];
  if (typeof i.workflow !== "string" || !WORKFLOW.exec(i.workflow) || !goodRef(WORKFLOW.exec(i.workflow)![2])) throw new Refused("Name the one workflow file with its branch, for example .github/workflows/showcase.yml@refs/heads/main.");
  if (i.environment !== undefined && i.environment !== null && (typeof i.environment !== "string" || !ENVIRONMENT.test(i.environment))) throw new Refused("The environment's name is 1 to 60 letters, digits, dots, hyphens and underscores.");
  if (i.preview !== undefined && typeof i.preview !== "boolean") throw new Refused("Previews are on or off.");
  const maxPreviews = i.maxPreviews ?? SHOWCASE_TRUST_DEFAULT_PREVIEWS;
  if (typeof maxPreviews !== "number" || !Number.isInteger(maxPreviews) || maxPreviews < 1 || maxPreviews > SHOWCASE_TRUST_MAX_PREVIEWS) throw new Refused(`A Trust allows 1 to ${SHOWCASE_TRUST_MAX_PREVIEWS} open previews.`);
  return { repository: i.repository, repositoryId: i.repositoryId, ownerId: i.ownerId, refs, workflow: i.workflow, environment: (i.environment as string | null | undefined) ?? null, preview: i.preview === true, maxPreviews };
}

const asTrust = (r: Record<string, unknown>): ShowcaseTrust => ({
  showcase: ((r.showcases as { name?: string } | null)?.name) as string, issuer: r.issuer as string, repository: r.repository as string,
  repositoryId: Number(r.repository_id), ownerId: Number(r.github_account_id), refs: r.refs as string[], workflow: r.workflow as string,
  environment: (r.environment as string | null) ?? null, preview: Boolean(r.preview), maxPreviews: r.max_previews as number,
  createdBy: (r.created_by as string | null) ?? null, createdAt: r.created_at as string,
});

/** The Showcase of the Partner by name; another Partner's and none are the same ShowcaseNotFound. */
async function showcaseOf(partnerId: string, name: unknown): Promise<string> {
  if (typeof name !== "string" || !NAME.test(name)) throw new ShowcaseNotFound();
  const { data } = await db().from("showcases").select("id").eq("partner_id", partnerId).eq("name", name).maybeSingle();
  if (!data) throw new ShowcaseNotFound();
  return data.id as string;
}

/** Makes the Trust of a Showcase, which links it (a Showcase Admin who comes in as a person; never a key). One Showcase has one Trust:
 * a second is refused until the first is removed. The Partner must be active and the Showcase there. Audited. */
export async function addShowcaseTrust(actor: ShowcaseServiceActor, showcase: string, input: ShowcaseTrustInput): Promise<ShowcaseTrust> {
  if (actor?.viaKey) throw new ShowcaseRefused("A key makes no Trust.");
  const { partner } = await showcaseGate(actor, "admin");
  const row = checkShowcaseTrust(input);
  const showcaseId = await showcaseOf(partner.id, showcase);
  const { data, error } = await db().from("showcase_trusts").insert({
    partner_id: partner.id, showcase_id: showcaseId, repository: row.repository, repository_id: row.repositoryId, github_account_id: row.ownerId, refs: row.refs,
    workflow: row.workflow, environment: row.environment, preview: row.preview, max_previews: row.maxPreviews, created_by: actor.personId,
  }).select(TRUST_COLUMNS).single();
  if (error?.code === "23505") throw new Refused("This Showcase already has a Trust. Remove it first.");
  if (error || !data) throw new Error("The Trust could not be made.");
  await recordInstallationEvent(actor.personId, "showcase.trust_added", auditWords(`${partner.slug}/${showcase}`));
  return asTrust(data as Record<string, unknown>);
}

/** The Trusts of the Partner's Showcases (one Showcase's when named), for its Builders and Admins; a key limited to one Showcase sees
 * that Showcase's only. Nothing secret is in a Trust. */
export async function listShowcaseTrusts(actor: ShowcaseServiceActor, showcase?: string): Promise<ShowcaseTrust[]> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:read");
  const only = actor.viaKey?.onlyShowcase ?? null;
  let q = db().from("showcase_trusts").select(TRUST_COLUMNS).eq("partner_id", partner.id);
  if (showcase !== undefined) {
    if (only && only !== showcase) throw new ShowcaseNotFound();
    q = q.eq("showcase_id", await showcaseOf(partner.id, showcase));
  }
  const { data } = await q.order("created_at", { ascending: false }).limit(500);
  return (data ?? []).map((r) => asTrust(r as Record<string, unknown>)).filter((t) => !only || t.showcase === only);
}

/** Ends a Showcase's Trust and leaves the Showcase as it is, unlinked (a Showcase Admin who comes in as a person). `unlinked` says it
 * was the escape of decision 23 ("unlink") rather than the plain removal; the audit tells the two apart. No Trust is a refusal. */
export async function removeShowcaseTrust(actor: ShowcaseServiceActor, showcase: string, how: "removed" | "unlinked" = "removed"): Promise<void> {
  if (actor?.viaKey) throw new ShowcaseRefused("A key ends no Trust.");
  const { partner } = await showcaseGate(actor, "admin");
  const showcaseId = await showcaseOf(partner.id, showcase);
  const { data, error } = await db().from("showcase_trusts").delete().eq("partner_id", partner.id).eq("showcase_id", showcaseId).select("id");
  if (error) throw new Error("The Trust could not be ended.");
  if (!data?.length) throw new Refused("This Showcase has no Trust.");
  await recordInstallationEvent(actor.personId, how === "unlinked" ? "showcase.unlinked" : "showcase.trust_removed", auditWords(`${partner.slug}/${showcase}`));
}

/** The Showcase Admin's escape: ends the Trust, so the Showcase takes a push from a person again. Same as removing it, audited as an unlink. */
export const unlinkShowcase = (actor: ShowcaseServiceActor, showcase: string) => removeShowcaseTrust(actor, showcase, "unlinked");

