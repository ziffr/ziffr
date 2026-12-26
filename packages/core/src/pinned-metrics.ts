// Pinned Metrics (GLOSSARY: Pinned Metric, Home): the numbers a person keeps on Home, in the order they pinned them, at
// most seven (six cards), per person and Workspace. Every function takes the Actor first and acts on the acting person's own list only.
// Security: a pin never grants sight. Every read and write asks `visibleMetricIds` again (Share, Group, Token, Stand-in,
// Guest rules as the Metrics list), so a Metric the person may no longer see drops out without a word.
import { allSeriesFor, visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertFeature } from "./feature-access";
import { isArchived } from "./metric-row";
import type { Metric } from "./types";

/** How many cards Home shows. */
export const MAX_HOME_CARDS = 6;
/** How many Metrics a person may pin: the pins that make six cards, where the first two Ratings (the first checked in weekly) share one card, so seven at most. */
export const MAX_PINNED_METRICS = MAX_HOME_CARDS + 1;

/** Whether the first Rating checked in weekly and the next Rating, among these pins, share one Progress against target card. */
export const sharesRatingCard = (ms: readonly Pick<Metric, "kind" | "period">[]): boolean =>
  ms.some((m) => m.kind === "rating" && m.period === "week") && ms.filter((m) => m.kind === "rating").length >= 2;

/** How many cards these pins make on Home. */
export const homeCards = (ms: readonly Pick<Metric, "kind" | "period">[]): number => ms.length - (sharesRatingCard(ms) ? 1 : 0);

/** The refusal when the list is full, in words for the person. A plain Error, so every screen shows its message. */
const FULL = `Home holds up to ${MAX_HOME_CARDS} cards (two Ratings share one). Unpin one first.`;

/** A Feed Key is nobody and an Access Key has no Home. */
function person(actor: Actor): void {
  if (actor.key || (actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
}

/** The Views a person may choose for a pinned card: those that read well on it (the database holds the same list). */
export const PIN_VIEWS = ["number", "line", "bars", "gauge", "control"] as const;
/** One of them. */
export type PinView = (typeof PIN_VIEWS)[number];

/** The person's stored pins with the View each one chose (null is Automatic), in order, whether or not they still see them. */
export async function storedPins(actor: Actor): Promise<{ id: number; view: PinView | null }[]> {
  person(actor);
  const { data, error } = await db().from("pinned_metrics").select("metric_id, view").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("position").order("metric_id");
  // A failed read is not "nothing pinned": `pinMetric` deletes what it takes to be out of sight.
  if (error) throw new Error("The pinned numbers could not be read.");
  return (data ?? []).map((r) => ({ id: r.metric_id as number, view: r.view as PinView | null }));
}

/** The person's stored pins, in order. Ids only, whether or not they still see them: the caller filters by sight. */
export async function storedMetricPins(actor: Actor): Promise<number[]> {
  return (await storedPins(actor)).map((p) => p.id);
}

/** Writes the View on the person's own pin; false when there is none. The caller (`setPinView`) has checked sight and fit. */
export async function storePinView(actor: Actor, metricId: number, view: PinView | null): Promise<boolean> {
  person(actor);
  const { data, error } = await db().from("pinned_metrics").update({ view }).eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("metric_id", metricId).select("metric_id");
  if (error) throw new Error("The view could not be saved.");
  return !!data?.length;
}

/** The Metrics the person may see now and Home can draw: the ones in use, by id, with whether each is a Rating. */
async function pinnable(actor: Actor, asked: number[] = []): Promise<Map<number, Pick<Metric, "kind" | "period">>> {
  const { metrics } = await allSeriesFor(actor, { points: 1, ids: [...(await storedMetricPins(actor)), ...asked] });
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  return new Map(metrics.filter((m: Metric) => seen.has(m.id) && !isArchived(m)).map((m) => [m.id, { kind: m.kind, period: m.period }]));
}

/** Whether this Metric is on the person's Home; false for one they may not see, pinned or not. */
export async function isMetricPinned(actor: Actor, metricId: number): Promise<boolean> {
  person(actor);
  if (!(await storedMetricPins(actor)).includes(metricId)) return false;
  return (await pinnable(actor, [metricId])).has(metricId);
}

/** Pins a Metric the person may see, at the end of their list. Pinning one that is pinned changes nothing. */
export async function pinMetric(actor: Actor, metricId: number): Promise<void> {
  person(actor);
  if (!Number.isSafeInteger(metricId)) throw new Forbidden();
  // The demo saves nothing: a visitor who tries gets the one sentence, also where no row would be written.
  refuseInDemo(actor);
  const may = await pinnable(actor, [metricId]);
  if (!may.has(metricId)) throw new Forbidden();
  // A Rating is a paid feature: a new pin asks the plan, as a new Goal tile does. One already pinned stays.
  if (may.get(metricId)!.kind === "rating") await assertFeature(actor, "goals_ratings");
  // Pins of Metrics the person can no longer see are not shown, so they must not use up the places either.
  const ids = await storedMetricPins(actor);
  const stale = ids.filter((id) => !may.has(id));
  if (stale.length) await db().from("pinned_metrics").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).in("metric_id", stale);
  const kept = ids.filter((id) => may.has(id));
  if (kept.includes(metricId)) return;
  if (kept.length >= MAX_PINNED_METRICS || homeCards([...kept.map((id) => may.get(id)!), may.get(metricId)!]) > MAX_HOME_CARDS) throw new Error(FULL);
  // After the last one: unpinning leaves gaps, which only the order reads.
  const { data: last } = await db().from("pinned_metrics").select("position").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("position", { ascending: false }).limit(1);
  const position = last?.length ? (last[0].position as number) + 1 : 0;
  const { error } = await db().from("pinned_metrics").insert({ workspace_id: actor.workspaceId, person_id: actor.personId, metric_id: metricId, position });
  if (error?.code === "ZF542") throw new Error(FULL);
  if (error && error.code !== "23505") throw new Error("The number could not be pinned.");
}

/** Unpins a Metric; one that is not pinned changes nothing. It only ever removes the person's own row. */
export async function unpinMetric(actor: Actor, metricId: number): Promise<void> {
  person(actor);
  if (!Number.isSafeInteger(metricId)) throw new Forbidden();
  refuseInDemo(actor);
  const { error } = await db().from("pinned_metrics").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("metric_id", metricId);
  if (error) throw new Error("The number could not be unpinned.");
}
