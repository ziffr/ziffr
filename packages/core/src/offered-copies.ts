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
import { db } from "./db";
import { assertSeesMetricsOrOffered, notOwn, offeredTiles, type OfferedTile } from "./offered-dashboards";
import type { OfferedMetric } from "./offered-metrics";
import type { Metric, Period, Point } from "./types";

/** What a person is told when a copy of a dashboard cannot be made because it shows a Metric offered by another Workspace. */
export const COPY_REFUSED = "This dashboard shows a Metric offered by another Workspace; copies of it are not available to you.";

/** Refuses, like `assertSeesMetrics`, a copy (Snapshot, Deck) of Metrics the actor does not see, and in addition accepts an id of a
 * live Offered Metric the actor reads as a non-Guest member of the target, never through an Access Key (`viaKey`: its copy would be
 * made for a program). Plain words when the refusal is about an offered Metric; the generic refusal otherwise. */
export async function assertSeesForCopy(actor: Actor, ids: number[], opts: { viaKey?: boolean } = {}): Promise<void> {
  if (!ids.length) return;
  const foreign = await notOwn(actor.workspaceId, ids);
  if (foreign.length && opts.viaKey) throw new Forbidden(COPY_REFUSED);
  try {
    await assertSeesMetricsOrOffered(actor, ids);
  } catch (err) {
    // Offers off or not served: an id that is no Metric of this Workspace is refused, and the words say why.
    if (err instanceof Forbidden && foreign.length) throw new Forbidden(COPY_REFUSED);
    throw err;
  }
}

/** The offered Metrics a copy takes now, as `available` tiles of the actor as a member: what the live tile shows, without the
 * Owner's name (a copy keeps no person's name it does not need). Undefined when there is none. Called only after
 * `assertSeesForCopy`. */
export async function offeredToKeep(actor: Actor, ids: number[]): Promise<Record<number, OfferedTile> | undefined> {
  const tiles = await offeredTiles(actor, ids, "member");
  const kept: Record<number, OfferedTile> = {};
  for (const [id, tile] of Object.entries(tiles ?? {})) if (tile.state === "available") kept[Number(id)] = { state: "available", metric: { ...tile.metric, owner_name: null } };
  return Object.keys(kept).length ? kept : undefined;
}

/** The offered numbers of a copy that this reader is given (D5): `offered` is what the copy kept, as `openedFrozen` set it aside.
 * Only a person, which the caller says (`asPerson` in snapshots.ts; a key is never inferred from the actor, as `creatorOf` drops it), who is a non-Guest member of the copy's Workspace now, while Offers are switched on, and for
 * an Offer that ended only one who was already a member when it ended. Anything else gets nothing, and the widget stays out. */
export async function offeredKeptFor(actor: Pick<Actor, "personId" | "workspaceId">, offered: Record<number, OfferedTile> | undefined): Promise<Record<number, OfferedTile> | undefined> {
  if (!offered || !(await offersAreOn())) return undefined;
  const ids = Object.keys(offered).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
  if (!ids.length) return undefined;
  const mine = await db().from("memberships").select("role, created_at").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  if (mine.error || !mine.data || !["owner", "admin", "member"].includes(mine.data.role as string)) return undefined;
  const joined = Date.parse(String(mine.data.created_at));
  const offers = await db().from("offers").select("metric_id, withdrawn_at").eq("target_workspace_id", actor.workspaceId).in("metric_id", ids);
  if (offers.error) return undefined;
  const out: Record<number, OfferedTile> = {};
  for (const id of ids) {
    const ofThis = (offers.data ?? []).filter((o) => o.metric_id === id);
    // An Offer that is live, or one that ended after this person was a member: they could open the copy then (D5).
    const could = ofThis.some((o) => o.withdrawn_at === null || (Number.isFinite(joined) && joined <= Date.parse(String(o.withdrawn_at))));
    if (could && offered[id]?.state === "available") out[id] = offered[id];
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
export async function offeredForDeck(actor: Actor, listed: ReadonlySet<number>): Promise<{ metrics: Metric[]; series: Record<string, Point[]>; breakdowns: Record<number, OfferedMetric["breakdowns"]>; tiles: Record<number, OfferedTile>; gone: Set<number> } | null> {
  const tiles = await offeredTiles(actor, [...listed], "member");
  if (!tiles) return null;
  const metrics: Metric[] = []; const series: Record<string, Point[]> = {}; const breakdowns: Record<number, OfferedMetric["breakdowns"]> = {}; const gone = new Set<number>();
  for (const [key, tile] of Object.entries(tiles)) {
    const id = Number(key);
    if (tile.state === "available") { const m = asMetric(tile.metric); metrics.push(m); series[m.slug] = tile.metric.series; breakdowns[id] = tile.metric.breakdowns; }
    else if (tile.state === "no_longer_available") gone.add(id);
  }
  return { metrics, series, breakdowns, tiles, gone };
}
