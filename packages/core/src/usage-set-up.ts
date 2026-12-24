// One button for the usage Starter Kits (#2348; GLOSSARY: Usage Feed, Installation Admin, Starter Kit): "Set up Ziffr
// operations" and "Set up Workspace usage" make a Feed without a key, set the kit's Metrics and dashboard up with it, and
// fill them from the totals Ziffr already counts, at once and then each night. No program and no Access Key is involved.
//
// "Set up Ziffr operations" is never set up in the open Workspace but in the Installation Admin's own Workspace "Your
// Ziffr", the Operations Workspace (GLOSSARY), which takes no place of the Workspace Allowance, and whose set-up Metrics
// count towards no limit. An Installation that already has it filling somewhere keeps it there; nothing is made twice.
//
// Who sees what: the Metrics and the dashboard are the setting-up person's alone until they share them, and nothing is sent
// to anyone. Operations figures are the Installation's totals with the small-number rule of the Usage endpoint; Workspace
// figures are what that person sees of their own Workspace, with the same rule. Each night the rights of that person are
// checked again, and without them nothing is filled. Deleting the Feed switches the filling off.
import { DEMO_WORKSPACE_ID } from "./team";
import { refuseInDemo } from "./demo";
import { Forbidden, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { usageFiguresSeenBy } from "./api-usage";
import { db } from "./db";
import { createFeed, deleteFeed, submitFeedObservations, type FeedItem } from "./feeds";
import { installIncludedPack, listIncludedPacks } from "./included-packs";
import { assertInstallationAdmin, isInstallationAdmin, type InstallationActor, endOperationsExemptions } from "./installation-admins";
import { storedUsageDays } from "./installation-usage";
import { assertNotMadeUp } from "./made-up-person";
import { withFiguresClaim } from "./operations-figures";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { createOperationsWorkspace } from "./page-data";
import { trialEnded } from "./trials";
import { personBlocked, personBlockedIn } from "./user-block";
import { allRows } from "./workspace-data";

/** The name of the Workspace "Set up Ziffr operations" makes. The name carries no right: the mark does. */
export const OWN_WORKSPACE_NAME = "Your Ziffr";

/** The two sets of figures: the Installation's (Ziffr operations) and one Workspace's own (Workspace usage). */
export type UsageKind = "operations" | "workspace";

const KITS = {
  operations: { pack: "ziffr/ziffr-operations", dashboard: "ziffr-operations", feed: "Ziffr operations" },
  workspace: { pack: "ziffr/workspace-usage", dashboard: "workspace-usage", feed: "Workspace usage" },
} as const;

/** How many days before today one fill writes: the history a new dashboard starts with, and what a missed night catches up. */
export const USAGE_FILL_DAYS = 30;
const DAY = 86_400_000;
const BATCH = 500;

/** The person as the web knows them: an Operations set-up also needs what the session proved about a second factor. */
type SetUpActor = Actor & Pick<InstallationActor, "assurance">;

/** What a page shows for one button: the dashboard when it is set up and filling, else nothing yet. `workspaceName` is
 * null and `elsewhere` true when operations is set up in a Workspace this person is not in: it is not named to them. */
export type UsageCard = { kind: UsageKind; workspaceName: string | null; elsewhere?: boolean; done: { dashboardId: number | null; lastFilledOn: string | null } | null };

const keyed = (actor: Actor) => Boolean((actor as { key?: unknown }).key || actor.viaKey);
const manages = (role: WorkspaceRoleName) => role === "owner" || role === "admin";

/** Refuses everyone who may not set this up here: a key, not an Owner or Admin, the demo, a made-up person or place, and
 * for operations anyone but an Installation Admin (with the second factor where the Installation asks for one). */
async function assertMaySetUp(actor: SetUpActor, kind: UsageKind): Promise<void> {
  refuseInDemo(actor);
  if (keyed(actor) || !manages(actor.role)) throw new Forbidden("Only Owners and Admins set up usage figures.");
  await assertNotMadeUp(actor, "set up usage figures");
  if (kind === "operations") await assertInstallationAdmin(actor);
}

type Row = { workspace_id: string; kind: UsageKind; set_up_by: string; feed_person_id: string | null; dashboard_id: number | null; figures: Record<string, string>; last_filled_on: string | null; created_at: string };

async function rowOf(workspaceId: string, kind: UsageKind): Promise<Row | null> {
  const { data, error } = await db().from("usage_set_ups").select("*").eq("workspace_id", workspaceId).eq("kind", kind).maybeSingle();
  if (error) throw new Error("The set-up could not be read.");
  return data as Row | null;
}

async function feedLive(workspaceId: string, feedId: string): Promise<boolean> {
  const { data } = await db().from("feeds").select("person_id").eq("workspace_id", workspaceId).eq("person_id", feedId).is("deleted_at", null).maybeSingle();
  return Boolean(data);
}

async function roleIn(personId: string, workspaceId: string): Promise<WorkspaceRoleName | null> {
  const { data } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  return (data?.role as WorkspaceRoleName | undefined) ?? null;
}

/** The operations set-up that is filling somewhere on this Installation, this person's own first, or null. One whose Feed
 * is gone, or whose person may no longer have it filled, does not stand in the way of a new one. */
async function liveOperations(personId: string): Promise<Row | null> {
  const rows = await allRows<Row>((a, b) => db().from("usage_set_ups").select("*").eq("kind", "operations").not("feed_person_id", "is", null).order("created_at").order("workspace_id").range(a, b));
  rows.sort((x, y) => Number(y.set_up_by === personId) - Number(x.set_up_by === personId));
  for (const row of rows) if (await feedLive(row.workspace_id, row.feed_person_id!) && await stillMay(row)) return row;
  return null;
}

/** The buttons this person has in this Workspace, with whether each is set up; empty for anyone who has none. Operations
 * is one per Installation, so its card says where it is set up, whichever Workspace is open. */
export async function usageSetUpCards(actor: Actor): Promise<UsageCard[]> {
  if (keyed(actor) || actor.workspaceId === DEMO_WORKSPACE_ID || !manages(actor.role)) return [];
  const kinds: UsageKind[] = (await isInstallationAdmin(actor)) ? ["operations", "workspace"] : ["workspace"];
  const { data: ws } = await db().from("workspaces").select("name, practice_for, showcase_id").eq("id", actor.workspaceId).maybeSingle();
  if (!ws || ws.practice_for || ws.showcase_id) return [];
  return Promise.all(kinds.map(async (kind): Promise<UsageCard> => {
    let row = await rowOf(actor.workspaceId, kind);
    let live = row?.feed_person_id ? await feedLive(actor.workspaceId, row.feed_person_id) : false;
    let workspaceName: string | null = String(ws.name);
    let elsewhere = false;
    if (kind === "operations" && !live) {
      row = await liveOperations(actor.personId);
      live = row !== null;
      workspaceName = OWN_WORKSPACE_NAME;
      if (row) {
        elsewhere = true;
        const there = (await roleIn(actor.personId, row.workspace_id)) ? (await db().from("workspaces").select("name").eq("id", row.workspace_id).maybeSingle()).data : null;
        workspaceName = there ? String(there.name) : null;
      }
    }
    // A dashboard is named only to the person it was set up for; others are told only that it exists.
    const mine = row?.set_up_by === actor.personId;
    return { kind, workspaceName, ...(elsewhere ? { elsewhere } : {}), done: live ? { dashboardId: mine ? row!.dashboard_id : null, lastFilledOn: row!.last_filled_on } : null };
  }));
}

/** The Operations Workspace this person owns, else an empty Workspace of the wanted name that is theirs alone (marked
 * now), else a new one. A Workspace with anything or anyone else in it is never marked, so naming one "Your Ziffr" does
 * nothing. Only setUpOperations calls this, after the Installation Admin check. */
async function ownWorkspace(admin: SetUpActor, name: string): Promise<{ id: string; name: string; created: boolean }> {
  const { data, error } = await db().from("memberships")
    .select("workspace_id, workspaces!inner(name, operations_workspace, trial_ends_at, practice_for, showcase_id, closed_because)")
    .eq("user_id", admin.personId).eq("role", "owner").neq("workspace_id", DEMO_WORKSPACE_ID);
  if (error) throw new Error("The workspaces could not be read.");
  type Space = { name: string; operations_workspace: boolean; trial_ends_at: string | null; practice_for: string | null; showcase_id: string | null; closed_because: string | null };
  const owned = (data ?? []).map((m) => ({ id: String(m.workspace_id), space: m.workspaces as unknown as Space }))
    .filter(({ space: w }) => !w.trial_ends_at && !w.practice_for && !w.showcase_id && !w.closed_because);
  const marked = owned.find((w) => w.space.operations_workspace);
  if (marked) return { id: marked.id, name: marked.space.name, created: false };
  for (const w of owned.filter((o) => o.space.name === name)) {
    const counts = await Promise.all((["memberships", "metrics"] as const).map((t) => db().from(t).select("workspace_id", { count: "exact", head: true }).eq("workspace_id", w.id)));
    if (counts.some((c) => c.error) || counts[0].count !== 1 || counts[1].count !== 0) continue;
    const used = await Promise.all([
      db().from("invitations").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).is("revoked_at", null).is("accepted_at", null),
      db().from("dashboards").select("id", { count: "exact", head: true }).eq("workspace_id", w.id),
      db().from("workspace_imports").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).in("status", ["uploading", "checking", "importing"]),
    ]);
    if (used.some((c) => c.error || c.count !== 0)) continue;
    const { error: kept } = await db().from("workspaces").update({ operations_workspace: true }).eq("id", w.id);
    if (kept) throw new Error("The set-up could not be kept.");
    return { id: w.id, name, created: false };
  }
  return { id: await createOperationsWorkspace(admin, name), name, created: true };
}

/** Where "Set up Ziffr operations" ended up: the Workspace to open and the dashboard, when it is this person's. */
export type OperationsSetUp = { workspaceId: string; dashboardId: number | null };

/** "Set up Ziffr operations" (Installation Admins): in the person's own Workspace "Your Ziffr", made or taken up again,
 * whatever Workspace is open. Already filling somewhere, nothing is made: the answer is that Workspace for its members,
 * and everyone else is told it is in another Installation Admin's. `onWorkspace` hears which Workspace before the set-up. */
export async function setUpOperations(
  admin: SetUpActor,
  opts: { name?: string; now?: Date; onWorkspace?: (w: { id: string; name: string; created: boolean; setUp: boolean }) => Promise<unknown> | void } = {},
): Promise<OperationsSetUp> {
  refuseInDemo(admin);
  if (keyed(admin)) throw new Forbidden("Only Owners and Admins set up usage figures.");
  await assertNotMadeUp(admin, "set up usage figures");
  await assertInstallationAdmin(admin);
  if (await personBlocked(admin.personId)) throw new Forbidden("That person is blocked on this Installation.");

  return oneAtATime(() => operationsSetUp(admin, opts));
}

/** Runs one operations set-up at a time in the whole Installation: a second press is told to try again, so it can never
 * make a second Workspace or set of Metrics. A claim left by a run that died lapses after ten minutes. */
async function oneAtATime<T>(run: () => Promise<T>): Promise<T> {
  const busy = () => new Refused("Ziffr operations is being set up. Try again in a moment.");
  await db().from("operations_set_up_claim").delete().lt("claimed_at", new Date(Date.now() - 600_000).toISOString());
  const { data: mine, error } = await db().from("operations_set_up_claim").insert({}).select("claimed_at").single();
  if (error) throw busy();
  try {
    return await run();
  } finally {
    await db().from("operations_set_up_claim").delete().eq("claimed_at", mine.claimed_at as string);
  }
}

async function operationsSetUp(admin: SetUpActor, opts: Parameters<typeof setUpOperations>[1] & object): Promise<OperationsSetUp> {
  const there = await liveOperations(admin.personId);
  if (there) {
    if (!(await roleIn(admin.personId, there.workspace_id))) throw new Refused("Ziffr operations is already set up in another Installation Admin's Workspace. Ask them to invite you.");
    if (await personBlockedIn(admin.personId, there.workspace_id)) throw new Refused("That person is blocked in this Organisation.");
    const { data: w } = await db().from("workspaces").select("name").eq("id", there.workspace_id).maybeSingle();
    await opts.onWorkspace?.({ id: there.workspace_id, name: String(w?.name ?? ""), created: false, setUp: true });
    return { workspaceId: there.workspace_id, dashboardId: there.set_up_by === admin.personId ? there.dashboard_id : null };
  }
  const own = await ownWorkspace(admin, opts.name ?? OWN_WORKSPACE_NAME);
  if (await personBlockedIn(admin.personId, own.id)) throw new Refused("That person is blocked in this Organisation.");
  await opts.onWorkspace?.({ ...own, setUp: false });
  const actor: SetUpActor = { personId: admin.personId, workspaceId: own.id, role: "owner", assurance: admin.assurance };
  const { dashboardId } = await setUpUsage(actor, "operations", opts.now);
  return { workspaceId: own.id, dashboardId };
}

/** Sets one up in the person's current Workspace in one go, and fills it. Set up already, it answers that dashboard and
 * makes nothing. Refused (a trial's Metric limit, say), the Feed made for it goes again and nothing is left claimed. */
export async function setUpUsage(actor: SetUpActor, kind: UsageKind, now: Date = new Date()): Promise<{ dashboardId: number | null }> {
  if (kind !== "operations" && kind !== "workspace") throw new Forbidden();
  await assertMaySetUp(actor, kind);
  const kit = KITS[kind];
  const ws = actor.workspaceId;
  const before = await rowOf(ws, kind);
  if (before) {
    if (before.feed_person_id && await feedLive(ws, before.feed_person_id)) return { dashboardId: before.set_up_by === actor.personId ? before.dashboard_id : null };
    // A claim another click holds right now is left to it; an old one, or one whose Feed was deleted, is made anew.
    if (!before.feed_person_id && now.getTime() - Date.parse(before.created_at) < 120_000) throw new Error("It is being set up. Try again in a moment.");
    await db().from("usage_set_ups").delete().eq("workspace_id", ws).eq("kind", kind).eq("created_at", before.created_at);
  }
  const { error: claimed } = await db().from("usage_set_ups").insert({ workspace_id: ws, kind, set_up_by: actor.personId });
  if (claimed) throw new Error("It is being set up. Try again in a moment.");
  let feedId: string | null = null;
  try {
    const listed = (await listIncludedPacks(actor)).find((p) => p.id === kit.pack);
    const installId = listed?.installed?.installId ?? await installIncludedPack(actor, kit.pack);
    const options = await packSetupOptions(actor, installId);
    feedId = (await createFeed(actor, kit.feed)).id;
    const uncounted = kind === "operations" && Boolean((await db().from("workspaces").select("id").eq("id", ws).eq("operations_workspace", true).maybeSingle()).data);
    const made = await setUpFromPack(actor, installId, { metrics: options.entries.map((e) => e.key), feed: feedId, dashboard: { key: kit.dashboard } }, uncounted);
    const figures = Object.fromEntries(made.metrics.map((m) => [String(m.id), m.key.replace(/-/g, "_")]));
    await keepIn(ws, kind, feedId, made.metrics.map((m) => m.id));
    // An Archived Metric of an earlier set-up is kept, not made again, and takes no figures.
    const { data: archived } = await db().from("metrics").select("id").eq("workspace_id", ws).in("id", made.metrics.map((m) => m.id)).not("archived_at", "is", null);
    for (const m of archived ?? []) delete figures[String(m.id)];
    const { error } = await db().from("usage_set_ups").update({ feed_person_id: feedId, dashboard_id: made.dashboardId, figures }).eq("workspace_id", ws).eq("kind", kind);
    if (error) throw new Error("The set-up could not be kept.");
  } catch (e) {
    await db().from("usage_set_ups").delete().eq("workspace_id", ws).eq("kind", kind);
    if (feedId) await deleteFeed(actor, feedId).catch(() => undefined);
    throw e;
  }
  const row = (await rowOf(ws, kind))!;
  // The set-up stands without its first figures: the night's fill brings them.
  await fill(row, actor.role, now).catch((e) => console.error("Usage: the first fill did not work", e));
  return { dashboardId: row.dashboard_id };
}

/** Marks the Feed as Ziffr's own (no key, also one made in the moment since the Feed was) and, for operations, the
 * Metrics as holding the Installation's figures. The marks outlast the set-up row. */
async function keepIn(ws: string, kind: UsageKind, feedId: string, metricIds: number[]): Promise<void> {
  const must = (r: { error: unknown }) => { if (r.error) throw new Error("The set-up could not be kept."); };
  must(await db().from("feeds").update({ keyless: true }).eq("workspace_id", ws).eq("person_id", feedId));
  must(await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("workspace_id", ws).eq("feed_id", feedId).is("revoked_at", null));
  if (kind === "operations") must(await db().from("metrics").update({ installation_figures: true }).eq("workspace_id", ws).in("id", metricIds));
}

/** Writes the days that have no value yet, through the Feed, as any Feed's program would. Absent figures are not written,
 * never zero. The caller has checked the person's rights. */
async function fill(row: Row, role: WorkspaceRoleName, now: Date): Promise<number> {
  // Operations figures: mark and owner are read and written under the claim a hand-over takes, so none lands after it.
  return row.kind === "operations" ? withFiguresClaim(row.workspace_id, () => write(row, role, now)) : write(row, role, now);
}

/** The writing itself; only `fill` calls it. */
async function write(row: Row, role: WorkspaceRoleName, now: Date): Promise<number> {
  const ws = row.workspace_id;
  const feedId = row.feed_person_id!;
  const day = (back: number) => new Date(now.getTime() - back * DAY).toISOString().slice(0, 10);
  const from = day(USAGE_FILL_DAYS);
  const to = day(1);
  const ids = Object.keys(row.figures).map(Number).filter(Number.isInteger);
  if (!ids.length) return 0;
  const listed = db().from("metrics").select("id, slug, owner_id").eq("workspace_id", ws).in("id", ids);
  // Operations figures go only to a marked Metric: a hand-over finds them again by that mark alone.
  const { data: found, error } = await (row.kind === "operations" ? listed.eq("installation_figures", true) : listed);
  if (error) throw new Error("The Metrics could not be read.");
  let metrics = found ?? [];
  // A Metric handed to someone who is not an Installation Admin takes no more of the Installation's figures.
  if (row.kind === "operations") {
    const owners = [...new Set(metrics.map((m) => String(m.owner_id)))];
    const may = new Set((await Promise.all(owners.map(async (o) => (await isInstallationAdmin({ personId: o })) ? o : null))).filter(Boolean));
    metrics = metrics.filter((m) => may.has(String(m.owner_id)));
  }
  const had = await allRows<{ metric_id: number; period_start: string }>((a, b) =>
    db().from("observations").select("metric_id, period_start").eq("submitter_id", feedId).in("metric_id", ids).gte("period_start", from).order("id").range(a, b));
  const filled = new Set(had.map((o) => `${o.metric_id} ${o.period_start}`));

  let rows: Record<string, unknown>[];
  if (row.kind === "operations") rows = await storedUsageDays(from, to);
  else {
    const seen = await usageFiguresSeenBy({ personId: row.set_up_by, workspaceId: ws, role, viaKey: true }, from, to, now);
    rows = seen.days.map((d) => (d.day === seen.state.day ? { ...d, ...seen.state } : d));
  }

  const items: FeedItem[] = [];
  for (const figures of rows) {
    const period = String(figures.day);
    for (const m of metrics) {
      const value = figures[row.figures[String(m.id)]];
      if (typeof value === "number" && Number.isFinite(value) && !filled.has(`${m.id} ${period}`)) items.push({ metric: String(m.slug), period, value });
    }
  }
  // No key: the Feed acts for itself, and nothing counts against a key's limits.
  const feed = { feedId, workspaceId: ws, feed: true as const, key: { id: "", scopes: [] } };
  for (let i = 0; i < items.length; i += BATCH) await submitFeedObservations(feed, items.slice(i, i + BATCH));
  await db().from("usage_set_ups").update({ last_filled_on: day(0) }).eq("workspace_id", ws).eq("kind", row.kind);
  return items.length;
}

/** The role the set-up's person holds now, or null when they may no longer have it filled. */
async function stillMay(row: Row): Promise<WorkspaceRoleName | null> {
  const { data: m } = await db().from("memberships").select("role").eq("workspace_id", row.workspace_id).eq("user_id", row.set_up_by).maybeSingle();
  const role = m?.role as WorkspaceRoleName | undefined;
  if (!role || !manages(role) || await personBlockedIn(row.set_up_by, row.workspace_id) || await trialEnded(row.workspace_id)) return null;
  if (row.kind === "operations" && !(await isInstallationAdmin({ personId: row.set_up_by }))) return null;
  return role;
}

/** The nightly fill (a job, after the rollup): every set-up whose person still may and whose Feed is still there. Takes no
 * actor: only the job secret reaches it. One that fails does not stop the others. Answers counts. */
export async function usageFillJob(now: Date = new Date()): Promise<{ filled: number; skipped: number }> {
  // Admins named by the server's settings can stop being named without any change in the database.
  await endOperationsExemptions();
  const rows = await allRows<Row>((a, b) => db().from("usage_set_ups").select("*").not("feed_person_id", "is", null).order("workspace_id").order("kind").range(a, b));
  let filled = 0;
  let skipped = 0;
  for (const row of rows) {
    try {
      const role = await feedLive(row.workspace_id, row.feed_person_id!) ? await stillMay(row) : null;
      if (!role) { skipped++; continue; }
      await fill(row, role, now);
      filled++;
    } catch (e) {
      console.error(`Usage: the fill of one set-up failed (${row.kind})`, e);
      skipped++;
    }
  }
  return { filled, skipped };
}
