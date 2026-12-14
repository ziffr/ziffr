// One button for the usage Starter Kits (#2348; GLOSSARY: Usage Feed, Installation Admin, Starter Kit): "Set up Ziffr
// operations" and "Set up Workspace usage" make a Feed without a key, set the kit's Metrics and dashboard up with it, and
// fill them from the totals Ziffr already counts, at once and then each night. No program and no Access Key is involved.
//
// Who sees what: the Metrics and the dashboard are the setting-up person's alone until they share them, and nothing is sent
// to anyone. Operations figures are the Installation's totals with the small-number rule of the Usage endpoint; Workspace
// figures are what that person sees of their own Workspace, with the same rule. Each night the rights of that person are
// checked again, and without them nothing is filled. Deleting the Feed switches the filling off.
import { DEMO_WORKSPACE_ID } from "./team";
import { refuseInDemo } from "./demo";
import { Forbidden, type Actor, type WorkspaceRoleName } from "./actor";
import { usageFiguresSeenBy } from "./api-usage";
import { db } from "./db";
import { createFeed, deleteFeed, submitFeedObservations, type FeedItem } from "./feeds";
import { installIncludedPack, listIncludedPacks } from "./included-packs";
import { assertInstallationAdmin, isInstallationAdmin, type InstallationActor } from "./installation-admins";
import { storedUsageDays } from "./installation-usage";
import { assertNotMadeUp } from "./made-up-person";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { trialEnded } from "./trials";
import { personBlockedIn } from "./user-block";
import { allRows } from "./workspace-data";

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

/** What a page shows for one button: the dashboard when it is set up and filling, else nothing yet. */
export type UsageCard = { kind: UsageKind; workspaceName: string; done: { dashboardId: number | null; lastFilledOn: string | null } | null };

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

/** The buttons this person has in this Workspace, with whether each is set up; empty for anyone who has none. */
export async function usageSetUpCards(actor: Actor): Promise<UsageCard[]> {
  if (keyed(actor) || actor.workspaceId === DEMO_WORKSPACE_ID || !manages(actor.role)) return [];
  const kinds: UsageKind[] = (await isInstallationAdmin(actor)) ? ["operations", "workspace"] : ["workspace"];
  const { data: ws } = await db().from("workspaces").select("name, practice_for, showcase_id").eq("id", actor.workspaceId).maybeSingle();
  if (!ws || ws.practice_for || ws.showcase_id) return [];
  return Promise.all(kinds.map(async (kind) => {
    const row = await rowOf(actor.workspaceId, kind);
    // A dashboard is named only to the person it was set up for; others are told only that it exists.
    const live = row?.feed_person_id ? await feedLive(actor.workspaceId, row.feed_person_id) : false;
    const mine = row?.set_up_by === actor.personId;
    return { kind, workspaceName: String(ws.name), done: live ? { dashboardId: mine ? row!.dashboard_id : null, lastFilledOn: row!.last_filled_on } : null };
  }));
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
    const made = await setUpFromPack(actor, installId, { metrics: options.entries.map((e) => e.key), feed: feedId, dashboard: { key: kit.dashboard } });
    const figures = Object.fromEntries(made.metrics.map((m) => [String(m.id), m.key.replace(/-/g, "_")]));
    await keepIn(ws, kind, feedId, made.metrics.map((m) => m.id));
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
  const ws = row.workspace_id;
  const feedId = row.feed_person_id!;
  const day = (back: number) => new Date(now.getTime() - back * DAY).toISOString().slice(0, 10);
  const from = day(USAGE_FILL_DAYS);
  const to = day(1);
  const ids = Object.keys(row.figures).map(Number).filter(Number.isInteger);
  if (!ids.length) return 0;
  const { data: found, error } = await db().from("metrics").select("id, slug, owner_id").eq("workspace_id", ws).in("id", ids);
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
