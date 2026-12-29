// Offered Metrics on Dashboards and Widgets (GLOSSARY: Offered Metric, Offer, Widget, Dashboard; spec 0088 ticket 5, #1994):
// the FIRST place an offered number reaches a reader. Two things only, both behind the Installation gate `offersAreOn()`
// (off: nothing here reads or sends anything, and placing refuses an id that is not the Workspace's own, as before):
//
//   - `assertSeesMetricsOrOffered`: the twin of `assertSeesMetrics` used ONLY where a Widget is placed or changed (dashboards.ts).
//     The original is not widened. Own Metrics go through it unchanged; an id that is no Metric of the actor's Workspace must be
//     a live Offered Metric the actor may read as a `member` (not a Guest, not a key), or the whole request is refused.
//   - `offeredTiles`: the `offered` block of a Dashboard's data, keyed by the Metric's id in its SOURCE and never merged into
//     `metrics` and `series` (slugs repeat across Workspaces). A tile reads "Not available" (a Guest, a key, a call made on
//     someone's behalf: nothing named) or "No longer available" (a member of the target whose Widget still holds an id the
//     Offer no longer serves: D3, the Offer ended, the target stopped accepting). Nothing of the source's formula, inputs or
//     slugs is in it: `readOfferedMetrics` cuts to what an Offer carries.
//
// Every caller that builds a dashboard as SOMEONE ELSE (View Links of every kind, Deck shares, Snapshot links, anything built as
// the dashboard's owner, Access Key, API, MCP) must say audience `beyond`. None of them calls this file in this ticket, so no
// offered value reaches them; the switch is ticket 7. `offered-dashboards.guard.test.ts` lists who may call it.
import { Forbidden, Refused, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { readOfferedMetrics, MAX_OFFERED_METRICS, type OfferAudience, type OfferedMetric } from "./offered-metrics";
import { MAX_OFFERED_PER_DASHBOARD, MAX_OFFERED_PER_WIDGET, OFFERED_WINDOW, OFFERED_WORDS } from "./offered-limits";
import { assertSeesMetrics } from "./sharing";
import type { WidgetSettings } from "./types";
import { widgetMetricIds } from "./widget-metrics";

/** One tile of an Offered Metric as a Dashboard draws it. Words on screen: "Not available", "No longer available". */
export type OfferedTile =
  // `beyond` is set only on a tile a COPY kept (spec 0088 D5): the Offer's switch was on when the copy was made. Never on a live tile.
  // `page` is set only on a live tile read as `member` by a person for themselves: it alone may link to the Offered Metric's page.
  | { state: "available"; metric: OfferedMetric; beyond?: true; page?: true }
  | { state: "not_available" }
  | { state: "no_longer_available" }
  // More Offered Metrics than the Dashboard or Deck may hold (spec 0100 decision 6): none is read, and the tile says so.
  | { state: "too_many" };

const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const READ_FAILED = "Offered Metrics could not be read. Try again in a moment.";

/** The ids (whole numbers) that are no Metric of this Workspace, as stored (hidden own Metrics count as own: they never take
 * the offered path). A malformed id is not among them, so the strict check refuses it. */
export async function notOwn(ws: string, ids: number[]): Promise<number[]> {
  const candidates = [...new Set(ids.filter(isId))];
  if (!candidates.length) return [];
  const { data, error } = await db().from("metrics").select("id").eq("workspace_id", ws).in("id", candidates);
  if (error) throw new Error(READ_FAILED);
  const own = new Set((data ?? []).map((m) => m.id as number));
  return candidates.filter((id) => !own.has(id));
}

/** Refuses Metrics the actor does not see, like `assertSeesMetrics`, and in addition accepts an id of a live Offered Metric
 * the actor reads as a `member` of the target. Used only to place or change a Widget (the caller has checked edit rights on the
 * Dashboard first, D2). With Offers switched off it is `assertSeesMetrics`. Fails closed: a Guest, a key, a withdrawn or
 * never-made Offer, a stale id: Forbidden, naming nothing. */
export async function assertSeesMetricsOrOffered(actor: Actor, ids: number[]): Promise<void> {
  if (!ids.length) return;
  if (!(await offersAreOn())) return assertSeesMetrics(actor, ids);
  const foreign = await notOwn(actor.workspaceId, ids);
  await assertSeesMetrics(actor, ids.filter((id) => !foreign.includes(id)));
  if (!foreign.length) return;
  if (actor.key !== undefined || actor.viaKey || actor.role === "guest") throw new Forbidden();
  const read = await readOfferedMetrics(actor, foreign, "member");
  if (!foreign.every((id) => read[id])) throw new Forbidden();
}

/** The `offered` block for the ids a Dashboard's Widgets name: undefined when Offers are off or none of the ids is foreign (so
 * nothing extra is read or sent). `audience` is `member` only for a person looking at their own screen in the target; every call
 * made on someone's behalf says `beyond` and gets no value unless the Offer's switch is on. Sent to a browser: only what an
 * Offer carries (`OfferedMetric`), keyed by the source's id, nothing else of the source. */
export async function offeredTiles(actor: Actor, widgetIds: number[], audience: OfferAudience, limit: number = MAX_OFFERED_PER_DASHBOARD): Promise<Record<number, OfferedTile> | undefined> {
  if (!(await offersAreOn())) return undefined;
  const foreign = await notOwn(actor.workspaceId, widgetIds);
  if (!foreign.length) return undefined;
  // Checked on every read, not only when placing: what is stored is never trusted to be within the limit. Nothing is read.
  const person = actor.key === undefined && actor.role !== "guest";
  // Only a member looking on their own is told why; everyone else gets the one wording, so nobody outside learns that Offers exist.
  if (foreign.length > limit) return Object.fromEntries(foreign.map((id) => [id, (audience === "member" && person ? { state: "too_many" } : { state: "not_available" }) as OfferedTile]));
  const tiles: Record<number, OfferedTile> = {};
  for (let i = 0; i < foreign.length; i += MAX_OFFERED_METRICS) {
    const chunk = foreign.slice(i, i + MAX_OFFERED_METRICS);
    const read = await readOfferedMetrics(actor, chunk, audience);
    for (const id of chunk) {
      const metric = read[id];
      // One wording for everyone who never sees it; "No longer available" only for a member of the target looking on their own.
      tiles[id] = metric ? { state: "available", metric: { ...metric, series: metric.series.slice(-OFFERED_WINDOW) }, ...(audience === "member" && person && actor.viaKey === undefined ? { page: true as const } : {}) } : audience === "member" && person ? { state: "no_longer_available" } : { state: "not_available" };
    }
  }
  return tiles;
}

/** Refuses, in words, a Widget that cannot hold the Offered Metrics it names (spec 0100 decisions 4 and 6): more than MAX_OFFERED_PER_WIDGET in one Widget, or more than MAX_OFFERED_PER_DASHBOARD distinct ones on the Dashboard. Used only
 * where a Widget is placed or changed, after `assertSeesMetricsOrOffered`; reads the Widgets' Metric lists as stored (the read
 * applies the limit again, with the settings). Nothing is said about which Metric or Workspace. */
export async function assertOfferedFit(actor: Actor, ids: number[], dashboardId: number | null, exceptWidget?: number): Promise<void> {
  if (!(await offersAreOn())) return;
  const foreign = await notOwn(actor.workspaceId, ids);
  if (!foreign.length) return;
  if (foreign.length > MAX_OFFERED_PER_WIDGET) throw new Refused(OFFERED_WORDS.perWidget);
  if (dashboardId === null) return;
  const { data, error } = await db().from("widgets").select("id, metric_ids, settings").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error(READ_FAILED);
  const others = (data ?? []).filter((w) => w.id !== exceptWidget).flatMap((w) => widgetMetricIds(Array.isArray(w.metric_ids) ? (w.metric_ids as number[]) : [], w.settings as WidgetSettings | undefined));
  const distinct = new Set([...foreign, ...(await notOwn(actor.workspaceId, others))]);
  if (distinct.size > MAX_OFFERED_PER_DASHBOARD) throw new Refused(OFFERED_WORDS.perDashboard);
}
