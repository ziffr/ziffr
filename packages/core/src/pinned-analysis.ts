// A pinned analysis (GLOSSARY: Pinned Analysis, Analysis, Method, Takeaway, Offered Metric; spec 0100 ticket 7b): the recipe of any Method's
// result kept as a Widget. Only the recipe is stored (the Method, the Metrics of its Slots, its settings), never a number or a sentence:
// the Widget works the result out again on every read, from the data the viewer was given (`CanvasData`), through the very Method code
// of the picker. So the rules of sight that already shape that data decide the result, with nothing added here:
//   - an own Metric the viewer may not see is not in the data: the whole result is "Not available";
//   - an Offered Metric is in the data only as a served tile, laid over a copy of it (offered-overlay.ts): a Guest, a View Link, a key or a
//     Stand-in is given none, so the result is "Not available" for them, in the same words as for a Metric that never was offered;
//   - a person who sees the Offer ended (`no_longer_available`, told to a member for themselves only) gets the result from the inputs
//     that remain, "n of m inputs used", through `reduceSlots`, the one reduced result (offered-saved-analysis.ts).
// Pure and free of reads: it runs in the browser too. No word names an input, a Workspace or an id.
import { entryOf, type EntryId } from "./method-picker";
import { readSettings, readSlotIds, runEntry, type PickWorld } from "./method-picker-run";
import { NOT_AVAILABLE_SAVED, inputsUsedNote, reduceSlots } from "./offered-saved-analysis";
import { OFFERED_WINDOW, windowNote } from "./offered-limits";
import type { Takeaway } from "./takeaways/takeaway";
import type { CanvasData, Metric } from "./types";

/** Most Metrics one pinned analysis names (the same bound as the Method picker). */
export const MOST_PINNED_INPUTS = 50;
/** Most values of one Metric a run reads (the latest), as the picker does. */
const MOST_POINTS = 1000;
/** Starts the key of an offered series in `data.series` (offered-overlay.ts); only the prefix is needed here to tell a cut window. */
const OFFERED_PREFIX = "offered:";

/** What a pinned analysis stores: the Method, the Metrics of each Slot (ids; an Offered Metric by its id in its source), the settings. */
export type PinnedRecipe = { entry: EntryId; slots: Record<string, number[]>; settings: Record<string, number | string> };

/** The recipe a browser or a stored Widget holds, checked and cleaned, or null when it is not one: an unknown Method, a Slot it has not
 * got, too few or too many Metrics, a setting out of range, more than MOST_PINNED_INPUTS Metrics. Anything else is dropped. */
export function readRecipe(raw: unknown): PinnedRecipe | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as { entry?: unknown; slots?: unknown; settings?: unknown };
  const entry = entryOf(r.entry);
  if (!entry) return null;
  const slots = readSlotIds(entry, r.slots);
  const settings = readSettings(entry, r.settings);
  if (!slots.ok || !settings.ok) return null;
  if (Object.values(slots.ids).flat().length > MOST_PINNED_INPUTS) return null;
  return { entry: entry.id, slots: slots.ids, settings: settings.settings };
}

/** Every Metric id of a recipe, once, in Slot order. */
export const recipeMetricIds = (recipe: PinnedRecipe): number[] => [...new Set(Object.values(recipe.slots).flat())];

/** What a read of a pinned analysis gives: a result, or the words for why there is none (the same for every reason). */
export type PinnedRead = { ok: true; entry: EntryId; takeaway: Takeaway } | { ok: false; message: string };

/** Works the recipe out over `data`, as the viewer was given it (with the Offered Metrics laid over, see the head). `droppable` holds the
 * ids of inputs whose Offer ended and that this viewer was told so about; only those may be left out. */
export function readPinned(data: CanvasData, recipe: PinnedRecipe, droppable: ReadonlySet<number>): PinnedRead {
  const entry = entryOf(recipe.entry);
  if (!entry) return { ok: false, message: NOT_AVAILABLE_SAVED };
  const byId = new Map(data.metrics.map((m) => [m.id, m]));
  const all = recipeMetricIds(recipe);
  const missing = all.filter((id) => !byId.has(id));
  let ids = recipe.slots;
  let note: string[] = [];
  if (missing.length) {
    // Only an input whose Offer ended and that a member for themselves was told so about may drop out; anything else (a hidden own Metric,
    // one never offered, one withdrawn for a viewer who is not told) makes the whole result unavailable, never a smaller one.
    if (!missing.every((id) => droppable.has(id))) return { ok: false, message: NOT_AVAILABLE_SAVED };
    const reduced = reduceSlots(entry.slots, recipe.slots, new Set(missing));
    if (!reduced) return { ok: false, message: NOT_AVAILABLE_SAVED };
    ids = reduced;
    note = [inputsUsedNote(all.length - missing.length, all.length)];
  }
  const series = Object.fromEntries(Object.entries(data.series).map(([k, v]) => [k, v.length > MOST_POINTS ? v.slice(-MOST_POINTS) : v]));
  const world: PickWorld = { metrics: data.metrics, series, breakdowns: data.breakdowns, ctx: { style: data.numberStyle, charts: true }, yearStart: data.yearStart, targets: data.targets, condensed: data.condensed };
  const slots = Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.map((i) => byId.get(i)!)])) as Record<string, Metric[]>;
  const used = Object.values(slots).flat();
  // A series was cut to the window when it fills it exactly: the Offer's read stops there (offered-dashboards.ts).
  const cut = used.filter((m) => m.slug.startsWith(OFFERED_PREFIX) && (series[m.slug]?.length ?? 0) >= OFFERED_WINDOW).length;
  try {
    const takeaway = runEntry(entry, world, { slots, settings: recipe.settings });
    return { ok: true, entry: entry.id, takeaway: { ...takeaway, notes: [...note, ...takeaway.notes, ...(cut ? [windowNote(cut)] : [])] } };
  } catch {
    // A Method that cannot run on what it was given says the one plain thing; a dashboard never fails to draw for one widget.
    return { ok: false, message: NOT_AVAILABLE_SAVED };
  }
}
