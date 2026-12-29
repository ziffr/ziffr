// "Connect your GitHub repository" (spec 0144; GLOSSARY: Starter Kit, Workspace, Feed, Feed Key, Metric, Workspace
// Limit): the GitHub repository Starter Kit set up on one page. A repository gets a Workspace of its own, the Metrics
// ticked are made with a Feed, and the dashboards and the deck carry only those. Everything is made by the operations a
// person uses by hand, so their checks and the Workspace Limit hold here too.
// Security: Owners and Admins of the Workspace, never through a key, never in the demo. The repository name is
// untrusted: it goes into links and a file only in the shape GitHub allows. Only Metric keys of the kit are taken from
// the browser. The Feed Key is returned once by createGithubKey and never logged or kept in clear text.
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { makeDeckFromTemplate } from "./deck-write";
import { createDashboardFromBody } from "./dashboard-templates";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey } from "./feeds";
import { bundledPacks, installIncludedPack } from "./included-packs";
import { assertNotMadeUp } from "./made-up-person";
import { canEditMetric } from "./metrics";
import { setUpFromPack } from "./pack-setup";
import { installedForSetup, roomNow, type PackSetupRoom } from "./pack-setup-install";
import { createWorkspace } from "./page-data";
import { settingsInEffect } from "./settings-in-effect";
import type { DashboardTemplateBody, Slot } from "./types";

/** The kit this page sets up. */
export const GITHUB_KIT = "ziffr/github-repository";

/** The sender the workflow file runs: a published version that sends every number the page offers. */
export const GITHUB_FEED_VERSION = "0.58.0";

/** Where the workflow file goes in the repository. */
export const GITHUB_WORKFLOW_PATH = ".github/workflows/ziffr-github-feed.yml";

/** The numbers ticked before a person picks. */
export const GITHUB_PRESELECTED = ["stars", "forks", "downloads", "commits", "active-contributors", "issues-open", "issues-closed", "prs-merged", "prs-merge-hours", "failed-run-share"];

/** The numbers GitHub shows only to a token of its own, by catalog key. */
export const GITHUB_VISITOR_KEYS = ["views", "unique-visitors", "clones", "unique-cloners", "top-referrers", "top-pages"];

/** The groups of the tick-list, in order, by catalog key. */
export const GITHUB_GROUPS: { title: string; keys: string[] }[] = [
  { title: "Interest", keys: ["stars", "forks", "downloads", "watchers", "releases-published"] },
  { title: "Code", keys: ["commits", "active-contributors", "lines-added", "lines-removed", "code-languages", "community-health"] },
  { title: "Issues", keys: ["issues-open", "issues-closed", "issues-opened", "issues-first-answer-hours", "issues-close-hours"] },
  { title: "Pull requests", keys: ["prs-merged", "prs-merge-hours", "prs-opened", "prs-open", "prs-first-review-hours"] },
  { title: "Builds", keys: ["failed-run-share", "workflow-runs", "workflow-median-minutes", "deployments"] },
  { title: "Visitors", keys: GITHUB_VISITOR_KEYS },
];

/** What the tick-list calls each number: shorter than the Metric's name, which says GitHub everywhere else. */
const LABELS: Record<string, string> = {
  stars: "Stars", forks: "Forks", downloads: "Downloads", watchers: "Watchers", "releases-published": "Releases published",
  commits: "Commits", "active-contributors": "Active contributors", "lines-added": "Lines added", "lines-removed": "Lines removed", "code-languages": "Code by language", "community-health": "Community health",
  "issues-open": "Issues open", "issues-closed": "Issues closed", "issues-opened": "Issues opened", "issues-first-answer-hours": "Hours to first answer", "issues-close-hours": "Hours to close",
  "prs-merged": "Pull requests merged", "prs-merge-hours": "Hours to merge", "prs-opened": "Pull requests opened", "prs-open": "Pull requests open", "prs-first-review-hours": "Hours to first review",
  "failed-run-share": "Failed builds (share)", "workflow-runs": "Build runs", "workflow-median-minutes": "Typical build minutes", deployments: "Deployments",
  views: "Views", "unique-visitors": "Unique visitors", clones: "Clones", "unique-cloners": "Unique cloners", "top-referrers": "Top referring sites", "top-pages": "Top pages",
};

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const NAME = /^[A-Za-z0-9_.-]{1,100}$/;

/** A repository as `owner/name`, from what a person typed (an address of github.com is taken too), or null when it is
 * not the shape GitHub allows. */
export function parseRepository(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 300) return null;
  const bare = input.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/i, "");
  const [owner, name, ...rest] = bare.split("/");
  if (rest.length || !owner || !name || !OWNER.test(owner) || !NAME.test(name) || name === "." || name === "..") return null;
  return `${owner}/${name}`;
}

/** This Ziffr's address, when it is one a workflow file can carry: https only, as the file sends the Feed Key there. */
export async function httpsAddress(): Promise<string | null> {
  const set = (await settingsInEffect()).ZIFFR_SITE_URL;
  try {
    const url = new URL(String(set ?? ""));
    const at = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    return url.protocol === "https:" && /^[A-Za-z0-9:/._~-]+$/.test(at) ? at : null;
  } catch {
    return null;
  }
}

/** The kit's workflow file with this Ziffr's address in it, so no variable has to be set in GitHub. */
export function githubWorkflowFile(template: string, url: string): string {
  return template
    .replace("${{ vars.ZIFFR_URL }}", `\${{ vars.ZIFFR_URL || '${url}' }}`);
}

/** The links into GitHub for one repository. `repository` has passed parseRepository. */
export function githubLinks(repository: string, file: string | null) {
  const [owner, name] = repository.split("/");
  const token = new URLSearchParams({ name: `Ziffr traffic ${name}`.slice(0, 40), description: `Lets the Ziffr workflow of ${repository} read views and clones`, target_name: owner, expires_in: "365", administration: "read" });
  return {
    secret: `https://github.com/${repository}/settings/secrets/actions/new`,
    token: `https://github.com/settings/personal-access-tokens/new?${token}`,
    file: file === null ? null : `https://github.com/${repository}/new/HEAD?${new URLSearchParams({ filename: GITHUB_WORKFLOW_PATH, value: file })}`,
  };
}

/** Those of these Metrics the actor may change. */
export async function changeable<T extends { id: number }>(actor: Actor, metrics: T[]): Promise<T[]> {
  const may = await Promise.all(metrics.map((m) => canEditMetric(actor, Number(m.id))));
  return metrics.filter((_, i) => may[i]);
}

/** Whether the actor may change every Metric a Feed takes values for, those added by hand and archived ones included.
 * A Feed Key writes all of them (an archived one again once it is back), so these pages hand none to anyone else. */
export async function mayChangeAllFed(actor: Actor, feedId: string): Promise<boolean> {
  const { data: asked, error } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", feedId).is("stands_in_for", null);
  if (error) throw new Error("The Feed's Metrics could not be read.");
  if (!asked?.length) return true;
  const { data, error: unread } = await db().from("metrics").select("id").eq("workspace_id", actor.workspaceId).in("id", asked.map((t) => t.metric_id));
  if (unread) throw new Error("The Feed's Metrics could not be read.");
  return (await changeable(actor, data as { id: number }[])).length === data!.length;
}

function assertMayConnect(actor: Actor) {
  assertManagesFeeds(actor);
}

type Row = { workspace_id: string; repository: string; feed_id: string | null };

async function connectionOf(workspaceId: string): Promise<Row | null> {
  const { data, error } = await db().from("github_connections").select("workspace_id, repository, feed_id").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new Error("The repository could not be read.");
  return data as Row | null;
}

/** The Workspace of the person's that already follows this repository, if any: only among Workspaces they belong to. */
async function ownWorkspaceFor(personId: string, repository: string): Promise<string | null> {
  const { data: mine } = await db().from("memberships").select("workspace_id").eq("user_id", personId);
  const ids = (mine ?? []).map((m) => m.workspace_id as string);
  if (!ids.length) return null;
  const { data } = await db().from("github_connections").select("workspace_id, repository").in("workspace_id", ids);
  return (data ?? []).find((c) => (c.repository as string).toLowerCase() === repository.toLowerCase())?.workspace_id ?? null;
}

/** Step 1: gives the repository its Workspace and answers its id. A new one named after it, unless the person already
 * has one that follows it, or says to use the one they are in (`useCurrent`, Owners and Admins). Refusals to make a
 * Workspace (a limit of one, a plan) pass through as createWorkspace words them. */
export async function connectRepository(actor: Actor, input: unknown, useCurrent = false): Promise<string> {
  await assertNotMadeUp(actor, "connect a repository");
  refuseInDemo(actor);
  if (actor.key) throw new Forbidden("A key cannot set this up.");
  const repository = parseRepository(input);
  if (!repository) throw new Refused("Write the repository as owner/name, for example acme/webshop.");
  const had = await ownWorkspaceFor(actor.personId, repository);
  if (had) return had;
  let workspaceId = actor.workspaceId;
  if (useCurrent) {
    assertMayConnect(actor);
    if (await connectionOf(workspaceId)) throw new Refused("This Workspace already follows another repository. One Workspace follows one repository.");
  } else {
    workspaceId = await createWorkspace(actor.personId, repository);
  }
  const { error } = await db().from("github_connections").insert({ workspace_id: workspaceId, repository });
  if (error) throw new Error("The repository could not be saved.");
  return workspaceId;
}

/** One number of the tick-list. */
export type GithubNumber = { key: string; name: string; made: boolean };
/** Whether the visitor numbers ticked arrive: nothing to say, never arrived, or stopped. */
export type VisitorNotice = "add" | "renew" | null;
/** What the page shows. `repository` is null before step 1. */
export type GithubConnectState = {
  repository: string | null;
  groups: { title: string; numbers: GithubNumber[] }[];
  /** The Workspace's room for more Metrics, or null when nothing limits. */
  room: PackSetupRoom | null;
  /** Set once the numbers are made. */
  connected: { visitors: boolean; arrived: boolean; notice: VisitorNotice; links: ReturnType<typeof githubLinks> } | null;
};

const DAY = 86_400_000;
/** How long GitHub may stay silent before the token is named as the likely reason: the run is daily. */
const SILENT_DAYS = 3;

/** The kit's keys by the id of the Workspace's catalog entry, over every install of the kit here. */
async function kitKeys(actor: Actor): Promise<Map<number, string>> {
  const { data } = await db().from("pack_installs").select("id").eq("workspace_id", actor.workspaceId).eq("pack_id", GITHUB_KIT);
  const installs = await Promise.all((data ?? []).map((r) => installedForSetup(actor, Number(r.id))));
  return new Map(installs.flatMap((p) => [...p.entries.values()].map((e) => [Number(e.id), e.pack_key] as const)));
}

/** The Metrics of this Feed, by catalog key, with the first day of each one's latest value. Which periods have a value
 * only: no number is read. */
async function fed(actor: Actor, feedId: string) {
  const keys = await kitKeys(actor);
  const { data: asked, error } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", feedId).is("stands_in_for", null);
  if (error) throw new Error("The Feed's Metrics could not be read.");
  if (!asked?.length) return [];
  const { data, error: unread } = await db().from("metrics").select("id, from_catalog_id, created_at, archived_at").eq("workspace_id", actor.workspaceId).in("id", asked.map((t) => t.metric_id));
  if (unread) throw new Error("The Feed's Metrics could not be read.");
  const metrics = (data as { id: number; from_catalog_id: number | null; created_at: string; archived_at: string | null }[]).filter((m) => !m.archived_at && keys.has(Number(m.from_catalog_id)));
  return Promise.all(metrics.map(async (m) => {
    const { data: last } = await db().from("observations").select("period_start").eq("workspace_id", actor.workspaceId).eq("metric_id", m.id).order("period_start", { ascending: false }).limit(1);
    return { id: m.id, key: keys.get(Number(m.from_catalog_id))!, created: Date.parse(m.created_at), latest: last?.[0] ? Date.parse(last[0].period_start as string) : null };
  }));
}

/** What to say about the visitor numbers: "add" when none ever arrived though others did (or for days), "renew" when
 * they stopped. */
export function visitorNotice(metrics: { key: string; created: number; latest: number | null }[], now: number): VisitorNotice {
  const visitors = metrics.filter((m) => GITHUB_VISITOR_KEYS.includes(m.key));
  if (!visitors.length) return null;
  const latest = Math.max(...visitors.map((m) => m.latest ?? -Infinity));
  if (latest === -Infinity) {
    const others = metrics.some((m) => !GITHUB_VISITOR_KEYS.includes(m.key) && m.latest !== null);
    return others || visitors.some((m) => now - m.created > SILENT_DAYS * DAY) ? "add" : null;
  }
  return now - latest > (SILENT_DAYS + 1) * DAY ? "renew" : null;
}

/** The kit as bundled: its Metrics' names by key, and the workflow file it offers to copy. */
function kit() {
  const pack = bundledPacks().get(GITHUB_KIT)?.pack;
  const template = pack?.setUp?.next?.find((s) => s.copy)?.copy;
  if (!pack || !template) throw new Refused("The GitHub repository Starter Kit is not on this Ziffr.");
  return { entries: new Map((pack.contents.metrics ?? []).map((m) => [m.key, m.metric.name])), template };
}

/** What the page shows for the Workspace the actor is in. Owners and Admins only. */
export async function githubConnectState(actor: Actor): Promise<GithubConnectState> {
  assertMayConnect(actor);
  const { entries, template } = kit();
  const connection = await connectionOf(actor.workspaceId);
  const metrics = connection?.feed_id ? await fed(actor, connection.feed_id) : [];
  const made = new Set(metrics.map((m) => m.key));
  const groups = GITHUB_GROUPS.map((g) => ({ title: g.title, numbers: g.keys.flatMap((key) => (entries.has(key) ? [{ key, name: LABELS[key] ?? entries.get(key)!, made: made.has(key) }] : [])) }));
  const room = connection ? await roomNow(actor, GITHUB_GROUPS.flatMap((g) => g.keys).length) : null;
  let connected: GithubConnectState["connected"] = null;
  if (connection && metrics.length) {
    // Whether values arrive is said only from the Metrics the actor may change.
    const mine = await changeable(actor, metrics);
    const url = await httpsAddress();
    connected = {
      visitors: GITHUB_VISITOR_KEYS.some((k) => made.has(k)),
      arrived: mine.some((m) => m.latest !== null),
      notice: visitorNotice(mine, Date.now()),
      links: githubLinks(connection.repository, url ? githubWorkflowFile(template, url) : null),
    };
  }
  return { repository: connection?.repository ?? null, groups, room, connected };
}

/** Only the visitor notice, for the Home page: null for anyone who may not act on it. */
export async function githubNotice(actor: Actor): Promise<VisitorNotice> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) return null;
  const connection = await connectionOf(actor.workspaceId);
  return connection?.feed_id ? visitorNotice(await changeable(actor, await fed(actor, connection.feed_id)), Date.now()) : null;
}

/** A Dashboard Template with only the Slots whose entry was made, and the widgets that still have one. Null when no
 * widget is left. */
export function onlyMade(t: { slots: Slot[]; body: DashboardTemplateBody }, made: ReadonlyMap<string, number>): { slots: Slot[]; body: DashboardTemplateBody; fills: number[][] } | null {
  const kept = t.slots.flatMap((s, i) => (s.suggests && made.has(s.suggests) ? [i] : []));
  const at = new Map(kept.map((old, i) => [old, i]));
  const moved = (old: number[]) => old.flatMap((s) => (at.has(s) ? [at.get(s)!] : []));
  const widgets = t.body.widgets.flatMap((w) => {
    const metricSlots = moved(w.metricSlots ?? []);
    const panels = w.settings?.panels?.flatMap((p) => (p.slot === undefined ? [p] : at.has(p.slot) ? [{ ...p, slot: at.get(p.slot)! }] : []));
    if (!metricSlots.length && !panels?.length) return [];
    return [{ ...w, metricSlots, settings: panels ? { ...w.settings, panels } : w.settings }];
  });
  if (!widgets.length) return null;
  const slots = kept.map((i) => t.slots[i]);
  return { slots, body: { ...t.body, widgets }, fills: slots.map((s) => [made.get(s.suggests!)!]) };
}

/** Step 2: makes the ticked numbers, a Feed that sends them, and on the first time the dashboards, the deck and the
 * Workflow, of those numbers only. A later call adds the newly ticked ones to the same Feed. The Workspace Limit is
 * checked here, before anything is made. */
export async function setUpGithubNumbers(actor: Actor, input: unknown): Promise<void> {
  assertMayConnect(actor);
  const { entries } = kit();
  const connection = await connectionOf(actor.workspaceId);
  if (!connection) throw new Refused("Say which repository first.");
  if (!Array.isArray(input) || input.length > entries.size) throw new Refused("Tick the numbers you want.");
  const first = !connection.feed_id || !(await fed(actor, connection.feed_id)).length;
  const made = new Set(first ? [] : (await fed(actor, connection.feed_id!)).map((m) => m.key));
  const keys = [...new Set(input.filter((k): k is string => typeof k === "string" && entries.has(k)))].filter((k) => !made.has(k));
  if (!keys.length) throw new Refused("Tick at least one number.");
  const room = await roomNow(actor, keys.length);
  if (room && room.left !== null && keys.length > room.left) throw new Refused(`There is room for ${room.left} more Metrics here. Untick some, or see the plans.`);

  const { data: installs } = await db().from("pack_installs").select("id").eq("workspace_id", actor.workspaceId).eq("pack_id", GITHUB_KIT).order("installed_at", { ascending: false }).limit(1);
  const installId = installs?.[0] ? Number(installs[0].id) : await installIncludedPack(actor, GITHUB_KIT);
  let feedId = connection.feed_id;
  if (!feedId) {
    feedId = (await createFeed(actor, `GitHub ${connection.repository}`.slice(0, 80))).id;
    const { error } = await db().from("github_connections").update({ feed_id: feedId }).eq("workspace_id", actor.workspaceId);
    if (error) throw new Error("The Feed could not be saved.");
  }
  const p = await installedForSetup(actor, installId);
  const workflow = first ? [...p.workflows.keys()][0] : undefined;
  const result = await setUpFromPack(actor, installId, { metrics: keys, feed: feedId, workflow: workflow ? { key: workflow } : null });
  const ids = new Map(result.metrics.map((m) => [m.key, m.id]));
  // A number that takes no typed value is not given the Feed by the set-up: each ticked one is.
  for (const id of ids.values()) await addFeedToMetric(actor, id, feedId);
  if (!first) return;
  for (const row of p.dashboards.values()) {
    const cut = onlyMade({ slots: row.slots ?? [], body: row.body as unknown as DashboardTemplateBody }, ids);
    if (cut) await createDashboardFromBody(actor, { name: row.name, slots: cut.slots, body: cut.body }, row.name, cut.fills, `Made from the template “${row.name}”`);
  }
  const { data: decks } = await db().from("team_templates").select("id, name, slots").eq("workspace_id", actor.workspaceId).eq("pack_install_id", installId).eq("kind", "deck");
  for (const d of decks ?? []) {
    const fills = (d.slots as Slot[]).map((s) => (s.suggests && ids.has(s.suggests) ? [ids.get(s.suggests)!] : []));
    // A deck with nothing to show is passed over, as is one this Ziffr does not make.
    if (fills.some((f) => f.length)) await makeDeckFromTemplate(actor, { template: Number(d.id), name: String(d.name), fills }).catch(() => undefined);
  }
}

/** Step 3: a new Feed Key for the connected Feed, valid a year. Returned once: the caller shows or copies it and keeps
 * it nowhere. */
export async function createGithubKey(actor: Actor): Promise<string> {
  assertMayConnect(actor);
  const connection = await connectionOf(actor.workspaceId);
  if (!connection?.feed_id) throw new Refused("Choose the numbers first.");
  if (!(await mayChangeAllFed(actor, connection.feed_id))) throw new Refused("This repository also sends a number you may not change. Ask who set it up.");
  const day = new Date(Date.now() + 364 * DAY).toISOString().slice(0, 10);
  return (await createFeedKey(actor, connection.feed_id, { name: "GitHub", expiresOn: day })).secret;
}

/** Whether an install of this Workspace's is of this kit, so "Use this Starter Kit" leads to the page. */
export async function isGithubKitInstall(actor: Actor, install: number): Promise<boolean> {
  const { data } = await db().from("pack_installs").select("pack_id").eq("workspace_id", actor.workspaceId).eq("id", install).maybeSingle();
  return data?.pack_id === GITHUB_KIT;
}
