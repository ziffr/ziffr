// Home's "Key numbers" (spec 0080, ticket #1673; GLOSSARY: Home, Metric Owner, Widget, Share, Group): a few Metrics, each
// drawn by the same Widget a Dashboard draws. Home only chooses the View a Metric gets; it styles nothing of its own. They
// are the Metrics the person pinned (GLOSSARY: Pinned Metric); without a pin, the ones they are Metric Owner of, or, for
// someone who owns none, the most recently updated ones they may see. Security: every Metric comes out of `allSeriesFor`
// and is kept only when `visibleMetricIds` lets this person see it (Share, Group, Token, Stand-in, Guest rules as the
// Metrics list), so a Metric they may not see never shows by name, value, status or count; no count of Metrics is
// returned. The data is the Dashboard's own read (`getCanvasData`, which leaves out what this viewer may not get) cut down
// to the chosen Metrics. The Progress against target card for Ratings holds the first pinned weekly Rating and the next pinned Rating, both from the same sight-checked pins.
// Nothing comes from the browser.
import { allSeriesFor, getCanvasData, visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { formulaInputs } from "./formula";
import { controlFigures } from "./methods/control-chart";
import { isArchived } from "./metric-row";
import { MAX_HOME_CARDS, storedMetricPins } from "./pinned-metrics";
import type { CanvasData, Metric, Point, Widget } from "./types";

/** The most cards Home shows (pins.ts: two Ratings share one). */
const KEY_NUMBERS_MOST = MAX_HOME_CARDS;
/** How many of the newest recorded values are looked at to tell which Metrics were updated last. */
const RECENT_WINDOW = 1000;
/** The periods a line or usual-range card draws on Home (a Dashboard Widget's own default). */
const CARD_WINDOW = 12;

/** One card: the Dashboard Widget to draw for one Metric. */
export type KeyNumber = {
  name: string;
  /** The Metric's address, which the card links to. */
  slug: string;
  /** False before the first value. */
  hasValue: boolean;
  widget: Pick<Widget, "template" | "metric_ids" | "settings" | "title">;
};

/** Home's Key numbers: "pinned" are the person's pins, "mine" are Metrics the person owns, "recent" the most recently updated ones they may see. `data` is what the Widgets draw from. */
export type KeyNumbers = { heading: "pinned" | "mine" | "recent"; rows: KeyNumber[]; data: CanvasData };

/** The View that fits a Metric: a Rating's Goal tile, bars for values that add up, a gauge for a percentage with a Target, else
 * the control chart (the line with its usual range) where there are enough values for one, else the plain line. */
function viewOf(m: Metric, points: Point[], data: CanvasData): Widget["template"] {
  if (m.kind === "rating") return "goal";
  if (m.aggregation === "sum") return "bars";
  const targeted = m.target_min !== null || m.target_max !== null || !!data.targets[m.id]?.length;
  if ((m.unit ?? "").trim() === "%" && points.length && targeted) return "gauge";
  return controlFigures(m.name, points, m.period, { style: data.numberStyle, yearStart: data.yearStart }).ok ? "control" : "line";
}

/** The Dashboard's data for these Metrics only: definitions (with the inputs a formula names, which the Widgets check),
 * their series and targets, and the names (only the names, never an address) of their Owners. Everything a Dashboard also sends but no card draws is dropped. */
function only(data: CanvasData, ids: ReadonlySet<number>): CanvasData {
  const chosen = data.metrics.filter((m) => ids.has(m.id));
  // Whole references only: "cost" is not an input of a formula that reads {cost-per-order}.
  const read = new Set(chosen.flatMap((c) => (c.formula ? formulaInputs(c.formula) : [])));
  const metrics = data.metrics.filter((m) => ids.has(m.id) || read.has(m.slug));
  const pick = <T,>(of: Record<number, T> | undefined) => Object.fromEntries(Object.entries(of ?? {}).filter(([id]) => ids.has(Number(id)))) as Record<number, T>;
  const owners = new Set(chosen.map((m) => m.owner_id));
  return {
    ...data,
    metrics,
    people: data.people.filter((p) => owners.has(p.id)).map((p) => ({ id: p.id, name: p.name, role: "", color: "", slack_handle: "", email: "" })),
    breakdowns: pick(data.breakdowns), targets: pick(data.targets), projections: pick(data.projections), condensed: pick(data.condensed),
    ...(data.pending ? { pending: pick(data.pending) } : {}), ...(data.soFar ? { soFar: pick(data.soFar) } : {}), ...(data.locked ? { locked: pick(data.locked) } : {}),
    ...(data.goals ? { goals: pick(data.goals) } : {}),
    openActions: {}, submitters: {}, templates: [], designs: [], themes: [], groups: [],
  };
}

/** The Metrics ordered by when a value was last recorded, newest first; those not seen in the newest values come last, by name. */
export async function byRecency(ws: string, metrics: Metric[]): Promise<Metric[]> {
  if (!metrics.length) return [];
  const { data } = await db().from("observations").select("metric_id, created_at").eq("workspace_id", ws).in("metric_id", metrics.map((m) => m.id)).order("created_at", { ascending: false }).limit(RECENT_WINDOW);
  const last = new Map<number, string>();
  for (const o of data ?? []) if (!last.has(o.metric_id as number)) last.set(o.metric_id as number, String(o.created_at));
  return [...metrics].sort((a, b) => (last.get(b.id) ?? "").localeCompare(last.get(a.id) ?? "") || a.name.localeCompare(b.name));
}

/** The person's Key numbers: their pinned Metrics in pin order; else up to six Metrics in use that they own and may see,
 * newest update first; else the six most recently updated Metrics they may see. A Feed Key is nobody and has none. */
export async function keyNumbers(actor: Actor): Promise<KeyNumbers> {
  if ((actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
  const ws = actor.workspaceId;
  const pinned = actor.key ? [] : await storedMetricPins(actor);
  const { metrics } = await allSeriesFor(actor, { points: 30, ids: pinned });
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  const inUse = metrics.filter((m) => seen.has(m.id) && !isArchived(m));
  // Without a pin only numbers are picked; a Rating is a Key number when the person pinned it. A pinned Rating stays after a
  // plan lapse, as a Goal tile does (GLOSSARY: Rating); pinning one asks the plan (pinned-metrics.ts).
  const usable = inUse.filter((m) => m.kind !== "rating");
  // Pins are filtered through the same sight as everything else here, so a Metric no longer shared drops out. A Guest
  // or key without pins reads an empty list.
  const byId = new Map(inUse.map((m) => [m.id, m]));
  const pins = pinned.flatMap((id) => byId.get(id) ?? []);
  const mine = usable.filter((m) => m.owner_id === actor.personId);
  // Cards are counted, not pins: the first Rating checked in weekly and the next Rating share one card (below).
  const pool = pins.length ? pins : (await byRecency(ws, mine.length ? mine : usable)).slice(0, KEY_NUMBERS_MOST);
  const weekly = pool.find((m) => m.kind === "rating" && m.period === "week");
  const second = weekly ? pool.find((m) => m !== weekly && m.kind === "rating") : undefined;
  const chosen: Metric[] = [];
  let cards = 0;
  for (const m of pool) {
    if (m === second) { chosen.push(m); continue; }
    if (cards >= KEY_NUMBERS_MOST) continue;
    chosen.push(m);
    cards++;
  }
  // The next Rating rides on the weekly Rating's card; without that card (cut off by the limit) it has no place either.
  if (second && weekly && !chosen.includes(weekly)) chosen.splice(chosen.indexOf(second), 1);
  const ids = chosen.map((m) => m.id);
  const data = only(await getCanvasData(ws, actor.personId, { seriesOf: ids }), new Set(ids));
  // One Progress against target card: the first pinned Rating checked in weekly, with the next pinned Rating (its bar is
  // drawn there, not as a Goal tile). Further Ratings draw their Goal tile. Both ids are in `data` and were sight-checked.
  const shared = second && chosen.includes(second) ? second : undefined;
  const rows = chosen.filter((m) => m !== shared).map((m): KeyNumber => {
    const points = data.series[m.slug] ?? [];
    if (m === weekly) {
      const both = shared ? [m.id, shared.id] : [m.id];
      return { name: m.name, slug: m.slug, hasValue: both.some((id) => (data.series[chosen.find((c) => c.id === id)!.slug] ?? []).length > 0), widget: { template: "progress", metric_ids: both, settings: {}, title: "Progress against target" } };
    }
    const template = viewOf(m, points, data);
    // A line shows the last CARD_WINDOW periods through its own window setting; the usual-range chart has none, so it gets only those periods.
    if (template === "control") data.series[m.slug] = points.slice(-CARD_WINDOW);
    return { name: m.name, slug: m.slug, hasValue: points.length > 0, widget: { template, metric_ids: [m.id], settings: template === "line" ? { window: CARD_WINDOW } : {}, title: m.name } };
  });
  return { heading: pins.length ? "pinned" : mine.length ? "mine" : "recent", rows, data };
}
