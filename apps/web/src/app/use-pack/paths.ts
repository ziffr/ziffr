// The guided Pack set-up's addresses (spec 0068; GLOSSARY: Pack). Pure, so the pages, the actions and client components
// read the same.

/** The Packs page, where a person goes who leaves the flow. */
export const PACKS_PAGE = "/settings/starter-kits";
/** Where a person on New metric ticks single Metrics of the installed Packs. */
export const PICK_FROM_PACK_PAGE = "/metrics/new/from-starter-kit";

/** The ways after a set-up, each a screen of its own. */
export const AFTER_TASKS = ["providers", "targets", "approver", "invite"] as const;
/** One of those ways. */
export type AfterTask = (typeof AFTER_TASKS)[number];
/** The address of one of those screens, for an install. */
export const afterHref = (installId: number, task: AfterTask) => `/use-pack/${installId}/${task}`;

/** Whether a Pack with parts of these kinds has anything to set up: a Dashboard, Deck or Workflow Template. Any other
 * is only added to the Workspace. */
export const setsUp = (kinds: readonly string[]) => kinds.some((k) => k === "dashboard" || k === "deck" || k === "workflow");

/** Where someone comes from who has seen the Pack's preview already, so the flow opens at its first question. */
export type FlowFrom = "preview" | "first-steps";
/** The flow's address, at its first question, for whoever saw the preview on the way there. */
export const fromPath = (path: string, from: FlowFrom) => `${path}?from=${from}`;
/** First Steps' screens a set-up that began there goes back to, and on to. */
export const FIRST_STEPS_SETS = "/first-steps?step=sets";
/** The screen that follows a set-up that began in First Steps, once the first number is in: the closing screen. The
 * number is asked on the set-up's own last screen, not a second time. */
export const FIRST_STEPS_DONE = "/first-steps?step=done";
/** The last screen of First Steps, for who leaves the number for later. */
export const FIRST_STEPS_FINISH = "/first-steps?step=finish&to=home";

const SLUG = /^([a-z0-9]+(?:-[a-z0-9]+)*)--([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** The Starter Kit that has a connect page of its own instead of a set-up (the core's GITHUB_KIT, which a client
 * component cannot import). */
export const GITHUB_KIT_ID = "ziffr/github-repository";
/** That page. */
export const CONNECT_GITHUB = "/connect-github";

/** The flow's address for one of Ziffr's own Packs, by its id: the other way round from `packRefOf`. */
export function packSetUpPath(packId: string): string {
  return `/use-pack/${packId.replace("/", "--")}`;
}

// A Marketplace Pack's address divides its parts with a character no id has: an id may hold two hyphens in a row. The
// parts are those of the Pack format (@ziffr/pack): a handle, a name and a version of three numbers.
const NUMBER = "(?:0|[1-9][0-9]{0,5})";
const MARKETPLACE = new RegExp(`^([a-z0-9][a-z0-9-]{0,38})~([a-z0-9][a-z0-9-]{0,59})~(${NUMBER}\\.${NUMBER}\\.${NUMBER})$`);

/** The flow's address for a Marketplace Pack, by its id and version: the other way round from `packRefOf`. */
export function marketplaceSetUpPath(packId: string, version: string): string {
  return `/use-pack/${packId.replace("/", "~")}~${version}`;
}

/** Which Pack an address of the flow names: an install's number, one of Ziffr's own Packs by its id written with two
 * hyphens for the slash (`ziffr--sales-forecast`), or a Marketplace Pack as `handle~name~1.2.0`. Null for anything
 * else; the core checks that the Pack exists. */
export function packRefOf(segment: string): { install: number } | { included: string } | { marketplace: string; version: string } | null {
  if (typeof segment !== "string" || segment.length > 130) return null;
  if (/^[1-9]\d{0,14}$/.test(segment)) return { install: Number(segment) };
  const listed = MARKETPLACE.exec(segment);
  if (listed) return { marketplace: `${listed[1]}/${listed[2]}`, version: listed[3] };
  const m = SLUG.exec(segment);
  return m ? { included: `${m[1]}/${m[2]}` } : null;
}
