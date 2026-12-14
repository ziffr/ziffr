// Putting a Metric on a dashboard or deck from the browser: the action answers `{ reveal }` when people would newly see it, the
// person is asked once, and a yes repeats the action with the confirmation (#2949). A no is an answer like any refusal.
import { askReveal } from "@/components/reveal-confirm";
import { addToDeck } from "@/app/convert-actions";
import { placeWidget, type DropSource } from "@/app/canvas-actions";
import { fixListsForLink } from "@/app/view-link-actions";
import type { ActionError } from "@/lib/action-error";

const NOT_ADDED: ActionError = { error: "Nothing was added." };
/** The yes was for fewer people than would see it now: nothing happens until the person looks again. */
const MORE_PEOPLE: ActionError = { error: "Nothing was added because more people would now see it. Try again." };
const NOT_FIXED: ActionError = { error: "The list was not changed." };
const MORE_PEOPLE_FIX: ActionError = { error: "The list was not changed because more people would now see it. Try again." };

/** `placeWidget`, asking first when someone would newly see the Metric. */
export async function placeWidgetAsking(dashboardId: number, source: DropSource, pos?: { x: number; y: number }): Promise<void | ActionError> {
  const first = await placeWidget(dashboardId, source, pos);
  if (!first || !("reveal" in first)) return first as void | ActionError;
  if (!(await askReveal(first.reveal))) return NOT_ADDED;
  const again = await placeWidget(dashboardId, source, pos, true, first.reveal.count);
  return again && "reveal" in again ? MORE_PEOPLE : (again as void | ActionError);
}

/** `addToDeck`, asking first when someone would newly see the slide's Metrics. On success the server opens the deck. */
export async function addToDeckAsking(widgetId: number, deckId: number | null): Promise<ActionError | undefined> {
  const first = (await addToDeck(widgetId, deckId)) as { reveal?: Parameters<typeof askReveal>[0] } | ActionError | undefined;
  if (!first || !("reveal" in first) || !first.reveal) return first as ActionError | undefined;
  if (!(await askReveal(first.reveal))) return NOT_ADDED;
  return (await addToDeck(widgetId, deckId, true, first.reveal.count)) as ActionError | undefined;
}

/** `fixListsForLink`, asking first when someone would newly see the Metrics of the fixed list. */
export async function fixListsAsking(dashboardId: number): Promise<number | ActionError> {
  const first = await fixListsForLink(dashboardId);
  if (typeof first === "number" || !("reveal" in first)) return first as number | ActionError;
  if (!(await askReveal(first.reveal))) return NOT_FIXED;
  const again = await fixListsForLink(dashboardId, true, first.reveal.count);
  return typeof again === "number" || !("reveal" in again) ? (again as number | ActionError) : MORE_PEOPLE_FIX;
}
