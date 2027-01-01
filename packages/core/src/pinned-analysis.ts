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
import { isAnalysisQuestion, planIncludesAnalysis } from "./analyses-list";
import { entryOf, type EntryId } from "./method-picker";
import { readDay, readSettings, readSlotIds, runEntry, type PickWorld } from "./method-picker-run";
import { NOT_AVAILABLE_SAVED, inputsUsedNote, reduceSlots } from "./offered-saved-analysis";
import { isOfferedKey } from "./offered-overlay";
import { OFFERED_WINDOW, windowNote } from "./offered-limits";
import type { Takeaway } from "./takeaways/takeaway";
import type { CanvasData, Metric } from "./types";

/** Most Metrics one pinned analysis names (the same bound as the Method picker). */
export const MOST_PINNED_INPUTS = 50;
/** Most values of one Metric a run reads (the latest), as the picker does. */
const MOST_POINTS = 1000;
/** Starts the key of an offered series in `data.series` (offered-overlay.ts); only the prefix is needed here to tell a cut window. */

/** The entry of a pinned peer standing (spec 0097 ticket 5; GLOSSARY: Peer standing). It is not a picker entry: the paid feature in ee/ works it
 * out on the server for the person who opens the Widget, so `readPinned` never runs it and nothing here holds a result, only its picks. */
export const STANDING_ENTRY = "standing" as const;
/** The words that name a recipe where none of its Metrics' names may be said. */
export const STANDING_NAME = "Where does each stand?";
/** Fewest and most peers of a pinned standing (spec 0097 decision 1). */
/** How many Metrics a pinned ranking holds. */
export const STANDING_PEERS = { min: 3, max: MOST_PINNED_INPUTS } as const;

/** What a pinned analysis stores: the Method, the Metrics of each Slot (ids; an Offered Metric by its id in its source), the settings. */
export type PinnedRecipe = { entry: EntryId | typeof STANDING_ENTRY; slots: Record<string, number[]>; settings: Record<string, number | string>; /** Only the core sets it, for a question over own Metrics: the result as it was saved, dated, shown while the plan does not include the question (spec 0116, lapse rule). Never read from a browser (`readRecipe` leaves it out). */ kept?: KeptResult };

/** A result kept with a pinned analysis: the Takeaway as it was when saved, and the day (yyyy-mm-dd). */
export type KeptResult = { on: string; takeaway: Takeaway; /** The person who saved it: only they are sent it, and only after a lapse (see `withoutKeptResult`). */ by: string };

/** The kept result of a stored recipe, or null: a day and an object Takeaway, nothing else is believed. Only the core ever wrote it. */
export function readKept(raw: unknown): KeptResult | null {
  const k = (typeof raw === "object" && raw !== null ? (raw as { kept?: unknown }).kept : null) as { on?: unknown; takeaway?: unknown; by?: unknown } | null;
  if (!k || typeof k.on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(k.on) || typeof k.takeaway !== "object" || k.takeaway === null || Array.isArray(k.takeaway) || typeof k.by !== "string") return null;
  return { on: k.on, takeaway: k.takeaway as Takeaway, by: k.by };
}

/** The recipe a browser or a stored Widget holds, checked and cleaned, or null when it is not one: an unknown Method, a Slot it has not
 * got, too few or too many Metrics, a setting out of range, more than MOST_PINNED_INPUTS Metrics. Anything else is dropped. */
export function readRecipe(raw: unknown): PinnedRecipe | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as { entry?: unknown; slots?: unknown; settings?: unknown };
  if (r.entry === STANDING_ENTRY) return readStandingRecipe(r);
  const entry = entryOf(r.entry);
  if (!entry) return null;
  const slots = readSlotIds(entry, r.slots);
  const settings = readSettings(entry, r.settings);
  if (!slots.ok || !settings.ok) return null;
  if (Object.values(slots.ids).flat().length > MOST_PINNED_INPUTS) return null;
  return { entry: entry.id, slots: slots.ids, settings: settings.settings };
}

// A pinned standing: one Slot `peers` of 3 to 50 whole ids, each once, and at most one setting, `on`, a day inside the period wanted.
function readStandingRecipe(r: { slots?: unknown; settings?: unknown }): PinnedRecipe | null {
  const slots = r.slots as { peers?: unknown } | null;
  const peers = slots && typeof slots === "object" && !Array.isArray(slots) ? slots.peers : null;
  if (!Array.isArray(peers) || peers.length < STANDING_PEERS.min || peers.length > STANDING_PEERS.max) return null;
  if (!peers.every((i) => Number.isSafeInteger(i) && i > 0) || new Set(peers).size !== peers.length) return null;
  const given = r.settings === undefined || r.settings === null ? {} : (r.settings as { on?: unknown });
  if (typeof given !== "object" || Array.isArray(given)) return null;
  const on = given.on === undefined || given.on === "" ? null : readDay(given.on);
  if (given.on !== undefined && given.on !== "" && on === null) return null;
  return { entry: STANDING_ENTRY, slots: { peers: peers as number[] }, settings: on ? { on } : {} };
}

/** The recipe that keeps a standing: the Metrics picked and, only when the person chose one, the day that fixes the period. */
export const standingRecipe = (ids: number[], on: string | null): PinnedRecipe => ({ entry: STANDING_ENTRY, slots: { peers: ids }, settings: on ? { on } : {} });

/** The generic name of a recipe's Method, never a Metric's name. */
export const recipeName = (recipe: PinnedRecipe): string => (recipe.entry === STANDING_ENTRY ? STANDING_NAME : entryOf(recipe.entry)?.name ?? "Analysis");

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
  // A series was cut to the window when it fills it exactly: the Offer's read stops there (the Offer read).
  const cut = used.filter((m) => isOfferedKey(m.slug) && (series[m.slug]?.length ?? 0) >= OFFERED_WINDOW).length;
  try {
    const takeaway = runEntry(entry, world, { slots, settings: recipe.settings });
    return { ok: true, entry: entry.id, takeaway: { ...takeaway, notes: [...note, ...takeaway.notes, ...(cut ? [windowNote(cut)] : [])] } };
  } catch {
    // A Method that cannot run on what it was given says the one plain thing; a dashboard never fails to draw for one widget.
    return { ok: false, message: NOT_AVAILABLE_SAVED };
  }
}

/** Whether this saved result is shown as it was saved: the plan does not include its question now (spec 0116, lapse rule). Pure; the plan
 * comes from `CanvasData.plan`. A pinned standing is not one of the sixteen questions: the server decides it on every read. */
export const isKeptNow = (recipe: Pick<PinnedRecipe, "entry">, plan: { analysesPaid: boolean; analysesBasic?: boolean } | undefined): boolean => plan !== undefined && isAnalysisQuestion(recipe.entry) && !planIncludesAnalysis(recipe.entry, plan);

/** What is said under a result saved while the plan allowed it and not worked out again now; `on` is the day it was saved. */
export const keptWords = (on: string): string => `Saved on ${on}. Your plan does not include this question now, so it is not worked out again.`;
