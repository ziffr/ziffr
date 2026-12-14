// Which Widget keeps a list of several Metrics a person may tick on or off (GLOSSARY: Widget, Metric, Slot): a view of
// many Metrics with its own list, or a pinned analysis with a question that takes several. Pure, runs in the browser
// too: the menu uses it to decide whether to offer "Metrics…"; `widget-list-edit.ts` decides again on the server.
import { entryOf } from "./method-picker";
import { readRecipe, STANDING_ENTRY, STANDING_PEERS } from "./pinned-analysis";
import type { Widget } from "./types";
import { takesTagSource } from "./widget-templates";

/** The most Metrics a Widget's list holds (the core keeps no more, `ids` in dashboards.ts). */
export const MOST_WIDGET_METRICS = 50;

/** The list of a Widget: the Slot of a pinned analysis that holds it (null: the Widget's own list), its question and its limits. */
export type WidgetList = { slot: string | null; question: string; min: number; max: number };

/** The list a Widget lets a person change, or null when it takes no list of several Metrics (or shows a Tag). */
export function widgetList(w: Pick<Widget, "template" | "settings">): WidgetList | null {
  if (w.template === "analysis") {
    const recipe = readRecipe(w.settings?.analysis);
    if (!recipe) return null;
    if (recipe.entry === STANDING_ENTRY) return { slot: "peers", question: "Metrics that measure the same thing", ...STANDING_PEERS };
    const slot = entryOf(recipe.entry)?.slots.find((s) => s.many);
    return slot?.many ? { slot: slot.id, question: slot.question, ...slot.many } : null;
  }
  if (!takesTagSource(w) || w.settings?.tagSource) return null;
  // A slope chart of one Metric's rows draws no second one.
  if (w.template === "slope" && w.settings?.slope !== "metrics") return null;
  return { slot: null, question: "Metrics", min: 1, max: MOST_WIDGET_METRICS };
}
