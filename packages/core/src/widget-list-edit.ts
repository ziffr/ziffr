// Changing the Metrics of one Widget (GLOSSARY: Widget, Metric, Metric Set, Dashboard): the tick list behind "Metrics…"
// in a Widget's menu. Only the Dashboard's owner and Editors.
// Security: the candidates are the Widget's Metrics and the Dashboard's Metric Set, both cut to what this person may
// see now; a Metric on the Widget they may not see is never listed, named or counted in the answer, and stays where it
// is on save. A pinned analysis with such a Metric is not offered at all. The write goes through `updateWidget`, with
// the same checks as any other change, including the consent asked before more people see a Metric (#2949).
import { visibleMetricIds } from "./access";
import { Forbidden, Refused, type Actor } from "./actor";
import { metricSet } from "./dashboard-metric-set";
import { editableWidget, updateWidget } from "./dashboards";
import { pickableRatings } from "./metric-row";
import { MANY_RATINGS_MAX, holdsManyRatings, holdsRating } from "./rating-widget-kinds";
import { readsAllRatings } from "./rating-widget-guard";
import { readRecipe, STANDING_ENTRY, type PinnedRecipe } from "./pinned-analysis";
import { suggestPeers } from "./standing-suggestion";
import type { Metric, Widget } from "./types";
import { widgetList, type WidgetList } from "./widget-list";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics } from "./workspace-data";

/** What one editor may tick for a Widget: the candidates, which are on, and the limits of what they may tick. */
export type WidgetMetricChoice = { question: string; min: number; max: number; ratings: boolean; metrics: { id: number; name: string }[]; ticked: number[] };

type Open = { widget: Widget; list: WidgetList; seen: Map<number, Metric>; recipe: PinnedRecipe | null; listed: number[]; allRatings: boolean };

const standingKind = (m: Metric) => JSON.stringify([m.unit, m.unit_position, m.format, m.polarity]);
/** Whether these can be ranked together: one kind, none a Target Metric, and none added here a total of the others. */
function rankable(chosen: Metric[], added: number[], all: Metric[]): boolean {
  if (chosen.some((m) => m.polarity === "target" || standingKind(m) !== standingKind(chosen[0]))) return false;
  const calculated = suggestPeers(chosen, all).calculated;
  return !added.some((id) => calculated.includes(id));
}

async function openList(actor: Actor, widgetId: number): Promise<Open> {
  const widget = await editableWidget(actor, widgetId);
  const base = widgetList(widget);
  if (widget.dashboard_id === null || !base) throw new Refused("This widget takes no list of Metrics.");
  // Many Ratings are drawn up to MANY_RATINGS_MAX (the guard refuses more), so the tick list holds no more either.
  const list = holdsManyRatings(widget.template) ? { ...base, max: Math.min(base.max, MANY_RATINGS_MAX) } : base;
  const all = await getMetrics(actor.workspaceId);
  const visible = await visibleMetricIds(actor.workspaceId, actor.personId, all);
  const seen = new Map(all.filter((m) => visible.has(m.id)).map((m) => [m.id, m]));
  const recipe = list.slot ? readRecipe(widget.settings?.analysis) : null;
  // An analysis is one question over all its Metrics: with one of them out of sight it is not this person's to change.
  if (recipe && !widgetMetricIds(widget.metric_ids ?? [], widget.settings).every((id) => seen.has(id))) throw new Refused("This widget holds numbers you cannot see, so you cannot change its list.");
  // An "all my Ratings" widget keeps no ids: it shows every Rating this person may see now, so those are what is ticked (never another person's).
  const allRatings = readsAllRatings(widget.template, widget.settings);
  const listed = allRatings ? pickableRatings([...seen.values()]).map((m) => m.id) : (recipe ? recipe.slots[list.slot!] : widget.metric_ids) ?? [];
  return { widget, list, seen, recipe, listed, allRatings };
}

/** The Metrics a person may add: the Metric Set's, minus those another Slot of the analysis holds, and those a ranking cannot take. */
async function candidates(actor: Actor, o: Open): Promise<number[]> {
  const on = o.listed.filter((id) => o.seen.has(id));
  const taken = new Set(o.recipe ? Object.entries(o.recipe.slots).flatMap(([slot, ids]) => (slot === o.list.slot ? [] : ids)) : []);
  // A widget of Ratings is offered Ratings only, any other widget no Rating (spec 0122: a Rating is a Step on a Scale, not a number on an axis).
  const ratings = holdsRating(o.widget.template);
  // Ratings are not kept in a Metric Set: such a widget is offered every Rating this person may see (the same list the Add widget chooser uses).
  const set = ratings ? pickableRatings([...o.seen.values()]).map((m) => m.id) : (await metricSet(actor, o.widget.dashboard_id!)).metrics.map((m) => m.id);
  const extra = set.filter((id) => o.seen.has(id) && (o.seen.get(id)!.kind === "rating") === ratings && !on.includes(id) && !taken.has(id)).filter((id) =>
    o.recipe?.entry !== STANDING_ENTRY || rankable([...on, id].map((i) => o.seen.get(i)!), [id], [...o.seen.values()]));
  return [...on, ...extra];
}

/** The tick list of a Widget for the Dashboard's owner and Editors. */
export async function widgetMetricChoice(actor: Actor, widgetId: number): Promise<WidgetMetricChoice> {
  const o = await openList(actor, widgetId);
  const ids = await candidates(actor, o);
  return {
    question: o.list.question, min: o.list.min, max: o.list.max, ratings: holdsRating(o.widget.template),
    metrics: ids.map((id) => ({ id, name: o.seen.get(id)!.name })),
    ticked: o.listed.filter((id) => o.seen.has(id)),
  };
}

/** Switches Metrics of one Widget on or off. What the person cannot see stays; asks first when someone would newly see one. */
export async function setWidgetMetrics(actor: Actor, widgetId: number, metricIds: unknown, opts: { confirmReveal?: boolean; expectedCount?: number } = {}): Promise<void> {
  if (!Array.isArray(metricIds) || metricIds.length > MOST_SENT || !metricIds.every((i) => Number.isSafeInteger(i) && i > 0)) throw new Forbidden();
  const o = await openList(actor, widgetId);
  const chosen = [...new Set(metricIds as number[])];
  const offered = new Set(await candidates(actor, o));
  if (!chosen.every((id) => offered.has(id))) throw new Forbidden();
  // Ticking all of them leaves an "all my Ratings" widget as it is; a subset pins it: the ticked Ratings, no longer "all".
  if (o.allRatings && chosen.length === o.listed.length && chosen.every((id) => o.listed.includes(id))) return;
  // Kept ones stay in place (also the unseen), new ones follow.
  const next = [...o.listed.filter((id) => !o.seen.has(id) || chosen.includes(id)), ...chosen.filter((id) => !o.listed.includes(id))];
  const { min, max } = o.list;
  if (!chosen.length || next.length < min) throw new Refused(`Tick at least ${min} ${min === 1 ? "Metric" : "Metrics"}.`);
  if (next.length > max) throw new Refused(`This widget takes at most ${max} Metrics.`);
  if (next.join() === o.listed.join()) return;
  const added = next.filter((id) => !o.listed.includes(id));
  if (o.recipe?.entry === STANDING_ENTRY && !rankable(next.map((id) => o.seen.get(id)!), added, [...o.seen.values()])) {
    throw new Refused("A ranking takes Metrics of one unit that are not totals of each other.");
  }
  const rest = { ...o.widget.settings }; delete rest.ratingSource;
  const patch = o.allRatings
    ? { settings: rest, metricIds: next }
    : o.recipe
    ? { settings: { ...o.widget.settings, analysis: { ...o.recipe, slots: { ...o.recipe.slots, [o.list.slot!]: next } } } }
    : { metricIds: next };
  await updateWidget(actor, o.widget.id, patch, { ...opts, keepUnseen: true });
}

/** The longest list taken from a browser. */
const MOST_SENT = 200;
