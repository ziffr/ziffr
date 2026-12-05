// Offered Metrics on the Analysis Canvas (GLOSSARY: Analysis Canvas, Offer, Offered Metric, Takeaway; spec 0088 ticket 9, #1998).
// Behind the Installation gate `offersAreOn()` (off: no row is read, written or shown, and a person's own canvas is as it was).
//
//   - ITS OWN ROW STORE. `analysis_canvas` rows land in the Metric's Workspace (a trigger), so a canvas of the TARGET holding a
//     SOURCE Metric lives in `offered_canvas` instead, in the target, and the database refuses a row without a live Offer
//     (20270427100000_offered_canvas.sql). A row holds no number: values are read live, as audience `member`, through the one
//     offered read function, so nothing of the source is ever copied into the target as plain data.
//   - THE ROW FOLLOWS ITS OFFER. A row names the Offer it was made under. While that Offer is not live the read gives nothing and the
//     canvas says "No longer available". Withdrawal of the Offer and the target stopping Offers are FINAL: a new Offer of the same
//     Metric does not revive the row, the person adds the Metric again (the dead row is replaced). Archiving the Metric and the
//     maker's lost sight of it only SKIP the row (ticket 8's "skip" class): if the cause passes before the sweep withdraws the Offer,
//     the same Offer serves the row again.
//   - ONLY A PERSON FOR THEMSELVES. A non-Guest member of the target who sees the offered number. A Guest, an Access Key, a Feed or
//     a call made on someone's behalf is refused with `Forbidden` (naming nothing). "No longer available" is said only for a row
//     that is the person's own; anyone else gets the same words as for a Metric that never existed.
//   - A Takeaway is computed on every call from what the read function gives; no Takeaway text is stored anywhere (no table keeps
//     one), so there is no copy that could outlive the Offer.
import { Forbidden, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { MAX_OFFERED_METRICS, readOfferedMetrics, type OfferedMetric } from "./offered-metrics";
import type { BreakdownRow, Metric, Point } from "./types";

/** The words for an offered Metric on the canvas that is no longer served. */
export const NO_LONGER_AVAILABLE = "No longer available";

const READ_FAILED = "The canvas could not be read. Try again in a moment.";
const NOT_CHANGED = "The canvas could not be changed.";
type StoredRow = { metric_id: number; position: number; explains: boolean; offer_id: string };

/** A person for themselves: not a key, not a Guest. */
const forThemselves = (actor: Actor) => actor.key === undefined && actor.role !== "guest";

/** The actor's offered canvas rows in order, as stored (live or not). Empty while Offers are off or for anyone but a non-Guest person. */
export async function offeredCanvasRows(actor: Actor): Promise<StoredRow[]> {
  if (!forThemselves(actor) || !(await offersAreOn())) return [];
  const { data, error } = await db().from("offered_canvas").select("metric_id, position, explains, offer_id").eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).order("position");
  if (error) throw new Error(READ_FAILED);
  return (data ?? []) as StoredRow[];
}

/** The id of the live Offer to this Workspace of each of these Metrics. */
async function liveOffers(ws: string, ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const { data, error } = await db().from("offers").select("id, metric_id").eq("target_workspace_id", ws).in("metric_id", ids).is("withdrawn_at", null);
  if (error) throw new Error(READ_FAILED);
  return new Map((data ?? []).map((o) => [o.metric_id as number, o.id as string]));
}

/** Which of the ids are on the actor's canvas under an Offer that is no longer the live one (never read again until added anew). */
async function deadIds(actor: Actor, ids: number[]): Promise<Set<number>> {
  const rows = (await offeredCanvasRows(actor)).filter((r) => ids.includes(r.metric_id));
  if (!rows.length) return new Set();
  const live = await liveOffers(actor.workspaceId, rows.map((r) => r.metric_id));
  return new Set(rows.filter((r) => live.get(r.metric_id) !== r.offer_id).map((r) => r.metric_id));
}

/** Refuses (Forbidden, naming nothing) unless the actor is a person for themselves who reads every one of these as an Offered Metric of their Workspace. */
export async function assertOfferedForCanvas(actor: Actor, ids: number[]): Promise<void> {
  if (!ids.length) return;
  if (!forThemselves(actor) || !(await offersAreOn())) throw new Forbidden();
  const read = await readOfferedMetrics(actor, ids, "member");
  if (!ids.every((id) => read[id])) throw new Forbidden();
}

/** Puts offered Metrics on the actor's canvas. `add` keeps rows that hold and replaces dead ones (the person opens them again); `set`
 * replaces every offered row of the person. Each id must be readable now as `member` (checked here, and again by the database). */
export async function writeOfferedCanvas(actor: Actor, items: { id: number; position: number; explains: boolean }[], mode: "add" | "set"): Promise<void> {
  await assertOfferedForCanvas(actor, items.map((i) => i.id));
  const ws = actor.workspaceId;
  if (mode === "set") await clearOfferedCanvas(actor);
  else {
    const dead = [...(await deadIds(actor, items.map((i) => i.id)))];
    if (dead.length) {
      const { error } = await db().from("offered_canvas").delete().eq("user_id", actor.personId).eq("workspace_id", ws).in("metric_id", dead);
      if (error) throw new Error(NOT_CHANGED);
    }
  }
  if (!items.length) return;
  const have = new Set((mode === "set" ? [] : await offeredCanvasRows(actor)).map((r) => r.metric_id));
  const rows = items.filter((i) => !have.has(i.id)).map((i) => ({ user_id: actor.personId, workspace_id: ws, metric_id: i.id, position: i.position, explains: i.explains }));
  if (!rows.length) return;
  const { error } = await db().from("offered_canvas").insert(rows);
  if (error) throw new Error(NOT_CHANGED);
}

/** Takes these offered Metrics off the actor's canvas (live or ended); not gated, a person may always clear their own rows. */
export async function removeOfferedFromCanvas(actor: Actor, ids: number[]): Promise<void> {
  if (!ids.length) return;
  const { error } = await db().from("offered_canvas").delete().eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).in("metric_id", ids);
  if (error) throw new Error(NOT_CHANGED);
}

/** Takes every offered Metric off the actor's canvas. */
export async function clearOfferedCanvas(actor: Actor): Promise<void> {
  const { error } = await db().from("offered_canvas").delete().eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error(NOT_CHANGED);
}

/** Moves the mark "the one to explain" among the actor's offered rows: clears it, and sets it on `id` when that is an offered one. */
export async function markOfferedExplained(actor: Actor, id: number | null): Promise<void> {
  const cleared = await db().from("offered_canvas").update({ explains: false }).eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).eq("explains", true);
  if (cleared.error) throw new Error(NOT_CHANGED);
  if (id === null) return;
  const set = await db().from("offered_canvas").update({ explains: true }).eq("user_id", actor.personId).eq("workspace_id", actor.workspaceId).eq("metric_id", id);
  if (set.error) throw new Error(NOT_CHANGED);
}

/** One offered Metric on the actor's canvas as the page draws it: its words, or "ended" (No longer available) with no name. */
export type OfferedOnCanvas = { id: number; explains: boolean } & ({ state: "available"; name: string; source: string } | { state: "ended" });

/** What the Analyze page draws of the offered Metrics: those on the canvas and those the person may add. */
export type OfferedCanvasView = { onCanvas: OfferedOnCanvas[]; addable: { id: number; name: string; source: string }[] };

/** The offered part of the Analyze page. Names only what `member` reads; empty while Offers are off or for anyone but a person for themselves. */
export async function offeredCanvasView(actor: Actor): Promise<OfferedCanvasView> {
  if (!forThemselves(actor) || !(await offersAreOn())) return { onCanvas: [], addable: [] };
  const rows = await offeredCanvasRows(actor);
  const { data, error } = await db().from("offers").select("id, metric_id").eq("target_workspace_id", actor.workspaceId).is("withdrawn_at", null).limit(MAX_OFFERED_METRICS);
  if (error) throw new Error(READ_FAILED);
  const live = new Map((data ?? []).map((o) => [o.metric_id as number, o.id as string]));
  const ids = [...new Set([...rows.map((r) => r.metric_id), ...live.keys()])].slice(0, MAX_OFFERED_METRICS);
  const read = await readOfferedMetrics(actor, ids, "member");
  const onCanvas = rows.map((r): OfferedOnCanvas => {
    const m = live.get(r.metric_id) === r.offer_id ? read[r.metric_id] : null;
    return m ? { id: r.metric_id, explains: r.explains, state: "available", name: m.name, source: m.source_workspace_name } : { id: r.metric_id, explains: r.explains, state: "ended" };
  });
  const on = new Set(rows.map((r) => r.metric_id));
  const addable = ids.flatMap((id) => (!on.has(id) && read[id] ? [{ id, name: read[id]!.name, source: read[id]!.source_workspace_name }] : []));
  return { onCanvas, addable };
}

/** An Offered Metric as the picker's world holds it: a Metric with a slug no Metric of the target can have (`offered:<id>`; slugs
 * hold only letters, digits and dashes), no formula and nothing of the source but what an Offer carries. */
function asMetric(o: OfferedMetric, ws: string): Metric {
  return {
    id: o.id, slug: `offered:${o.id}`, name: o.name, description: o.description, unit: o.unit, unit_position: o.unit_position, format: o.format, decimals: o.decimals,
    period: o.period, polarity: o.polarity, target_min: o.target_min, target_max: o.target_max,
    // The Offer does not carry how the source adds up finer values; the values arrive at the Metric's own period.
    aggregation: "last", submission_rule: "overwrite", sources: [], attainment_method: null,
    owner_id: "", formula: null, from_catalog_id: null, created_at: "", workspace_id: ws,
  } as Metric;
}

/** The offered Metrics among `ids` that this actor may use in an Analysis, ready for the picker's world: the Metric, its values and
 * Breakdowns. Empty while Offers are off, for a Guest, a key or anyone but a person for themselves, and for a Metric the person never
 * sees or whose Offer ended or was replaced after they put it on the canvas. */
export async function offeredForPicker(actor: Actor, ids: number[]): Promise<{ metrics: Metric[]; series: Record<string, Point[]>; breakdowns: Record<number, Record<string, BreakdownRow[]>> }> {
  const out = { metrics: [] as Metric[], series: {} as Record<string, Point[]>, breakdowns: {} as Record<number, Record<string, BreakdownRow[]>> };
  if (!ids.length || !forThemselves(actor) || !(await offersAreOn())) return out;
  const dead = await deadIds(actor, ids);
  const wanted = ids.filter((id) => !dead.has(id));
  if (!wanted.length) return out;
  const read = await readOfferedMetrics(actor, wanted, "member");
  for (const id of wanted) {
    const o = read[id];
    if (!o) continue;
    const m = asMetric(o, actor.workspaceId);
    out.metrics.push(m);
    out.series[m.slug] = o.series;
    out.breakdowns[id] = o.breakdowns;
  }
  return out;
}

/** Of these ids, the ones the actor has on their own canvas as offered rows: the only ones the picker may answer "No longer available" for. */
export async function offeredOnMyCanvas(actor: Actor, ids: number[]): Promise<Set<number>> {
  const rows = await offeredCanvasRows(actor);
  return new Set(rows.map((r) => r.metric_id).filter((id) => ids.includes(id)));
}
