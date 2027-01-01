// The method picker on the Analysis Canvas, for a person (GLOSSARY: Analysis Canvas, Method, Takeaway; spec 0041, ticket 16). `listPicker`
// gives the list of Methods grouped by what the person wants to know, fitted to the Metrics on their canvas; `runPicker` runs the one they
// picked through the Takeaway layer. Both take the Actor first and work only on Metrics that Actor may see (their Shares, Groups, Tokens
// and Stand-ins, through visibleMetricIds): a Metric they may not see is not on the list of Slots, not named in a reason, not counted, and
// an id for one gets the same words as an id that does not exist. What the browser sends (ids, settings) is untrusted: read with limits in
// method-picker-run.ts and refused in words. The screen only calls these.
import { sayIn } from "./takeaways/takeaway";
import { RATING_NOT_ANALYSED } from "./rating-scale";
import { Forbidden, type Actor } from "./actor";
import { track } from "./analytics";
import { assertAnalysisAllowed } from "./analyses-gate";
import { lockedAnalyses, planHelpFor } from "./analyses-locked";
import { seriesFor, visibleMetricIds } from "./access";
import { explainedFirst } from "./canvas-roles";
import { FINDING_OFFERED_REFUSED, NOT_AVAILABLE_SAVED, findingRefusal, inputsUsedNote, reduceSlots } from "./offered-saved-analysis";
import { NO_LONGER_AVAILABLE, OFFERED_INPUT_REFUSED, cutOffered, isOfferedInput, offeredForPicker, offeredOnMyCanvas, offeredRefusal, windowNotes } from "./offered-canvas";
import { yearStartOf } from "./fiscal-year";
import { questionFor, sentenceFor, type Picked } from "./method-picker-names";
import { entryOf, textsOf, type EntryId, type PickerEntry, type SettingDef, type SlotDef } from "./method-picker";
import { fitList, groupsFor, metricsNeeded, periodsShort, type CanvasFact, type EntryFit } from "./method-picker-fit";
import { exampleRun, type Example } from "./method-picker-example";
import { shortWords, type History } from "./method-picker-short";
import { readSettings, readSlotIds, recipeFileOf, runEntry, type PickWorld } from "./method-picker-run";
import { pasteMetrics } from "./paste-values";
import { suggestPeers, type StandingSuggestion } from "./standing-suggestion";
import type { PinnedRecipe } from "./pinned-analysis";
import { endsOf } from "./takeaways/forecast";
import type { AnalysisRecipe2 } from "./analysis-recipe";
import { seriesBy, type Resolver } from "./display-periods";
import { JANUARY, type Span, type YearStart } from "./periods";
import type { NumberStyle } from "./number-style";
import type { Takeaway } from "./takeaways/takeaway";
import type { Metric, Period } from "./types";
import { numberStyleOf } from "./workspace-settings";
import { getMetrics } from "./workspace-data";
import { workspaceToday } from "./workspace-clock";

/** The most Metrics one request may name; a canvas is a handful. */
export const MOST_PICKED = 50;
/** The most values of one Metric a picked Method reads (the latest). */
export const MOST_POINTS = 1000;
/** What a person is told for an id that is not theirs to use: the same words whether the Metric is hidden or does not exist. */
export const NOT_AVAILABLE = "One of those Metrics is not available to you.";

export { NOT_AVAILABLE_SAVED };

/** A Metric on the canvas as the list shows it: its name and period, nothing else. */
export type CanvasMetric = { id: number; name: string; period: Span };

/** An entry as the list shows it. */
export type EntryView = {
  id: EntryId;
  /** The question in the words of the Metrics it starts on ("What moves Cost?"); the generic words where none is chosen. */
  name: string;
  /** The generic question ("What moves B?"), for the screen to word again once the person has chosen other Metrics. */
  generic: string;
  sentence: string;
  technical: string;
  example: string;
  notWhen: string[];
  cannot: string;
  wrong: string;
  slots: SlotDef[];
  settings: SettingDef[];
  /** How many Metrics it needs on the canvas, in words. */
  needs: string;
  fit: EntryFit;
  /** Where too little history stops it: how close it is, said in place of the reason. */
  short?: ShortView;
  /** The Metrics each Slot is filled with from the canvas where the entry fits (ids, in canvas order); a Slot the person may change. */
  defaults: Record<string, number[]>;
  /** Whether the result can be had as an Analysis Recipe file. */
  recipeFile: boolean;
  /** The widget that shows the same Takeaway, so that the result can be saved as one the existing way. */
  widget: PickerEntry["widget"];
  /** Present (true) when this person's plan does not include the question: shown greyed, never run (spec 0116). Decided by the server for the acting person. */
  locked?: true;
};

/** How close an entry is: the line to show, and the Metric (one the person sees) whose history is short, with its period. */
export type ShortView = { words: string; metric: { id: number; name: string; slug: string }; span: Span; /** Whether this person may paste earlier values for that Metric, by the paste page's own rule. */ mayAddEarlier: boolean };

/** The list: the canvas Metrics the person sees, and the groups of entries. */
export type PickerList = { canvas: CanvasMetric[]; /** Which canvas Metrics "Where does each stand?" starts ticked, and which are calculated from others (#2843). */ standing?: StandingSuggestion; /** Why there is no list, in words, where there is a reason. */ notice?: string; /** Where a person with a locked question is sent: "link" to the Plan page (Owners and Admins), "ask" to ask an Owner (everyone else); present only when something is locked. */ planHelp?: "link" | "ask"; groups: { want: string; question: string; entries: EntryView[] }[] };

/** The Widget that keeps a result: the forecast or correlation View where one draws the very same Takeaway over own Metrics, else a pinned
 * analysis (spec 0100 ticket 7b), which stores only the recipe and works the result out again on every read, for any Method and any
 * Metric, own or offered. `analysis` is present for the second kind. */
export type PinnableWidget = { template: "forecast" | "correlation" | "analysis"; metricIds: number[]; showTarget: boolean; analysis?: PinnedRecipe; /** True when an input is an Offered Metric: the screen then names the widget by the generic question, never by a Metric's name. */ offered?: true };

/** The result of running an entry: a Takeaway, or why it could not be asked for. */
export type PickerRun =
  | { ok: true; entry: EntryId; takeaway: Takeaway; recipe: AnalysisRecipe2 | null; widget: PinnableWidget | null; /** Why this result cannot be kept as a Finding, said at the Save button; absent when it can (spec 0100 decision 14). */ keepRefused?: string; /** "From 42 months of history.", of the first Metric picked: what a screen says where the result has no strength. */ history?: string }
  | { ok: false; message: string };

// The ids a browser sent for a canvas: whole positive numbers, at most MOST_PICKED, each once, in the order sent.
function readIds(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length > MOST_PICKED || !raw.every((i) => Number.isSafeInteger(i) && i > 0)) return null;
  return [...new Set(raw as number[])];
}

type Loaded = { world: PickWorld; visible: Map<number, Metric>; /** How long each Offered Metric's history was before it was cut to the window, by key. */ lengths: Record<string, number> };

// What the picker reads for these Metrics: the ones the actor sees among them, with their values and Breakdowns, and nothing of any other.
async function load(actor: Actor, ids: number[]): Promise<Loaded> {
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  const visible = new Map(metrics.filter((m) => seen.has(m.id) && !m.archived_at).map((m) => [m.id, m]));
  const wanted = ids.filter((i) => visible.has(i));
  const [data, style, yearStart, today] = await Promise.all([seriesFor(ws, metrics, seen, wanted), numberStyleOf(ws), yearStartOf(ws), workspaceToday(ws)]);
  // Only the Metrics asked for and the visible inputs of their formulas are in `series`; the world holds the visible Metrics only, so a lookup never finds another.
  // At most the latest MOST_POINTS values of each Metric are read: a Method looks at the latest 120 periods, and a very long daily history would only cost work.
  const series = Object.fromEntries(Object.entries(data.series).map(([k, v]) => [k, v.length > MOST_POINTS ? v.slice(-MOST_POINTS) : v]));
  // Offered Metrics (spec 0088 ticket 9): only those the person may read right now as a member, never merged by slug with their own.
  const offered = await offeredForPicker(actor, ids.filter((i) => !visible.has(i)));
  for (const m of offered.metrics) {
    visible.set(m.id, m);
    series[m.slug] = offered.series[m.slug];
  }
  const world: PickWorld = { metrics: [...visible.values()], series, breakdowns: { ...data.breakdowns, ...offered.breakdowns }, ctx: { style }, yearStart, targets: data.targets, condensed: data.condensed, today };
  return { world, visible, lengths: offered.lengths };
}

// A Metric's whole periods with a value, by its own period.
function wholePoints(w: PickWorld, m: Metric) {
  const resolve: Resolver = (slug) => {
    const metric = w.metrics.find((x) => x.slug === slug);
    return metric && { metric, points: w.series[slug] ?? [] };
  };
  const own = seriesBy(m, resolve, m.period as Span, { yearStart: w.yearStart, today: w.today });
  return own.ok ? own.points.filter((p) => !p.toDate) : [];
}

// How close an entry is, where history is what stops it. Every Metric in `facts` is one the actor sees.
function shortView(w: PickWorld, entry: PickerEntry, facts: CanvasFact[], visible: Map<number, Metric>, today: string): Omit<ShortView, "mayAddEarlier"> | undefined {
  const short = periodsShort(entry, facts);
  if (!short) return undefined;
  const m = visible.get(short.metric)!;
  const history: History = { starts: wholePoints(w, m).map((p) => p.period), derived: Boolean(m.formula) };
  return { words: shortWords(entry, short, facts, history, w.yearStart, today), metric: { id: m.id, name: m.name, slug: m.slug }, span: short.span };
}

function factOf(w: PickWorld, m: Metric, canvas: Metric[]): CanvasFact {
  const points = wholePoints(w, m);
  const [before, latest] = [points.at(-2)?.period, points.at(-1)?.period];
  const ends = endsOf(m);
  const has = (period: string | undefined) => period !== undefined && (w.breakdowns[m.id]?.[period]?.length ?? 0) > 0;
  return {
    id: m.id, name: m.name, period: m.period as Span, aggregation: m.aggregation, periods: points.length,
    hasTarget: ends.min !== null || ends.max !== null || !!w.targets?.[m.id]?.length, breakdownLatest: has(latest), breakdownBefore: has(before),
    builtFrom: canvas.filter((x) => x.id !== m.id && m.formula?.includes(`{${x.slug}}`)).map((x) => x.id),
  };
}

// The Metrics each Slot would be filled with from the canvas, as the list's defaults: one for each single Slot, the rest for a Slot that takes several.
function defaultsOf(entry: PickerEntry, canvas: number[], fit: EntryFit): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  // An entry about one Metric starts on the first canvas Metric it can run on.
  if (fit.ok && fit.metric !== undefined) return { ...Object.fromEntries(entry.slots.map((s) => [s.id, [] as number[]])), metric: [fit.metric] };
  let at = 0;
  for (const s of entry.slots) {
    const take = s.optional ? 0 : s.many ? Math.min(s.many.max, Math.max(0, canvas.length - at)) : 1;
    out[s.id] = canvas.slice(at, at + take);
    at += take;
  }
  return out;
}

// The names of the Metrics each Slot starts on, for wording an entry's question: only canvas Metrics the actor sees are in `names`.
function pickedOf(defaults: Record<string, number[]>, names: Map<number, string>): Picked {
  const one = (slot: string) => names.get(defaults[slot]?.[0] ?? -1);
  return { metric: one("metric"), first: one("first"), second: one("second"), held: (defaults.held ?? []).flatMap((i) => names.get(i) ?? []), metrics: (defaults.metrics ?? []).flatMap((i) => names.get(i) ?? []) };
}

// What fits the canvas comes first: a group with an entry that fits before one with none, and inside a group the entries that fit first;
// otherwise the order of the registry. Nothing is left out, a Method that does not fit stays, greyed, after them.
function ranked<G extends { entries: { fit: { ok: boolean } }[] }>(groups: G[]): G[] {
  const fits = (g: G) => g.entries.some((e) => e.fit.ok);
  return groups
    .map((g) => ({ ...g, entries: [...g.entries.filter((e) => e.fit.ok), ...g.entries.filter((e) => !e.fit.ok)] }))
    .map((g, i) => ({ g, i }))
    .sort((a, b) => Number(fits(b.g)) - Number(fits(a.g)) || a.i - b.i)
    .map((x) => x.g);
}

const needsText = (e: PickerEntry): string => {
  const n = metricsNeeded(e);
  return `${n} Metric${n === 1 ? "" : "s"} on the canvas`;
};

/** The method picker's list for the Metrics on this person's canvas (`canvasIds` as sent; the ones they may not see are left out as if absent). `explains` is the Metric to explain: the Slots that ask which Metric to explain start on it (one that is not on the canvas counts as none). */
export async function listPicker(actor: Actor, canvasIds: unknown, explains?: unknown): Promise<PickerList> {
  const read = readIds(canvasIds);
  const ids = read && explainedFirst(read, typeof explains === "number" ? explains : null);
  if (!ids) return { canvas: [], groups: [], notice: read === null && Array.isArray(canvasIds) && canvasIds.length > MOST_PICKED ? `Ziffr can look at ${MOST_PICKED} Metrics at a time: take some off the canvas.` : undefined };
  const { world, visible } = await load(actor, ids);
  const canvas = ids.flatMap((i) => visible.get(i) ?? []);
  const facts = canvas.map((m) => factOf(world, m, canvas));
  const on = canvas.map((m) => m.id);
  const hasOffered = canvas.some(isOfferedInput);
  const names = new Map(canvas.map((m) => [m.id, m.name]));
  const today = world.today!;
  const shorts = new Map(fitList(facts).flatMap((f) => {
    const short = f.ok ? undefined : shortView(world, entryOf(f.entry)!, facts, visible, today);
    return short ? [[f.entry, short] as const] : [];
  }));
  // Asked only where something is short: the same rule as the paste page, so the button is shown to nobody it would turn away.
  const locked = await lockedAnalyses(actor);
  const pasteable = new Set(shorts.size && actor.personId && !actor.key ? (await pasteMetrics(actor)).map((m) => m.id) : []);
  return {
    canvas: canvas.map((m) => ({ id: m.id, name: m.name, period: m.period as Span })),
    standing: suggestPeers(canvas, world.metrics),
    ...(locked.size > 0 ? { planHelp: planHelpFor(actor) } : {}),
    groups: ranked(groupsFor(facts).map((g) => ({ ...g, entries: g.entries.map((e) => (hasOffered && OFFERED_INPUT_REFUSED[e.id] ? { ...e, fit: { entry: e.id, ok: false as const, reason: OFFERED_INPUT_REFUSED[e.id] } } : e)) }))).map((g) => ({
      want: g.want,
      question: g.question,
      entries: g.entries.map((e): EntryView => {
        const defaults = defaultsOf(e, on, e.fit);
        const picked = pickedOf(defaults, names);
        const short = shorts.get(e.id);
        return {
        id: e.id, name: questionFor(e.id, picked, e.name), generic: e.name, sentence: sentenceFor(e.id, e.sentence, picked), technical: e.technical, ...textsOf(e), slots: e.slots, settings: e.settings,
        needs: needsText(e), fit: e.fit, defaults, recipeFile: recipeFileOf(e) !== null, widget: e.widget, ...(short ? { short: { ...short, mayAddEarlier: pasteable.has(short.metric.id) } } : {}), ...(locked.has(e.id) ? { locked: true as const } : {}),
        };
      }),
    })),
  };
}

/** Runs the entry a person picked, with the Metrics they chose for its Slots and its settings, through its Takeaway rule. Anything that is not theirs to use is refused in the same words. */
export async function runPicker(actor: Actor, request: unknown, opts: { /** A saved analysis run again (spec 0100 decision 14): a person for themselves gets the result without the offered inputs that are gone, said in words. */ saved?: boolean; /** The question of a Heads-up (always free, spec 0116): not held to the plan. */ headsUp?: boolean } = {}): Promise<PickerRun> {
  const r = (typeof request === "object" && request !== null && !Array.isArray(request) ? request : {}) as { entry?: unknown; slots?: unknown; settings?: unknown };
  const entry = entryOf(r.entry);
  if (!entry) return { ok: false, message: "Ziffr does not know that Method." };
  // The plan, before anything is read (spec 0116): a paid question is refused in the plan sentence. No Metric ids are passed on purpose:
  // an Offered Metric is not in this Workspace's list, and the one plan sentence for every id keeps a hidden Metric from being told apart.
  // A saved result is read, not run anew, and a Heads-up question is free.
  if (!opts.saved && !opts.headsUp) {
    try {
      await assertAnalysisAllowed(actor, entry.id);
    } catch (e) {
      if (e instanceof Forbidden) return { ok: false, message: e.message };
      throw e;
    }
  }
  const slotIds = readSlotIds(entry, r.slots);
  if (!slotIds.ok) return slotIds;
  const settings = readSettings(entry, r.settings);
  if (!settings.ok) return settings;
  let ids = slotIds.ids;
  const all = Object.values(ids).flat();
  const { world, visible, lengths } = await load(actor, all);
  const missing = all.filter((i) => !visible.has(i));
  let usedNotes: string[] = [];
  if (missing.length) {
    // An offered Metric the person has on their own canvas whose Offer has ended says so; anything else is the one plain refusal.
    const mine = await offeredOnMyCanvas(actor, missing);
    if (!missing.every((i) => mine.has(i))) return { ok: false, message: opts.saved ? NOT_AVAILABLE_SAVED : NOT_AVAILABLE };
    // A saved analysis degrades (reduceSlots, the one reduced result): only offered rows of the person's own canvas may drop out, never an own Metric.
    const own = opts.saved ? new Set((await getMetrics(actor.workspaceId)).map((m) => m.id)) : null;
    const reduced = own && !missing.some((i) => own.has(i)) ? reduceSlots(entry.slots, ids, new Set(missing)) : null;
    if (!reduced) return { ok: false, message: opts.saved ? NOT_AVAILABLE_SAVED : NO_LONGER_AVAILABLE };
    ids = reduced;
    usedNotes = [inputsUsedNote(all.length - missing.length, all.length)];
  }
  const slots = Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.map((i) => visible.get(i)!)]));
  const used = Object.values(slots).flat();
  // Only after the visibility filter, so a Metric the person may not see is never named. runPicker passes no Metric ids to the gate (see above), so the Rating rule is held here (spec 0122); a Heads-up question runs through here too.
  if (used.some((m) => m.kind === "rating")) return { ok: false, message: RATING_NOT_ANALYSED };
  const refused = offeredRefusal(entry.id, used);
  if (refused) return { ok: false, message: refused };
  const early = beside(entry, slots);
  if (early) return { ok: false, message: early };
  // The picker asks for the picture of the result (result-chart.ts): drawn from the very numbers of the sentence, of the Metrics the person chose and sees.
  const takeaway = runEntry(entry, { ...world, ctx: { ...world.ctx, charts: true } }, { slots, settings: settings.settings });
  const main = Object.values(ids).flat().slice(0, entry.widget === "correlation" ? 2 : 1);
  const periods = used[0] ? wholePoints(world, used[0]).length : 0;
  const history = periods ? sayIn("basis-history", { n: periods, span: used[0].period as Span }, world.ctx).replace(/^./, (c) => c.toUpperCase()) + "." : undefined;
  // A question asked of the Analysis Canvas and answered: the Method is not sent, only that a Takeaway was opened.
  track(actor, "takeaway_opened");
  return {
    ok: true,
    entry: entry.id,
    history,
    takeaway: { ...takeaway, notes: [...usedNotes, ...takeaway.notes, ...windowNotes(cutOffered(used, lengths))] },
    recipe: recipeFileOf(entry, slots.held?.length, slots.drivers?.length),
    // Judged on the inputs picked, not only on those left after a reduction: a result that dropped an offered input is no less offered.
    ...(usedNotes.length > 0 || findingRefusal(used.map((m) => ({ offered: isOfferedInput(m) }))) ? { keepRefused: FINDING_OFFERED_REFUSED } : {}),
    widget: pinnable(entry, slotIds.ids, settings.settings, main, used.some(isOfferedInput)),
  };
}

// The Widget that keeps this result. The built-in forecast and correlation Views keep their own for a run over own Metrics with nothing
// they cannot show; every other run, and every run over an Offered Metric, is a pinned analysis. The recipe is what was picked, not what
// a saved run reduced it to.
function pinnable(entry: PickerEntry, slots: Record<string, number[]>, settings: Record<string, number | string>, main: number[], offered: boolean): PinnableWidget {
  if (entry.widget && settings.ahead === undefined && !offered) return { template: entry.widget, metricIds: main, showTarget: entry.id === "reach-target" };
  const ids = [...new Set(Object.values(slots).flat())];
  return { template: "analysis", metricIds: ids, showTarget: false, analysis: { entry: entry.id, slots, settings }, ...(offered ? { offered: true as const } : {}) };
}

/** An example of one question, or why there is none. */
export type PickerExample = ({ ok: true; style: NumberStyle; yearStart: YearStart } & Example) | { ok: false; message: string };

const PERIODS: readonly Period[] = ["day", "week", "month", "quarter", "year"];

/**
 * The question run on Sample Data (method-picker-example.ts), counted at `span`. It takes no Metric id: no Metric or value of the
 * Workspace is read, only how the Workspace writes numbers, and nothing is saved.
 */
export async function exampleFor(actor: Actor, entryId: unknown, span: unknown): Promise<PickerExample> {
  const entry = entryOf(entryId);
  const at = PERIODS.find((p) => p === span);
  if (!entry || !at) return { ok: false, message: "Ziffr has no such example." };
  const style = await numberStyleOf(actor.workspaceId);
  return { ok: true, style, yearStart: JANUARY, ...exampleRun(entry.id, at, style) };
}

// A Metric set beside another must be counted at the same period: both are cut at the same date, period by period.
function beside(entry: PickerEntry, slots: Record<string, Metric[]>): string | null {
  const b = slots.beside?.[0];
  return entry.id === "after-date" && b && b.period !== slots.metric[0].period ? `${b.name} is not counted at the same period as ${slots.metric[0].name}, so it cannot be set beside it.` : null;
}

/** One analysis that is ready for a Metric: its question in the Metric's words, its Takeaway, and the widget that shows the same where there is one. */
export type ReadyCard = { entry: EntryId; title: string; takeaway: Takeaway; widget: { template: "forecast" | "correlation"; metricIds: number[]; showTarget: boolean } | null };

/** The single-Metric analyses worked out for a Metric's page, in the order shown: the forecast, the usual range, whether it will reach its Target Range (only where it has one), and when it changed. */
const READY: readonly EntryId[] = ["forecast", "usual", "reach-target", "change-point"];

/**
 * What Ziffr already knows about one Metric, for its page (GLOSSARY: Metric, Method, Takeaway; ticket #988). Each analysis runs on the
 * Metric's own values and is kept only when it answers: a refusal (too few values, a flat Metric, nothing to reach) is left out and
 * nothing is said about it. At most four analyses run for a page view, each under its own work bound (work-bound.ts: WORK_BUDGET), so a
 * page can never cost more than four bounded runs. The Metric must be one the actor sees, otherwise the list is empty, the same as
 * for a Metric that does not exist.
 */
export async function readyFor(actor: Actor, metricId: unknown): Promise<ReadyCard[]> {
  const ids = readIds([metricId]);
  if (!ids) return [];
  const { world, visible } = await load(actor, ids);
  const m = visible.get(ids[0]);
  if (!m) return [];
  // A Rating is not analysed (spec 0122): its Steps are labels, not amounts.
  if (m.kind === "rating") return [];
  const fact = factOf(world, m, [m]);
  // The Takeaway is free; keeping it as a Widget works the question out again, which needs the plan.
  const locked = await lockedAnalyses(actor);
  const cards: ReadyCard[] = [];
  for (const id of READY) {
    const entry = entryOf(id)!;
    if (id === "reach-target" && !fact.hasTarget) continue;
    const takeaway = runEntry(entry, world, { slots: { metric: [m] }, settings: {} });
    if (takeaway.kind !== "answer") continue;
    cards.push({ entry: id, title: questionFor(id, { metric: m.name }, entry.name), takeaway, widget: entry.widget && !locked.has(id) ? { template: entry.widget, metricIds: [m.id], showTarget: id === "reach-target" } : null });
  }
  return cards;
}

/** A question the selection can be asked: the entry, and where it needs other numbers the person has not picked, which could serve. */
export type OfferedQuestion = EntryView & { ask?: { slot: string; many: { min: number; max: number }; candidates: number[] } };

/**
 * The questions for the numbers a person picked (spec 0153): only those that fit and that the plan includes. A question that needs
 * further numbers (what affects it, the third one held) is listed when some of `others` could serve, and names them to be chosen.
 * Visibility: `others` go through the same load as the picked ones, so an id the person does not see is never a candidate.
 */
export async function questionsFor(actor: Actor, picked: unknown, others: unknown): Promise<{ picked: PickerList["canvas"]; questions: OfferedQuestion[]; short?: EntryView }> {
  const list = await listPicker(actor, picked);
  const on = list.canvas.map((m) => m.id);
  if (!on.length) return { picked: [], questions: [] };
  const more = (readIds(others) ?? []).filter((i) => !on.includes(i));
  const { world, visible } = await load(actor, [...on, ...more]);
  const canvas = on.flatMap((i) => visible.get(i) ?? []);
  const questions: OfferedQuestion[] = [];
  let short: EntryView | undefined;
  for (const e of list.groups.flatMap((g) => g.entries)) {
    if (e.locked) continue;
    if (e.fit.ok) {
      // A question that leaves one of the picked numbers out is not about this selection.
      const used = new Set(Object.values(e.defaults).flat());
      if (on.every((i) => used.has(i))) questions.push(e);
      continue;
    }
    if (e.short) short ??= e;
    const slot = e.slots.find((s) => s.many && !s.optional && ["drivers", "others", "held"].includes(s.id));
    if (!slot?.many) continue;
    const candidates = more.filter((id) => {
      const m = visible.get(id);
      if (!m) return false;
      const both = [...canvas, m];
      return fitList(both.map((x) => factOf(world, x, both))).some((f) => f.entry === e.id && f.ok);
    });
    if (!candidates.length) continue;
    const m = visible.get(candidates[0])!;
    const both = [...canvas, m];
    const fit = fitList(both.map((x) => factOf(world, x, both))).find((f) => f.entry === e.id)!;
    const defaults = defaultsOf(entryOf(e.id)!, both.map((x) => x.id), fit);
    questions.push({ ...e, fit, defaults, ask: { slot: slot.id, many: slot.many, candidates } });
  }
  return { picked: list.canvas, questions, ...(questions.length ? {} : { short }) };
}
