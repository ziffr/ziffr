// "Connect your GitHub repository" (spec 0144; GLOSSARY: Starter Kit, Workspace, Feed, Feed Key, Metric, Workspace
// Limit): the GitHub repository Starter Kit on one page. A repository gets a Workspace of its own, ten Metrics are made
// with a Feed, and the dashboards and the deck carry only those. The repository sends the numbers itself; Ziffr never
// reads GitHub. Everything is made by the operations a person uses by hand, so their checks and the Workspace Limit
// hold here too.
// Security: Owners and Admins of the Workspace, never through a key, never in the demo. The repository name is
// untrusted: it goes into links and a file only in the shape GitHub allows. Only Metric keys of the kit are taken from
// the browser. No secret is shown or stored anywhere: how the repository signs in is in github-connect-token.ts. The
// audience in the file is not a secret: it only counts together with GitHub's signature for this repository.
import type { WorkspaceRoleName } from "./actor";
import { personBlockedIn } from "./user-block";
import { trialEnded } from "./trials";
import { randomBytes } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { listObservations } from "./api";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { formatValue, type ValueUnit } from "./format";
import { githubWorkflowPath } from "./github-connect-token";
import { makeDeckFromTemplate } from "./deck-write";
import { createDashboardFromBody } from "./dashboard-templates";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey } from "./feeds";
import { bundledPacks, installIncludedPack } from "./included-packs";
import { assertNotMadeUp } from "./made-up-person";
import { setUpFromPack } from "./pack-setup";
import { installedForSetup, roomNow, type PackSetupRoom } from "./pack-setup-install";
import { createWorkspace } from "./page-data";
import { settingsInEffect } from "./settings-in-effect";
import type { DashboardTemplateBody, Slot } from "./types";
import { numberStyleOf } from "./workspace-settings";

/** The kit this page sets up. */
export const GITHUB_KIT = "ziffr/github-repository";

/** The sender the workflow file runs: a published version that sends every number the page offers. */
export const GITHUB_FEED_VERSION = "0.60.0";

/** The numbers made when a repository is connected. */
export const GITHUB_PRESELECTED = ["stars", "forks", "downloads", "commits", "active-contributors", "issues-open", "issues-closed", "prs-merged", "prs-merge-hours", "failed-run-share"];

/** The groups of the tick-list, in order, by catalog key. */
export const GITHUB_GROUPS: { title: string; keys: string[] }[] = [
  { title: "Interest", keys: ["stars", "forks", "downloads", "watchers", "releases-published"] },
  { title: "Code", keys: ["commits", "active-contributors", "lines-added", "lines-removed", "code-languages", "community-health", "public-copies"] },
  { title: "Issues", keys: ["issues-open", "issues-closed", "issues-opened", "issues-first-answer-hours", "issues-close-hours"] },
  { title: "Pull requests", keys: ["prs-merged", "prs-merge-hours", "prs-opened", "prs-open", "prs-first-review-hours"] },
  { title: "Builds", keys: ["failed-run-share", "workflow-runs", "workflow-median-minutes", "deployments"] },
];

/** What the tick-list calls each number: shorter than the Metric's name, which says GitHub everywhere else. */
const LABELS: Record<string, string> = {
  stars: "Stars", forks: "Forks", downloads: "Downloads", watchers: "Watchers", "releases-published": "Releases published",
  commits: "Commits", "active-contributors": "Active contributors", "lines-added": "Lines added", "lines-removed": "Lines removed", "code-languages": "Code by language", "community-health": "Community health", "public-copies": "Public copies",
  "issues-open": "Issues open", "issues-closed": "Issues closed", "issues-opened": "Issues opened", "issues-first-answer-hours": "Hours to first answer", "issues-close-hours": "Hours to close",
  "prs-merged": "Pull requests merged", "prs-merge-hours": "Hours to merge", "prs-opened": "Pull requests opened", "prs-open": "Pull requests open", "prs-first-review-hours": "Hours to first review",
  "failed-run-share": "Failed builds (share)", "workflow-runs": "Build runs", "workflow-median-minutes": "Typical build minutes", deployments: "Deployments",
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

/** This Ziffr's address, when it is one a workflow file can carry: https only, as the file sends the proof there. */
async function siteAddress(): Promise<string | null> {
  const set = (await settingsInEffect()).ZIFFR_SITE_URL;
  try {
    const url = new URL(String(set ?? ""));
    const at = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    return url.protocol === "https:" && /^[A-Za-z0-9:/._~-]+$/.test(at) ? at : null;
  } catch {
    return null;
  }
}

/** The workflow file a repository commits. Nothing in it is secret and nothing is for the person to change: it asks
 * GitHub to prove which repository is running, swaps that proof for a pass of this connection, and sends. `site` is
 * this Ziffr's address; `audience` is what GitHub writes the proof for. */
export function githubWorkflowFile(site: string, audience: string): string {
  const base = site.replace(/\/+$/, "");
  return `# Sends the numbers of this repository to Ziffr, every day. Nothing here needs changing.
name: Send numbers to Ziffr
on:
  push:
    paths: ["${githubWorkflowPath(audience)}"] # adding the file starts the first run
  schedule:
    - cron: "17 5 * * *"
  workflow_dispatch:
permissions:
  id-token: write # lets GitHub say which repository this is; no key or password is needed
  contents: read
  issues: read
  pull-requests: read
  actions: read
  deployments: read
jobs:
  send:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4
        with:
          node-version: 22
      - name: Send the numbers
        env:
          ZIFFR_SITE: "${base}"
          ZIFFR_AUDIENCE: "${encodeURIComponent(audience)}"
          ZIFFR_GITHUB_FEED_URL: "${base}"
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          BACKFILL: \${{ github.event_name == 'schedule' && '7' || '364' }}
        run: |
          read_field() { node -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>process.stdout.write(String(JSON.parse(t)[process.argv[1]]||"")))' "$1"; }
          proof=$(curl -fsS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=$ZIFFR_AUDIENCE" | read_field value)
          echo "::add-mask::$proof"
          answer=$(curl -sS -X POST -H "Authorization: Bearer $proof" "$ZIFFR_SITE/api/v1/feed/github-pass")
          pass=$(printf '%s' "$answer" | read_field pass)
          if [ -z "$pass" ]; then echo "Ziffr did not accept this repository: $answer"; exit 1; fi
          echo "::add-mask::$pass"
          ZIFFR_GITHUB_FEED_KEY="$pass" env -u ACTIONS_ID_TOKEN_REQUEST_TOKEN -u ACTIONS_ID_TOKEN_REQUEST_URL npx -y @ziffr/feed-github@${GITHUB_FEED_VERSION} run --backfill "$BACKFILL"
`;
}

/** Links into GitHub: its editor with the file already written, for a main branch called main and for one called master. */
export function githubLinks(repository: string, site: string, audience: string) {
  const query = new URLSearchParams({ filename: githubWorkflowPath(audience), value: githubWorkflowFile(site, audience) });
  return { add: `https://github.com/${repository}/new/main?${query}`, addOnMaster: `https://github.com/${repository}/new/master?${query}` };
}

function assertMayConnect(actor: Actor) {
  assertManagesFeeds(actor);
}

type Row = { workspace_id: string; repository: string; feed_id: string | null; audience: string | null; key_id: number | null; last_run_at: string | null };

async function connectionOf(workspaceId: string): Promise<Row | null> {
  const { data, error } = await db().from("github_connections").select("workspace_id, repository, feed_id, audience, key_id, last_run_at").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new Error("The repository could not be read.");
  return data as Row | null;
}

/** The person's role in a Workspace they may act in now, else null: a blocked person, a paused access, a closed or
 * importing Workspace or an ended trial gets nothing, and so does any check that cannot be read. */
async function actingRole(personId: string, workspaceId: string): Promise<WorkspaceRoleName | null> {
  const { data: m, error } = await db().from("memberships").select("role, workspaces!inner(organisation_id, importing_at, closed_by_admin_at)")
    .eq("user_id", personId).eq("workspace_id", workspaceId).maybeSingle();
  if (error || !m) return null;
  const w = m.workspaces as unknown as { organisation_id: string; importing_at: string | null; closed_by_admin_at: string | null };
  if (w.importing_at || w.closed_by_admin_at) return null;
  const { data: paused, error: unread } = await db().rpc("organisation_blocks_of", { p_person: personId });
  if (unread || ((paused ?? []) as { organisation_id: string }[]).some((o) => o.organisation_id === w.organisation_id)) return null;
  if (await trialEnded(workspaceId) || await personBlockedIn(personId, workspaceId)) return null;
  return m.role as WorkspaceRoleName;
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
 * Workspace (a limit of one, a plan) pass through as createWorkspace words them. Then everything the repository needs
 * is made at once (`prepareGithub`), so the file can be added straight away. */
export async function connectRepository(actor: Actor, input: unknown, useCurrent = false): Promise<string> {
  await assertNotMadeUp(actor, "connect a repository");
  refuseInDemo(actor);
  if (actor.key) throw new Forbidden("A key cannot set this up.");
  const repository = parseRepository(input);
  if (!repository) throw new Refused("Write the repository as owner/name, for example acme/webshop.");
  const had = await ownWorkspaceFor(actor.personId, repository);
  if (had) {
    // Refused, not replaced by a second Workspace for the same repository.
    if (!(await actingRole(actor.personId, had))) throw new Forbidden("You cannot use the Workspace of this repository at the moment.");
    await prepareOwn(actor.personId, had);
    return had;
  }
  let workspaceId = actor.workspaceId;
  if (useCurrent) {
    assertMayConnect(actor);
    if (await connectionOf(workspaceId)) throw new Refused("This Workspace already follows another repository. One Workspace follows one repository.");
  } else {
    workspaceId = await createWorkspace(actor.personId, repository);
  }
  const { error } = await db().from("github_connections").insert({ workspace_id: workspaceId, repository });
  if (error) throw new Error("The repository could not be saved.");
  await prepareOwn(actor.personId, workspaceId);
  return workspaceId;
}

/** `prepareGithub` for a Workspace found or made by the person's own id; a Member or Guest there prepares nothing. */
async function prepareOwn(personId: string, workspaceId: string) {
  const role = await actingRole(personId, workspaceId);
  if (role !== "owner" && role !== "admin") return;
  await prepareGithub({ personId, workspaceId, role });
}

/** Whether the connection's key still works: an Owner who revoked it stopped the repository on purpose. */
async function keyLives(workspaceId: string, keyId: number | null): Promise<boolean> {
  if (keyId === null) return false;
  const { data } = await db().from("access_keys").select("revoked_at").eq("workspace_id", workspaceId).eq("id", keyId).maybeSingle();
  return !!data && !data.revoked_at;
}

/** Says which branch the repository's file is added to; only runs on that branch are accepted. A press of a person,
 * Owners and Admins only: a run's token never chooses it. */
export async function githubUseBranch(actor: Actor, branch: unknown): Promise<void> {
  assertMayConnect(actor);
  refuseInDemo(actor);
  if (actor.key) throw new Forbidden("A key cannot set this up.");
  const role = await actingRole(actor.personId, actor.workspaceId);
  if (role !== "owner" && role !== "admin") throw new Forbidden("You cannot change this Workspace at the moment.");
  if (branch !== "main" && branch !== "master") throw new Refused("The branch is main or master.");
  const { error } = await db().from("github_connections").update({ branch }).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The branch could not be saved.");
}

/** Makes what is missing for the repository to send: the ten preselected numbers (as many as there is room for), the
 * audience of its proof and the Feed Key its passes act as. The key's secret is thrown away here: nobody ever has it.
 * Doing it again changes nothing. A revoked key is replaced only with `allowAgain`, which the person asks for by
 * pressing that button: an Owner who revoked it stopped the repository on purpose. */
export async function prepareGithub(actor: Actor, { allowAgain = false } = {}): Promise<void> {
  assertMayConnect(actor);
  let connection = await connectionOf(actor.workspaceId);
  if (!connection) throw new Refused("Say which repository first.");
  const site = await siteAddress();
  if (!site) throw new Refused("This Ziffr needs an https address before a repository can send to it. Ask your Installation Admin.");
  if (!connection.feed_id || !(await fed(actor, connection.feed_id)).length) {
    const { entries } = kit();
    const wanted = GITHUB_PRESELECTED.filter((k) => entries.has(k));
    const room = await roomNow(actor, wanted.length);
    const keys = wanted.slice(0, room?.allowed ?? wanted.length);
    if (!keys.length) throw new Refused("There is no room for more Metrics here. See the plans.");
    await setUpGithubNumbers(actor, keys);
    connection = (await connectionOf(actor.workspaceId))!;
  }
  const change: { audience?: string; key_id?: number; branch?: string; last_run_at?: null } = {};
  if (!connection.audience) change.audience = `${site}/github/${randomBytes(16).toString("hex")}`;
  if (connection.key_id === null || (allowAgain && !(await keyLives(actor.workspaceId, connection.key_id)))) {
    const day = new Date(Date.now() + 364 * DAY).toISOString().slice(0, 10);
    // Allowed again starts over: main until the person says master, and the page asks for a first run.
    if (connection.key_id !== null) Object.assign(change, { branch: "main", last_run_at: null });
    change.key_id = (await createFeedKey(actor, connection.feed_id!, { name: "GitHub", expiresOn: day })).id;
  }
  if (!Object.keys(change).length) return;
  const { error } = await db().from("github_connections").update(change).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The repository could not be saved.");
}

/** One number of the tick-list. */
export type GithubNumber = { key: string; name: string; made: boolean };
/** One number that has arrived, written as its Metric writes it. */
export type GithubTile = { name: string; value: string };
/** What the page shows. `repository` is null before anything is connected. */
export type GithubConnectState = {
  repository: string | null;
  /** Links that add the file on GitHub; null while something is still missing, or the key was revoked. */
  links: ReturnType<typeof githubLinks> | null;
  /** The key was revoked: the repository is turned away until the person allows it again. */
  stopped: boolean;
  /** The repository has proved itself at least once, so the file is there and a run has started. */
  ran: boolean;
  arrived: boolean;
  tiles: GithubTile[];
  groups: { title: string; numbers: GithubNumber[] }[];
  /** The Workspace's room for more Metrics, or null when nothing limits. */
  room: PackSetupRoom | null;
};

const DAY = 86_400_000;
/** The numbers shown as tiles first, in this order. */
const TILE_FIRST = ["stars", "issues-open", "downloads", "commits"];

/** The kit's keys by the id of the Workspace's catalog entry, over every install of the kit here. */
async function kitKeys(actor: Actor): Promise<Map<number, string>> {
  const { data } = await db().from("pack_installs").select("id").eq("workspace_id", actor.workspaceId).eq("pack_id", GITHUB_KIT);
  const installs = await Promise.all((data ?? []).map((r) => installedForSetup(actor, Number(r.id))));
  return new Map(installs.flatMap((p) => [...p.entries.values()].map((e) => [Number(e.id), e.pack_key] as const)));
}

/** The Metrics of this Feed that are not archived, with their catalog keys. No value is read. */
async function fed(actor: Actor, feedId: string) {
  const keys = await kitKeys(actor);
  const { data: asked, error } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", feedId).is("stands_in_for", null);
  if (error) throw new Error("The Feed's Metrics could not be read.");
  if (!asked?.length) return [];
  const { data, error: unread } = await db().from("metrics").select("id, slug, name, unit, unit_position, decimals, from_catalog_id, archived_at").eq("workspace_id", actor.workspaceId).in("id", asked.map((t) => t.metric_id));
  if (unread) throw new Error("The Feed's Metrics could not be read.");
  type M = ValueUnit & { id: number; slug: string; name: string; from_catalog_id: number | null; archived_at: string | null };
  return (data as unknown as M[]).filter((m) => !m.archived_at && keys.has(Number(m.from_catalog_id))).map((m) => ({ ...m, key: keys.get(Number(m.from_catalog_id))! }));
}

/** The latest value of up to four numbers, only of Metrics the actor sees: `listObservations` checks each. */
async function tilesOf(actor: Actor, metrics: Awaited<ReturnType<typeof fed>>): Promise<GithubTile[]> {
  const rank = (key: string) => (TILE_FIRST.includes(key) ? TILE_FIRST.indexOf(key) : TILE_FIRST.length);
  const style = await numberStyleOf(actor.workspaceId);
  const from = new Date(Date.now() - 45 * DAY).toISOString().slice(0, 10);
  const all = await Promise.all([...metrics].sort((a, b) => rank(a.key) - rank(b.key)).map(async (m) => {
    const page = await listObservations(actor, m.slug, { from, limit: 500 }).catch((e) => { if (e instanceof Forbidden) return null; throw e; });
    const last = page?.items.at(-1);
    // The label already names what is counted; a unit word would repeat it and break a narrow tile.
    const shown = m.unit === "%" ? m : { ...m, unit: "" };
    return last ? { name: LABELS[m.key] ?? m.name, value: formatValue(shown, last.value, style) } : null;
  }));
  return all.filter((t): t is GithubTile => t !== null).slice(0, 4);
}

/** The kit as bundled: its Metrics' names by key. */
function kit() {
  const pack = bundledPacks().get(GITHUB_KIT)?.pack;
  if (!pack) throw new Refused("The GitHub repository Starter Kit is not on this Ziffr.");
  return { entries: new Map((pack.contents.metrics ?? []).map((m) => [m.key, m.metric.name])) };
}

/** What the page shows for the Workspace the actor is in. Owners and Admins only. */
export async function githubConnectState(actor: Actor): Promise<GithubConnectState> {
  assertMayConnect(actor);
  const { entries } = kit();
  const connection = await connectionOf(actor.workspaceId);
  const metrics = connection?.feed_id ? await fed(actor, connection.feed_id) : [];
  const made = new Set(metrics.map((m) => m.key));
  const groups = GITHUB_GROUPS.map((g) => ({ title: g.title, numbers: g.keys.flatMap((key) => (entries.has(key) ? [{ key, name: LABELS[key] ?? entries.get(key)!, made: made.has(key) }] : [])) }));
  const [room, site, lives, tiles] = await Promise.all([
    connection ? roomNow(actor, GITHUB_GROUPS.flatMap((g) => g.keys).length) : null,
    siteAddress(),
    connection ? keyLives(actor.workspaceId, connection.key_id) : false,
    metrics.length ? tilesOf(actor, metrics) : [],
  ]);
  const links = connection?.audience && lives && site ? githubLinks(connection.repository, site, connection.audience) : null;
  return { repository: connection?.repository ?? null, links, stopped: connection?.key_id != null && !lives, ran: !!connection?.last_run_at, arrived: tiles.length > 0, tiles, groups, room };
}

/** A run signs in within minutes of the file being added; after this long without a value, nothing is promised. */
const SENDING_FOR = 30 * 60_000;

/** What a Dashboard says while a repository's numbers are not there: "waiting" before any run has signed in,
 * "sending" just after one, "late" when nothing came of it. */
export type GithubNotice = { repository: string; stage: "waiting" | "sending" | "late" };

/** The notice for the Dashboards of the actor's Workspace, or null: no connection, sending switched off, set-up not
 * finished, or numbers have arrived. Visibility: the repository's name goes to Owners and Admins only, who alone may
 * open the connect page; nobody else, and no key, costs a read. A Workspace without a connection costs one. Only
 * whether any value exists is read, never a value. */
export async function githubNotice(actor: Actor, now = Date.now()): Promise<GithubNotice | null> {
  if (actor.key || actor.viaKey || (actor.role !== "owner" && actor.role !== "admin")) return null;
  const connection = await connectionOf(actor.workspaceId);
  if (!connection?.feed_id || !connection.audience || connection.key_id === null) return null;
  const { data: asked, error } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", connection.feed_id).is("stands_in_for", null);
  if (error) throw new Error("The Feed's Metrics could not be read.");
  if (!asked?.length) return null;
  const [{ data: value, error: unread }, lives] = await Promise.all([
    db().from("observations").select("id").eq("workspace_id", actor.workspaceId).in("metric_id", asked.map((t) => t.metric_id)).limit(1),
    keyLives(actor.workspaceId, connection.key_id),
  ]);
  if (unread) throw new Error("The values could not be read.");
  if (value?.length || !lives) return null;
  const ran = connection.last_run_at ? Date.parse(connection.last_run_at) : null;
  return { repository: connection.repository, stage: ran === null ? "waiting" : now - ran < SENDING_FOR ? "sending" : "late" };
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

/** Makes the numbers asked for, a Feed that sends them, and on the first time the dashboards, the deck and the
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

/** Whether an install of this Workspace's is of this kit, so "Use this Starter Kit" leads to the page. */
export async function isGithubKitInstall(actor: Actor, install: number): Promise<boolean> {
  const { data } = await db().from("pack_installs").select("pack_id").eq("workspace_id", actor.workspaceId).eq("id", install).maybeSingle();
  return data?.pack_id === GITHUB_KIT;
}

/** The link that adds the file for one Workspace of the person's, right after it was connected; null for anyone who is
 * not its Owner or Admin, or while something is missing. */
export async function githubAddLink(personId: string, workspaceId: string): Promise<string | null> {
  const role = await actingRole(personId, workspaceId);
  if (role !== "owner" && role !== "admin") return null;
  const connection = await connectionOf(workspaceId);
  const site = await siteAddress();
  if (!connection?.audience || !site || !(await keyLives(workspaceId, connection.key_id))) return null;
  return githubLinks(connection.repository, site, connection.audience).add;
}
