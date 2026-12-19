// Rating (GLOSSARY: Rating, Widget, Goal tile; spec 0122): a Rating is placed in no Widget but the Goal tile, because every other
// View would draw its Steps as raw numbers on an axis. The Goal tile is the ONE kind that holds a Rating (RATING_WIDGET_KINDS), and
// it holds nothing else: one Rating, on a paid plan. ONE check, called by every writer of a link from a widget (or a
// slide, a template fill) to a Metric: the Dashboard, the Deck and the template writers, the API and MCP (which reach the same
// functions), an import and a restore. It looks at the Workspace's own Metrics by id, so an Offered Metric (never a Rating) passes.
// Only the ids of Metrics in this Workspace are read; nothing of a Metric goes back but the plain words.
import { widgetMetricIds } from "./widget-metrics";
import { MANY_RATINGS_MAX, RATING_WIDGET_KINDS, holdsManyRatings, holdsRating, namesPeople } from "./rating-widget-kinds";
import { Refused } from "./actor";
import { readsAllSeen } from "./what-changed-rank";
import { db } from "./db";

/** What a person is told when a Rating is put into a widget, a slide or a template. */
export const RATING_NOT_ON_A_WIDGET = "A Rating shows on its own page, or on a Goal tile. Add it as a Goal tile.";
/** What a person is told when a Goal tile is given anything but one Rating. */
export const GOAL_TILE_NEEDS_A_RATING = "A Goal tile shows one Rating Metric.";
/** What a person is told when a Goal tile is added on a plan without Ratings and Goals. */
export const GOAL_TILE_NEEDS_A_PLAN = "Ratings and Goals are part of a paid plan.";

/** What a person is told when a widget of many Ratings is given a Metric that is no Rating, or too many. */
export const GOALS_OVERVIEW_NEEDS_RATINGS = `A Goals overview shows up to ${MANY_RATINGS_MAX} Rating Metrics.`;
// The kinds that hold a Rating live in rating-widget-kinds.ts (pure); they are re-exported here for the callers that always imported them from the guard.
export { RATING_WIDGET_KINDS, holdsRating };

/** Which of these Metric ids are Ratings of this Workspace. Fails closed: when the database does not answer, the write is not made. */
export async function ratingIdsAmong(workspaceId: string, ids: readonly number[]): Promise<number[]> {
  const list = [...new Set(ids.filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (!list.length) return [];
  const { data, error } = await db().from("metrics").select("id").eq("workspace_id", workspaceId).eq("kind", "rating").in("id", list);
  if (error) throw new Error("The Metrics could not be read.");
  return (data ?? []).map((r) => Number(r.id));
}

/** Refuses, in plain words, an id list that holds a Rating, unless the widget is of a kind that holds one (then it must hold exactly one
 * Rating and nothing else, and the plan must include Ratings and Goals when a Metric is newly added). `already` are the ids a widget draws
 * now: a Rating placed before this rule stays and may be kept, retitled or moved, but no other is added. Call it after the permission and
 * sight checks. */
export async function assertNoRatingOnWidget(workspaceId: string, ids: readonly number[], already: readonly number[] = [], template?: string | null, newlyAll = false): Promise<void> {
  const had = new Set(already);
  const fresh = ids.filter((n) => !had.has(n));
  if (holdsManyRatings(template)) return assertManyRatings(workspaceId, ids, fresh, newlyAll);
  if (holdsRating(template)) return assertGoalTile(workspaceId, ids, fresh);
  if ((await ratingIdsAmong(workspaceId, fresh)).length) throw new Refused(RATING_NOT_ON_A_WIDGET);
}

/** The rule of a widget of many Ratings (a Goals overview): none (it then reads "all Ratings I may see" or waits to be set), or up to MANY_RATINGS_MAX
 * Ratings of this Workspace and nothing else, and a plan that has Ratings and Goals for what is newly added. */
async function assertManyRatings(workspaceId: string, ids: readonly number[], fresh: readonly number[], newlyAll: boolean): Promise<void> {
  const list = [...new Set(ids)];
  if (list.length > MANY_RATINGS_MAX || (list.length && (await ratingIdsAmong(workspaceId, list)).length !== list.length)) throw new Refused(GOALS_OVERVIEW_NEEDS_RATINGS);
  // "All Ratings I may see" keeps no ids, so a widget that newly becomes one is "newly added" too; one that stays "all" after a lapse stays (never hidden).
  if (!fresh.length && !newlyAll) return;
  const { featureAccess } = await import("./feature-access"); // lazy: Feature Access reaches the Prompt code
  if ((await featureAccess({ workspaceId } as never, "goals_ratings")).value === false) throw new Refused(GOAL_TILE_NEEDS_A_PLAN);
}

/** Whether these settings make a widget of this kind read "all Ratings I may see" (a widget of many Ratings with `ratingSource: "all"`). */
export const readsAllRatings = (template: string | null | undefined, settings: unknown): boolean => holdsManyRatings(template) && !!settings && typeof settings === "object" && (settings as { ratingSource?: unknown }).ratingSource === "all";

/** Whether `next` reads "all Ratings" while `now` (the same widget as it is today, if any) did not: the case that needs the plan check. Kept here so callers add no branches of their own. */
export const becomesAllRatings = (next: { template?: unknown; settings?: unknown }, now?: { template?: unknown; settings?: unknown } | null): boolean =>
  readsAllRatings(next.template as string | undefined, next.settings) && !readsAllRatings(now?.template as string | undefined, now?.settings);

/** The same for a widget set: `w` reads "all Ratings" and no widget of `open` (the set as it is today) does. */
export const becomesAllInSet = (w: { template?: unknown; settings?: unknown }, open: readonly { template?: unknown; settings?: unknown }[]): boolean =>
  readsAllRatings(w.template as string | undefined, w.settings) && !open.some((x) => readsAllRatings(x.template as string | undefined, x.settings));

/** The Goal tile's own rule: one Rating of this Workspace, nothing else, and a plan that has Ratings and Goals for what is newly added. */
async function assertGoalTile(workspaceId: string, ids: readonly number[], fresh: readonly number[]): Promise<void> {
  if (ids.length !== 1 || (await ratingIdsAmong(workspaceId, ids)).length !== 1) throw new Refused(GOAL_TILE_NEEDS_A_RATING);
  if (!fresh.length) return;
  const { featureAccess } = await import("./feature-access"); // lazy: Feature Access reaches the Prompt code
  if ((await featureAccess({ workspaceId } as never, "goals_ratings")).value === false) throw new Refused(GOAL_TILE_NEEDS_A_PLAN);
}

/** Checks a widget being changed: the Metrics, settings and kind it will hold, against those it holds now (a Rating already drawn may stay).
 * Nothing changes when none is set. A widget that stops being a Goal tile keeps no Rating: it is a number widget then. */
export async function assertNoRatingAdded(workspaceId: string, cur: { metric_ids?: number[] | null; settings?: unknown; template?: string | null }, next: { metricIds?: number[]; settings?: unknown; template?: string | null }): Promise<void> {
  if (!next.metricIds && !next.settings && !next.template) return;
  const template = next.template ?? cur.template;
  const was = widgetMetricIds(cur.metric_ids ?? [], cur.settings as never);
  // A Rating drawn by a Goal tile is no excuse to keep it in a number widget; one drawn before the rule stays where it was.
  const already = holdsRating(cur.template) && !holdsRating(template) ? [] : was;
  const settings = next.settings ?? cur.settings;
  await assertNoRatingOnWidget(workspaceId, widgetMetricIds(next.metricIds ?? cur.metric_ids ?? [], settings as never), already, template, readsAllRatings(template, settings) && !readsAllRatings(cur.template, cur.settings));
}

type Shapes = { store?: Record<string, { type?: unknown; props?: { template?: unknown; metricIds?: unknown } }> } | null;
const goalShapes = (document: unknown) => (typeof (document as Shapes)?.store === "object" ? Object.values((document as Shapes)!.store!) : []).filter((r) => r?.type === "ziffr-widget" && holdsRating(typeof r.props?.template === "string" ? r.props.template : null));

/** Checks the Goal tiles on a free-form deck's slides (widget shapes of the Goal kind): each draws one Rating and no other Metric, counting
 * those its settings name too (the same reader as a dashboard widget), and the plan includes Goals for a Rating the deck did not draw on a
 * Goal tile before. Malformed lists give an id no check accepts. */
export async function assertGoalShapes(workspaceId: string, document: unknown, before: unknown): Promise<void> {
  // The Check-in status names people and shows on a dashboard only: a slide has no way to leave them out for a link (spec 0124).
  if (holdsNamerShape(document)) throw new Refused(CHECK_IN_ONLY_ON_DASHBOARD);
  const had = goalShapes(before).flatMap((r) => shapeIds(r));
  const wasAll = goalShapes(before).some((r) => readsAllRatings(String(r.props?.template), shapeSettings(r)));
  // A shape that reads "all" is new when no shape of the deck read "all" before (a shape has no id to match it by).
  for (const r of goalShapes(document)) await assertNoRatingOnWidget(workspaceId, shapeIds(r), had, String(r.props?.template), !wasAll && readsAllRatings(String(r.props?.template), shapeSettings(r)));
}

type Shape = NonNullable<ReturnType<typeof goalShapes>[number]>;
/** Every Metric a Goal shape draws: its own list and whatever its settings (an object or a JSON string) name. */
function shapeSettings(r: Shape): unknown {
  const raw = (r.props as { settings?: unknown } | undefined)?.settings;
  if (typeof raw !== "string") return raw;
  try { return JSON.parse(raw); } catch { return undefined; }
}
function shapeIds(r: Shape): number[] {
  const raw = (r.props as { settings?: unknown } | undefined)?.settings;
  let settings: unknown = raw;
  if (typeof raw === "string") { try { settings = JSON.parse(raw); } catch { return [Number.NaN]; } }
  return widgetMetricIds(Array.isArray(r.props?.metricIds) ? r.props.metricIds.map(Number) : r.props?.metricIds === undefined ? [] : [Number.NaN], settings && typeof settings === "object" ? (settings as never) : undefined);
}

/** The document with each Goal shape's own Metric list emptied, for the checks that treat every other shape as before: its settings stay,
 * so a Metric nested there still meets the ordinary refusal. Nothing is changed in the original. */
export function withoutGoalShapes<T>(document: T): T {
  const doc = document as { store?: Record<string, { type?: unknown; props?: Record<string, unknown> }> } | null;
  if (!doc?.store || typeof doc.store !== "object") return document;
  const store = Object.fromEntries(Object.entries(doc.store).map(([k, r]) => [k, r?.type === "ziffr-widget" && holdsRating(typeof r.props?.template === "string" ? r.props.template : null) ? { ...r, props: { ...r.props, metricIds: [] } } : r]));
  return { ...doc, store } as T;
}

/** Why a slide may not hold a Check-in status. */
export const CHECK_IN_ONLY_ON_DASHBOARD = "The Check-in status shows on a dashboard only, not on a slide.";

const NAMER_DEPTH = 4;
type Rec = { type?: unknown; props?: Record<string, unknown> };
const isNamer = (r: Rec | undefined) => r?.type === "ziffr-widget" && namesPeople(typeof r.props?.template === "string" ? r.props.template : null);
const shapeSettingsOf = (r: Rec): unknown => { const raw = r.props?.settings; if (typeof raw !== "string") return raw; try { return JSON.parse(raw); } catch { return undefined; } };

/** True when a slide document, or a free layout nested in one of its widgets (a few levels deep), holds a Check-in status shape. */
export function holdsNamerShape(document: unknown, depth = NAMER_DEPTH): boolean {
  const store = (document as { store?: Record<string, Rec> } | null)?.store;
  if (!store || typeof store !== "object" || depth < 0) return false;
  return Object.values(store).some((r) => isNamer(r) || (r?.type === "ziffr-widget" && holdsNamerShape((shapeSettingsOf(r) as { canvas?: { document?: unknown } } | undefined)?.canvas?.document, depth - 1)));
}

/** A slide document without the shapes `drop` picks, also in free layouts nested in a widget (a few levels deep). The original is not changed. */
function withoutShapes<T>(document: T, drop: (r: Rec | undefined) => boolean, depth = NAMER_DEPTH): T {
  const doc = document as { store?: Record<string, Rec> } | null;
  if (!doc?.store || typeof doc.store !== "object") return document;
  let changed = false;
  const store: Record<string, Rec> = {};
  for (const [k, r] of Object.entries(doc.store)) {
    if (drop(r)) { changed = true; continue; }
    if (r?.type === "ziffr-widget" && depth > 0) {
      const raw = r.props?.settings;
      const inner = shapeSettingsOf(r);
      const canvas = (inner as { canvas?: { document?: unknown } } | null | undefined)?.canvas;
      const cleanedDoc = canvas?.document ? withoutShapes(canvas.document, drop, depth - 1) : undefined;
      if (canvas && cleanedDoc !== canvas.document) {
        const cleaned = { ...(inner as object), canvas: { ...canvas, document: cleanedDoc } };
        changed = true; store[k] = { ...r, props: { ...r.props, settings: typeof raw === "string" ? JSON.stringify(cleaned) : cleaned } }; continue;
      }
    }
    store[k] = r;
  }
  return changed ? ({ ...doc, store } as T) : document;
}

/** A slide document without its Check-in status shapes: they name people, so no View Link carries one (spec 0124). Free layouts
 * nested in a widget are cleaned too, a few levels deep. The original is not changed. */
export const withoutNamerShapes = <T>(document: T, depth = NAMER_DEPTH): T => withoutShapes(document, isNamer, depth);

const isAllRatings = (r: Rec | undefined) => {
  if (r?.type !== "ziffr-widget") return false;
  const template = typeof r.props?.template === "string" ? r.props.template : null;
  // "All the Metrics I may see" (What changed, spec 0126) is the same kind of source as "all Ratings": each viewer's own set, never carried.
  return readsAllRatings(template, shapeSettingsOf(r)) || readsAllSeen(template, shapeSettingsOf(r));
};

/** A slide document without the shapes that read "all Ratings I may see" (any widget of many Ratings with that source): a View Link
 * carries only the Ratings it was made with, so such a shape would show a partial list under a title that says all. Nested layouts too. */
export const withoutAllRatingShapes = <T>(document: T, depth = NAMER_DEPTH): T => withoutShapes(document, isAllRatings, depth);

/** A widget's settings with the Check-in status shapes and the "all I may see" shapes of a free layout it holds taken out (the same rules, for a canvas inside a widget). */
export function settingsWithoutNamers<T>(settings: T, depth = NAMER_DEPTH): T {
  const canvas = (settings as { canvas?: { document?: unknown } } | null)?.canvas;
  if (!canvas?.document) return settings;
  const document = withoutAllRatingShapes(withoutNamerShapes(canvas.document, depth), depth);
  return document === canvas.document ? settings : ({ ...(settings as object), canvas: { ...canvas, document } } as T);
}
