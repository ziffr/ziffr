// Offered Metrics in copies (GLOSSARY: Offered Metric, Offer, Snapshot, Snapshot Part, Deck; spec 0088 ticket 6, #1995, owner decision D5).
// Two kinds of thing hold a dashboard's Metrics, and they end an Offer differently:
//
//   - A SNAPSHOT (and so its Snapshot Parts, Release List copies and Workflow "Send Snapshot" copies) keeps the offered numbers it
//     took, sealed with the rest of its data, marked `includesOffered`. They are given again only to a person: a non-Guest member of
//     the Workspace the Snapshot belongs to (the target of the Offer), who was a member when the Offer ended where it ended. Never
//     to a Guest, an Access Key, a non-member or an outside link (View Link, Deck share, Snapshot link): the beyond-members switch
//     is ticket 7 and is always OFF here, so a copy that carries offered numbers is never given beyond members.
//     `openedFrozen` (snapshots.ts) cuts the offered numbers off every frozen copy it opens; only the two readers of a person
//     (`openSnapshot`, `shownForReader`) put them back, through `offeredKeptFor`. Every other reader gets none, by construction.
//   - A DECK is LIVE and holds no numbers: its slides read through `readOfferedMetrics` for a signed-in member each time, so a
//     slide of an offered Metric goes dark ("No longer available") when the Offer ends. A View Link of a Deck never lists
//     it (its owner would have to see the Metric as an own one); nothing here is called for them.
//
// Nothing here widens who sees an own Metric; it only decides about Metrics that are not the Workspace's own.
import { Forbidden, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { auditKeepDays } from "./audit-retention";
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { forOutsiders } from "./outsider-cut";
import { assertSeesMetricsOrOffered, notOwn, offeredTiles, type OfferedTile } from "./offered-dashboards";
import { readOfferedMetrics, type OfferAudience, type OfferedMetric } from "./offered-metrics";
import { dataAsOf } from "./snapshot-periods";
import type { CanvasData, Metric, Period, Point } from "./types";

/** What a person is told when a copy of a dashboard cannot be made because it shows a Metric offered by another Workspace. */
export const COPY_REFUSED = "This dashboard shows a Metric offered by another Workspace; copies of it are not available to you.";

/** Refuses, like `assertSeesMetrics`, a copy (Snapshot, Deck) of Metrics the actor does not see, and in addition accepts an id of a
 * live Offered Metric the actor reads as a non-Guest member of the target, never through an Access Key (`viaKey`: its copy would be
 * made for a program). Plain words when the refusal is about an offered Metric; the generic refusal otherwise. */
export async function assertSeesForCopy(actor: Actor, ids: number[], opts: { viaKey?: boolean } = {}): Promise<void> {
  if (!ids.length) return;
  const foreign = await notOwn(actor.workspaceId, ids);
  // A Guest and a key (D1) get the refusal any Metric they may not see gets: the Offer's existence is not told to them.
  const plain = opts.viaKey === true || actor.key !== undefined || actor.role === "guest";
  if (foreign.length && plain) throw new Forbidden();
  try {
    await assertSeesMetricsOrOffered(actor, ids);
  } catch (err) {
    // A non-Guest member of the target whose Offer is gone or off: the words say why.
    if (err instanceof Forbidden && foreign.length) throw new Forbidden(COPY_REFUSED);
    throw err;
  }
}

/** The offered Metrics a copy takes now, as `available` tiles of the actor as a member: what the live tile shows, without the
 * Owner's name (a copy keeps no person's name it does not need). Undefined when there is none. Cut at `end` (the period end) like own data. Called only after
 * `assertSeesForCopy`. */
export async function offeredToKeep(actor: Actor, ids: number[], end: string): Promise<Record<number, OfferedTile> | undefined> {
  const tiles = await offeredTiles(actor, ids, "member");
  // D5: the copy goes beyond members only if each Offer's switch is ON now, at copy time: a second read as `beyond` answers exactly that.
  const onNow = tiles ? await readOfferedMetrics(actor, Object.keys(tiles).map(Number), "beyond") : {};
  const kept: Record<number, OfferedTile> = {};
  for (const [id, tile] of Object.entries(tiles ?? {})) {
    if (tile.state !== "available") continue;
    // As for the Workspace's own data (`dataAsOf`): only the periods complete by the Snapshot's end, never a later value.
    const m = asMetric(tile.metric);
    const cut = dataAsOf({ metrics: [m], series: { [m.slug]: tile.metric.series }, breakdowns: { [m.id]: tile.metric.breakdowns } } as unknown as CanvasData, end);
    // A copy that may go beyond members (switch on) stores nothing meant for people inside only (finding 3): no description.
    const beyondNow = Boolean(onNow[Number(id)]);
    kept[Number(id)] = { state: "available", ...(beyondNow ? { beyond: true as const } : {}), metric: { ...(beyondNow ? { ...tile.metric, description: "" } : tile.metric), owner_name: null, series: cut.series[m.slug] ?? [], breakdowns: (cut.breakdowns?.[m.id] ?? {}) as OfferedMetric["breakdowns"] } };
  }
  return Object.keys(kept).length ? kept : undefined;
}

/** The role a person had in a Workspace at a moment, from the Audit Log's `member.role_changed` events (plain time, sealed details):
 * the last change before it names the role then; else the first change after it names the role before; else the role now, unless the
 * moment is older than the Audit Log is kept (an event may have been removed, so a doubt denies: a Guest). A change from or to Guest
 * is written with its event in one transaction (`setRole`, `set_member_role`), so no such event is missing inside the kept time. An unreadable log is a Guest. */
async function roleAt(ws: string, personId: string, at: number, now: string): Promise<string> {
  const found = await db().from("audit_events").select("id, at, details").eq("workspace_id", ws).eq("kind", "member.role_changed").eq("object_type", "person").eq("object_id", personId).order("at");
  if (found.error) return "guest";
  let opened: Array<{ at: string; details: unknown }>;
  try { opened = (await openRows("audit_events", ws, (found.data ?? []) as Array<Record<string, unknown>>)) as Array<{ at: string; details: unknown }>; } catch { return "guest"; }
  const changes = opened.map((e) => ({ t: Date.parse(String(e.at)), from: (e.details as { from?: unknown } | null)?.from, to: (e.details as { to?: unknown } | null)?.to })).filter((c) => Number.isFinite(c.t));
  const before = changes.filter((c) => c.t <= at).pop();
  if (before) return typeof before.to === "string" ? before.to : "guest";
  const after = changes.find((c) => c.t > at);
  if (after) return typeof after.from === "string" ? after.from : "guest";
  // No event: the role did not change since, unless retention removed the event. Older than the kept time, that cannot be told.
  if (at < Date.now() - (await auditKeepDays()) * 86_400_000) return "guest";
  return now;
}

/** The offered numbers of a copy that this reader is given (D5): `offered` is what the copy kept, as `openedFrozen` set it aside;
 * `copiedAt` is when the copy was made (always before the real end of an Offer that ended after it). Only a person, which the caller
 * says (`asPerson` in snapshots.ts; a key is never inferred from the actor, as `creatorOf` drops it), who is a non-Guest member of the
 * copy's Workspace now, while Offers are switched on. For an Offer served right now that is enough. For one not served (ended, or its
 * maker lost the right and nobody has opened the Offers list since, so no end was stamped) the person must have been a member, and
 * not a Guest, before the end: the end is taken as the EARLIER of the copy's time and the stamped end, which can only be earlier than
 * the real one, so a doubt denies. Anything else gets nothing, and the widget stays out. */
export async function offeredKeptFor(actor: Pick<Actor, "personId" | "workspaceId">, offered: Record<number, OfferedTile> | undefined, copiedAt: string): Promise<Record<number, OfferedTile> | undefined> {
  if (!offered || !(await offersAreOn())) return undefined;
  const ids = Object.keys(offered).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
  const copied = Date.parse(copiedAt);
  if (!ids.length || !Number.isFinite(copied)) return undefined;
  const mine = await db().from("memberships").select("role, created_at").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  const role = mine.data?.role as string | undefined;
  // A Guest of the Workspace is beyond members (D1): only what a copy made with the switch ON kept, and only while it is on.
  if (!mine.error && role === "guest") return keptBeyond(actor.workspaceId, actor.personId, offered);
  if (mine.error || !mine.data || !role || !["owner", "admin", "member"].includes(role)) return undefined;
  const joined = Date.parse(String(mine.data.created_at));
  if (!Number.isFinite(joined)) return undefined;
  // Served now: read as a person in the target, exactly as a live tile is (`member`; a key or Guest would get nothing).
  const served = await readOfferedMetrics(actor as Actor, ids, "member");
  const offers = await db().from("offers").select("metric_id, withdrawn_at, created_at").eq("target_workspace_id", actor.workspaceId).in("metric_id", ids);
  if (offers.error) return undefined;
  const out: Record<number, OfferedTile> = {};
  for (const id of ids) {
    if (offered[id]?.state !== "available") continue;
    let could = Boolean(served[id]);
    if (!could) {
      // Only an Offer that could have served the copy: one made after the copy was taken did not.
      const ofThis = (offers.data ?? []).filter((o) => o.metric_id === id && Date.parse(String(o.created_at)) <= copied);
      for (const o of ofThis) {
        const stamped = o.withdrawn_at === null ? Infinity : Date.parse(String(o.withdrawn_at));
        // One that ended before the copy was taken did not serve it (a stamp is never earlier than the real end).
        if (stamped < copied) continue;
        const end = Math.min(copied, stamped);
        if (!Number.isFinite(end) || joined > end) continue;
        if (await roleAt(actor.workspaceId, actor.personId, end, role) !== "guest") { could = true; break; }
      }
    }
    if (could) out[id] = offered[id];
  }
  return Object.keys(out).length ? out : undefined;
}

/** A Metric as a deck slide draws it, from what an Offer carries: one id (the Metric's own in its source, so never one of this
 * Workspace's) and a slug no Workspace can have. */
function asMetric(o: OfferedMetric): Metric {
  return {
    id: o.id, slug: `offered-${o.id}`, owner_id: "", formula: null, from_catalog_id: null, created_at: "",
    name: o.name, description: o.description, aggregation: "none", unit: o.unit, unit_position: o.unit_position, format: o.format, decimals: o.decimals,
    period: o.period as Period, submission_rule: "overwrite", polarity: o.polarity, target_min: o.target_min, target_max: o.target_max, sources: [], attainment_method: null,
  };
}

/** What a made deck's slides read of the Offered Metrics they list, for a person as a member, live: Metrics and series to draw,
 * and the ids no longer available (the slide goes dark: a count, nothing of the Metric). Null when Offers are off or none is listed. */
export async function offeredForDeck(actor: Actor, listed: ReadonlySet<number>, audience: OfferAudience = "member"): Promise<{ metrics: Metric[]; series: Record<string, Point[]>; breakdowns: Record<number, OfferedMetric["breakdowns"]>; tiles: Record<number, OfferedTile>; gone: Set<number> } | null> {
  const tiles = await offeredTiles(actor, [...listed], audience);
  if (!tiles) return null;
  const metrics: Metric[] = []; const series: Record<string, Point[]> = {}; const breakdowns: Record<number, OfferedMetric["breakdowns"]> = {}; const gone = new Set<number>();
  for (const [key, tile] of Object.entries(tiles)) {
    const id = Number(key);
    if (tile.state === "available") { const m = asMetric(tile.metric); metrics.push(m); series[m.slug] = tile.metric.series; breakdowns[id] = tile.metric.breakdowns; }
    else if (tile.state === "no_longer_available") gone.add(id);
  }
  return { metrics, series, breakdowns, tiles, gone };
}

/** The tiles a COPY kept that may go beyond members now (spec 0088 D5, D6): only a tile marked `beyond` (the switch was on when the
 * copy was made), and only while the Offer still stands with its switch on, read live as `beyond` for `personId`, a person of the
 * copy's Workspace (the reader for a Guest, the link's maker for a link). The copy's stored values are given, never a fresh read. */
export async function keptBeyond(workspaceId: string, personId: string, offered: Record<number, OfferedTile> | undefined): Promise<Record<number, OfferedTile> | undefined> {
  if (!offered || !(await offersAreOn())) return undefined;
  const ids = Object.entries(offered).filter(([, t]) => t.state === "available" && t.beyond === true).map(([id]) => Number(id)).filter((n) => Number.isSafeInteger(n) && n > 0);
  if (!ids.length) return undefined;
  const live = await readOfferedMetrics({ personId, workspaceId, role: "member" }, ids, "beyond");
  const out: Record<number, OfferedTile> = {};
  for (const id of ids) if (live[id]) out[id] = forOutsiders(offered[id]);
  return Object.keys(out).length ? out : undefined;
}
