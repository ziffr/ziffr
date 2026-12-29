// What a person may do with Value Notes (GLOSSARY: Value Note; spec 0064): read the notes of a period, or of several
// periods for a list, and write, correct, remove and delete them for good. Whoever sees a period's value reads its
// notes and nobody else, decided here on every call. Whoever sent a value writes on their own; the Metric Owner and
// Editors write on any period. Reads one Workspace only and sends only words, numbers, names and times of the periods
// asked for.
import { currentForecasts } from "./forecast-values";
import { db } from "./db";
import { creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { peopleFor, seriesFor, visibleMetricIds } from "./access";
import { ARCHIVED_REFUSAL } from "./archived-metrics";
import { audit } from "./audit-log";
import { condensedOn, condensedRefusal } from "./condensed-values";
import type { SourceId } from "./types";
import { refuseInDemo } from "./demo";
import { DEMO_WORKSPACE_ID } from "./team";
import { yearStartOf } from "./fiscal-year";
import { nameHider } from "./hide-names";
import { canEditMetric } from "./metrics";
import { periodStart } from "./periods";
import { openRows } from "./sealed-columns";
import { firstSentence } from "./goal-tile";
import { isSealed } from "./workspace-keys";
import { isLocked, peopleToHide } from "./submissions";
import { scrubGoalWords } from "./goal-words-scrub";
import { restsOnTotal } from "./totals";
import { addEntry, cleanNote, isPast, noteEntries, noteStates, noteThreads, NOTES_FULL, NOTES_PER_PERIOD, wordsShown, type NoteEntry, type NoteThread, saidOfAtWrite } from "./value-note-store";
import { allRows, getMetrics, mustRead } from "./workspace-data";
import type { Metric, Point } from "./types";

/** A note as it stands now, for one reader. */
export type ValueNote = {
  id: number;
  words: string;
  /** Who wrote it, by name; "Someone" for a Guest about anyone else. After a correction, who wrote it first. */
  author: string;
  /** Who corrected it last, when somebody did. */
  correctedBy: string | null;
  at: string;
  source: string;
  addedLater: boolean;
  /** For a calculated value that has changed since: the number it showed when the note was written. */
  writtenWhenItShowed: number | null;
  mayCorrect: boolean;
  mayRemove: boolean;
  mayDeleteForGood: boolean;
};

/** One entry of a period's history, in the order it happened. */
export type ValueNoteEntry = {
  noteId: number;
  kind: NoteEntry["kind"];
  /** Null for a removal, and for every entry of a note removed or deleted for good. */
  words: string | null;
  saidOf: number | null;
  /** Who wrote this entry; on a removal, who removed the note. */
  author: string;
  at: string;
  source: string;
  addedLater: boolean;
  replaced: boolean;
  deletedForGood: boolean;
};

/** The notes of one period: the current ones, newest first, the whole history, and what the reader may do here beyond
 * changing a note they are shown: write a new one, and (the Metric Owner) delete any note's words for good. */
export type PeriodNotes = { current: ValueNote[]; history: ValueNoteEntry[]; mayWrite: boolean; mayDeleteForGood: boolean };

/** A current note as a list shows it, where nothing is changed: only what is read. */
export type ShownNote = Pick<ValueNote, "id" | "words" | "author" | "correctedBy" | "at" | "addedLater" | "writtenWhenItShowed">;

type Contribution = { id: number; submitter_id: string | null; entered_by: string | null; value: number };
type Seen = {
  metric: Metric;
  /** The values sent for the period; none for a calculated Metric. */
  contributions: Contribution[];
  /** What a calculated Metric shows this person for the period; null for a Metric that takes values. */
  calculated: number | null;
};
/** A period in sight, and whether the actor is the Metric Owner or an Editor (asked only where something may be written). */
type Sight = Seen & { editor: boolean };

// The most periods one list asks for: a Metric's history panel shows far fewer.
const PERIODS_PER_LIST = 400;
// The most periods one request names: they travel in its address, which has a limit.
const PERIODS_PER_REQUEST = 100;
// The chat mark counts the notes of this many of a Metric's newest periods with a note.
const COUNTED_PERIODS = 100;
const chunked = <T,>(of: readonly T[], size: number) => Array.from({ length: Math.ceil(of.length / size) }, (_, n) => of.slice(n * size, (n + 1) * size));
const isDay = (p: unknown): p is string => typeof p === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p) && !Number.isNaN(Date.parse(`${p}T00:00:00Z`));

// What a person may see of these periods of some Metrics, by Metric id and period; a period whose value they may not see is
// not in it. This is the whole rule of who reads notes: a Metric they see; for a calculated one (Derived Metric, Total) a number
// they are shown for that period, which a Total or what reads it withholds from someone who may not see what is added up.
// Each read is one for all the Metrics asked, and what leaves is still cut per Metric and per period.
// With `drawn` (the series the caller already worked out for this person) no value is read or opened: a calculated
// Metric's periods come from it, and of the values sent only that there is one (their `value` here is NaN).
async function sightsOfMany(actor: Actor, asks: readonly { metricId: unknown; periods: readonly unknown[] }[], drawn?: Record<string, Point[]>): Promise<Map<number, Map<string, Seen>>> {
  const out = new Map<number, Map<string, Seen>>();
  if (actor.key) return out;
  const wantedIds = asks.filter((a) => typeof a.metricId === "number" && Number.isSafeInteger(a.metricId));
  if (!wantedIds.length) return out;
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const [visible, yearStart] = await Promise.all([visibleMetricIds(ws, actor.personId, metrics), yearStartOf(ws)]);
  const found: { metric: Metric; asked: Set<string> }[] = [];
  for (const a of wantedIds) {
    const metric = metrics.find((m) => m.id === a.metricId);
    if (!metric || !visible.has(metric.id)) continue;
    const asked = [...new Set(a.periods.filter(isDay).filter((p) => periodStart(p, metric.period, yearStart) === p))].slice(0, PERIODS_PER_LIST);
    if (asked.length) found.push({ metric, asked: new Set(asked) });
  }
  for (const x of found) out.set(x.metric.id, new Map());

  const calculated = found.filter((x) => x.metric.formula && !x.metric.inputs_withheld);
  if (calculated.length) {
    const series = drawn ?? (await seriesFor(ws, metrics, visible, calculated.map((x) => x.metric.id))).series;
    for (const { metric, asked } of calculated) for (const point of series[metric.slug] ?? []) if (asked.has(point.period)) out.get(metric.id)!.set(point.period, { metric, contributions: [], calculated: point.value });
  }

  const sent = new Map(found.filter((x) => !x.metric.formula).map((x) => [x.metric.id, x]));
  if (!sent.size) return out;
  const ids = [...sent.keys()];
  const periods = [...new Set([...sent.values()].flatMap((x) => [...x.asked]))];
  const rows = (await Promise.all(chunked(periods, PERIODS_PER_REQUEST).map((some) => allRows<Record<string, unknown>>((from, to) => {
    const query = db().from("observations").select((drawn ? "id, metric_id, period_start, submitter_id, entered_by" : "id, metric_id, period_start, value, value_sealed, submitter_id, entered_by") as "id, metric_id, period_start, value, value_sealed, submitter_id, entered_by").eq("workspace_id", ws).in("metric_id", ids).in("period_start", some);
    return mustRead<Record<string, unknown>>((drawn ? query.or("value.not.is.null,value_sealed.not.is.null") : query).order("created_at").order("id").range(from, to), "The values could not be read.");
  })))).flat();
  // A Guest is never shown a value waiting for approval or rejected, nor a note's sight of it (AGENTS.md rule 3, spec 0107).
  // The order matters: what is held is read AFTER the values, never beside them. A value sent for approval between the two reads
  // is then already held when we ask; read first or together, it could pass as published.
  const held = actor.role === "guest"
    ? await allRows<Record<string, unknown>>((from, to) => mustRead<Record<string, unknown>>(db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", ids).or("state.eq.approval,rejected.eq.true").order("metric_id").order("period_start").range(from, to), "The periods could not be read. Try again in a moment."))
    : [];
  const hidden = new Set(held.map((r) => noteKey(Number(r.metric_id), String(r.period_start))));
  for (const o of drawn ? rows : ((await openRows("observations", ws, rows, "display")) as Record<string, unknown>[])) {
    const x = sent.get(Number(o.metric_id));
    const period = String(o.period_start);
    if (!x || !x.asked.has(period) || (!drawn && typeof o.value !== "number") || hidden.has(noteKey(x.metric.id, period))) continue;
    const seen = out.get(x.metric.id)!;
    const s = seen.get(period) ?? { metric: x.metric, contributions: [], calculated: null };
    s.contributions.push({ id: Number(o.id), submitter_id: o.submitter_id as string | null, entered_by: o.entered_by as string | null, value: drawn ? NaN : (o.value as number) });
    seen.set(period, s);
  }
  return out;
}

// The same for one Metric.
async function sightsOf(actor: Actor, metricId: unknown, periods: readonly unknown[]): Promise<Map<string, Seen>> {
  return (await sightsOfMany(actor, [{ metricId, periods }])).get(metricId as number) ?? new Map();
}

/** The periods (of those asked) of one Metric whose value this person may see: the same rule as for reading a note, so what a copy kept of a
 * period's note goes only to a reader who would be shown that period's note live (a Guest never one of a value waiting for approval). */
export async function periodsSeenBy(actor: Pick<Actor, "personId" | "workspaceId"> & { role?: Actor["role"] }, metricId: number, periods: readonly string[]): Promise<Set<string>> {
  return new Set((await sightsOf({ role: "member", ...actor } as Actor, metricId, periods)).keys());
}

// What a person may see of one period, or null when they may not see its value.
async function sightOf(actor: Actor, metricId: unknown, period: unknown): Promise<Sight | null> {
  const seen = isDay(period) ? (await sightsOf(actor, metricId, [period])).get(period) : undefined;
  return seen ? { ...seen, editor: await canEditMetric(actor, seen.metric.id) } : null;
}

// A note stands while its value does: on a calculated Metric always, else while the contribution it is about is there.
const stands = (s: Seen, t: NoteThread) => !isPast(t) && (s.metric.formula ? true : s.contributions.some((c) => c.id === t.first.observation_id));

// Names and words as this person reads them. A Guest is told only their own name (peopleFor), and no Feed's, neither
// as an author nor inside the words.
async function readerOf(actor: Actor): Promise<{ me: string; admin: boolean; who: (id: string) => string; hide: (text: string) => string }> {
  const ws = actor.workspaceId;
  const guest = actor.role === "guest";
  const [inWorkspace, { data: feeds }, hidden] = await Promise.all([
    peopleFor(actor),
    guest ? Promise.resolve({ data: [] }) : db().from("feeds").select("person_id, name").eq("workspace_id", ws),
    guest ? peopleToHide(ws) : Promise.resolve([]),
  ]);
  const names = new Map<string, string>([...(feeds ?? []).map((f) => [f.person_id as string, f.name as string] as const), ...inWorkspace.map((p) => [p.id, p.name] as const)]);
  return {
    me: actor.personId,
    admin: actor.role === "owner" || actor.role === "admin",
    who: (id) => names.get(id) ?? (guest ? "Someone" : "A former member"),
    hide: guest ? nameHider(hidden.filter((p) => p.id !== actor.personId)) : (text) => text,
  };
}

/** What a period's forecast says beside its number (GLOSSARY: Forecast): its Value Note, and a value that waits for
 * Approval. */
export type ForecastLine = { period: string; note: string | null; waiting: number | null };

/** The forecasts of one Metric that have a note or wait for Approval, for a person who sees the Metric; empty for anyone
 * else and for an Access Key. A Guest is told nothing that waits for Approval, as for actual values, and no names in a
 * note. */
export async function forecastLines(actor: Actor, metricId: number): Promise<ForecastLine[]> {
  const ws = actor.workspaceId;
  if (actor.key || !(await visibleMetricIds(ws, actor.personId, await getMetrics(ws))).has(metricId)) return [];
  const found = (await currentForecasts(ws, [metricId], {}, { held: true })).filter((f) => (f.held ? actor.role !== "guest" : f.note !== null));
  if (!found.length) return [];
  const reader = await readerOf(actor);
  return found.map((f) => ({ period: f.period, note: f.note === null ? null : reader.hide(f.note), waiting: f.held ? f.value : null }));
}

// Whether this person is told the number a note was said of. An earlier sum of a Total (or of a formula that reads
// one) may have counted a Metric they were never shown, so there only the Metric Owner is told it.
// Nor is anyone but an Owner, an Admin or the Metric Owner told the number of a value that is no longer a current one
// (replaced, or never approved: a replaced value may have been held or rejected, and a note keeps what it was said of).
const toldNumbers = (s: Seen, who: { me: string; admin: boolean }, observationId: number | null) =>
  (!restsOnTotal(s.metric) || s.metric.owner_id === who.me)
  && (who.admin || s.metric.owner_id === who.me || observationId === null || s.contributions.some((c) => c.id === observationId));

// The part of a current note that is read, in this reader's names and words.
const shownNote = (s: Seen, t: NoteThread, reader: Awaited<ReturnType<typeof readerOf>>): ShownNote => ({
  id: t.first.id, words: reader.hide(t.latest.words ?? ""), author: reader.who(t.first.author_id), correctedBy: t.latest.id === t.first.id ? null : reader.who(t.latest.author_id),
  at: t.latest.created_at, addedLater: t.latest.added_later,
  writtenWhenItShowed: s.calculated !== null && t.first.said_of !== s.calculated && toldNumbers(s, reader, t.first.observation_id) ? t.first.said_of : null,
});

/** The notes of one Metric's period for a person who sees its value; null for anyone else, so that a period that is
 * not theirs reads like one that is not there. A Guest reads no names, neither as authors nor in the words. With
 * `currentOnly` the history is left empty, for a page that shows the current notes alone: what it does not show is not
 * sent to its browser. */
export async function periodValueNotes(actor: Actor, metricId: number, period: string, { currentOnly = false } = {}): Promise<PeriodNotes | null> {
  const s = await sightOf(actor, metricId, period);
  if (!s) return null;
  const ws = actor.workspaceId;
  // The demo takes no notes (refuseInDemo below), so it offers no way to change one.
  const demo = ws === DEMO_WORKSPACE_ID;
  const owner = !demo && actor.role !== "guest" && s.metric.owner_id === actor.personId;
  const writable = !demo && !s.metric.archived_at && !(await condensedOn(ws, s.metric.id, period));
  // A new note goes on a value of their own, or on any for the owner and Editors; on a calculated Metric only theirs.
  const mayWrite = writable && (s.metric.formula ? s.editor : s.contributions.some((c) => mayWriteOn(actor, s, c)));
  const threads = noteThreads(await noteEntries(ws, s.metric.id, period));
  if (!threads.length) return { current: [], history: [], mayWrite, mayDeleteForGood: owner };
  const reader = await readerOf(actor);
  const current = threads.filter((t) => stands(s, t)).map((t): ValueNote => {
    const may = writable && (s.editor || t.first.author_id === actor.personId);
    return { ...shownNote(s, t, reader), source: t.latest.source, mayCorrect: may, mayRemove: may, mayDeleteForGood: owner };
  });
  const history = currentOnly ? [] : threads.flatMap((t) => t.entries.map((e): ValueNoteEntry => {
    const words = wordsShown(e, t);
    return { noteId: t.first.id, kind: e.kind, words: words === null ? null : reader.hide(words), saidOf: toldNumbers(s, reader, t.first.observation_id) ? e.said_of : null, author: reader.who(e.author_id), at: e.created_at, source: e.source, addedLater: e.added_later, replaced: t.replaced, deletedForGood: t.erased };
  }));
  return { current, history: history.sort((a, b) => a.at.localeCompare(b.at)), mayWrite, mayDeleteForGood: owner };
}

/** The current notes of several periods of one Metric, by period, newest first, for a list such as a Metric's history.
 * A period without a note, or whose value this person may not see, is not in the answer. */
export async function currentValueNotes(actor: Actor, metricId: number, periods: readonly string[]): Promise<Record<string, ShownNote[]>> {
  return (await currentValueNotesOfMany(actor, [{ metricId, periods }]))[metricId] ?? {};
}

// The notes that stand for this person in these periods, by Metric: one read of the notes of all of them, which decides
// nothing; what is in sight is then decided by `sightsOfMany`, and only asked for periods that have a note.
async function standingOfMany(actor: Actor, asks: readonly { metricId: number; periods: readonly string[] }[]) {
  const asked = asks.filter((a) => Number.isSafeInteger(a.metricId) && a.periods.length);
  if (actor.key || !asked.length) return [];
  // A few periods are asked for by name, so that only their words are read; many would not fit in the request.
  const periods = [...new Set(asked.flatMap((a) => a.periods))].filter(isDay);
  if (!periods.length) return [];
  const entries = await noteEntries(actor.workspaceId, [...new Set(asked.map((a) => a.metricId))], periods.length <= PERIODS_PER_REQUEST ? periods : undefined);
  if (!entries.length) return [];
  const byMetric = new Map<number, typeof entries>();
  for (const e of entries) (byMetric.get(e.metric_id) ?? byMetric.set(e.metric_id, []).get(e.metric_id)!).push(e);
  const noted = asked.map(({ metricId, periods }) => {
    const has = new Set((byMetric.get(metricId) ?? []).map((e) => e.period_start));
    return { metricId, periods: periods.filter((p) => has.has(p)) };
  }).filter((a) => a.periods.length);
  if (!noted.length) return [];
  const sights = await sightsOfMany(actor, noted);
  return [...sights].map(([metricId, seen]) => ({
    metricId,
    standing: [...seen].map(([period, s]) => ({ period, s, threads: noteThreads((byMetric.get(metricId) ?? []).filter((e) => e.period_start === period)).filter((t) => stands(s, t)) })).filter((x) => x.threads.length),
  })).filter((x) => x.standing.length);
}

/** `currentValueNotes` for several Metrics at once, by Metric id, for a screen with many charts. The notes, and the values
 * they stand on, are each one read for all of them; what leaves is decided per Metric and period, for this person
 * (AGENTS.md rule 3). */
export async function currentValueNotesOfMany(actor: Actor, asks: readonly { metricId: number; periods: readonly string[] }[]): Promise<Record<number, Record<string, ShownNote[]>>> {
  const found = await standingOfMany(actor, asks);
  if (!found.length) return {};
  const read = await readerOf(actor);
  return Object.fromEntries(found.map(({ metricId, standing }) => [metricId, Object.fromEntries(standing.map((x) => [x.period, x.threads.map((t) => shownNote(x.s, t, read))]))] as const));
}

// Of each Metric, the periods that have a note not yet past, newest first, with those notes: by ids and state columns
// alone, before anything is decided or opened.
async function notedPeriods(ws: string, metricIds: readonly number[]): Promise<Map<number, Map<string, NoteThread[]>>> {
  const out = new Map<number, Map<string, NoteThread[]>>();
  const threads = noteThreads(await noteStates(ws, metricIds)).filter((t) => !isPast(t));
  for (const t of threads.sort((a, b) => b.first.period_start.localeCompare(a.first.period_start))) {
    const of = out.get(t.first.metric_id) ?? out.set(t.first.metric_id, new Map()).get(t.first.metric_id)!;
    (of.get(t.first.period_start) ?? of.set(t.first.period_start, []).get(t.first.period_start)!).push(t);
  }
  return out;
}

/** How many notes this person reads of each Metric's newest periods, by Metric id: the chat mark in a Widget's header.
 * Same rule as reading them (`sightsOfMany` and `stands`, AGENTS.md rule 3), with no words and no values read or opened.
 * `series` is what this person was already given for these Metrics. A program's key is answered nothing. */
export async function countNotesOfMetrics(actor: Actor, metricIds: readonly number[], series: Record<string, Point[]>): Promise<Record<number, number>> {
  if (actor.key || !metricIds.length) return {};
  const noted = await notedPeriods(actor.workspaceId, metricIds);
  const sights = await sightsOfMany(actor, [...noted].map(([metricId, of]) => ({ metricId, periods: [...of.keys()].slice(0, COUNTED_PERIODS) })), series);
  const out: Record<number, number> = {};
  for (const [metricId, seen] of sights) {
    const count = [...seen].reduce((n, [period, s]) => n + noted.get(metricId)!.get(period)!.filter((t) => stands(s, t)).length, 0);
    if (count) out[metricId] = count;
  }
  return out;
}

/** The newest `most` current notes of some Metrics, newest periods first, and whether this person may read more: what a
 * Widget's panel lists. Read a batch of periods at a time, each through `currentValueNotesOfMany` (AGENTS.md rule 3).
 * `more` is true only when a further note was read for them, never because of one they may not see. */
export async function newestNotesOfMetrics(actor: Actor, metricIds: readonly number[], most: number): Promise<{ notes: { metricId: number; period: string; note: ShownNote }[]; more: boolean }> {
  const notes: { metricId: number; period: string; note: ShownNote }[] = [];
  if (actor.key || !metricIds.length) return { notes, more: false };
  const all = [...(await notedPeriods(actor.workspaceId, metricIds))].flatMap(([metricId, of]) => [...of.keys()].map((period) => ({ metricId, period })))
    .sort((a, b) => b.period.localeCompare(a.period));
  // Whole periods go into a batch, so that the notes of one day on two Metrics are sorted together.
  for (let from = 0; from < all.length && notes.length <= most; ) {
    let to = Math.min(from + PERIODS_PER_REQUEST, all.length);
    while (to < all.length && all[to].period === all[to - 1].period) to++;
    const asks = new Map<number, string[]>();
    for (const x of all.slice(from, to)) (asks.get(x.metricId) ?? asks.set(x.metricId, []).get(x.metricId)!).push(x.period);
    const found = await currentValueNotesOfMany(actor, [...asks].map(([metricId, periods]) => ({ metricId, periods })));
    for (const [metricId, periods] of Object.entries(found)) for (const [period, shown] of Object.entries(periods)) notes.push(...shown.map((note) => ({ metricId: Number(metricId), period, note })));
    from = to;
  }
  notes.sort((a, b) => b.period.localeCompare(a.period) || b.note.at.localeCompare(a.note.at) || b.note.id - a.note.id);
  return { notes: notes.slice(0, most), more: notes.length > most };
}

/** Every note of one Metric that stands for this person, as threads, each by the same sight rule as the screen (`sightsOf`
 * and `stands`): none for a period whose value they may not see, none for a calculated Metric whose inputs are withheld,
 * none that is removed, replaced, erased or about a value no longer there. Read in pages of periods, for a file (a Workspace Export). */
export async function standingNoteThreads(actor: Actor, metricId: number): Promise<NoteThread[]> {
  return seenThreads(actor, metricId, stands);
}

// The threads of one Metric, of the periods this person may see, that `keep` takes.
async function seenThreads(actor: Actor, metricId: number, keep: (s: Seen, t: NoteThread) => boolean): Promise<NoteThread[]> {
  const entries = await noteEntries(actor.workspaceId, metricId);
  const byPeriod = new Map<string, typeof entries>();
  for (const e of entries) byPeriod.set(e.period_start, [...(byPeriod.get(e.period_start) ?? []), e]);
  const periods = [...byPeriod.keys()];
  const out: NoteThread[] = [];
  for (let n = 0; n < periods.length; n += PERIODS_PER_LIST) {
    for (const [period, s] of await sightsOf(actor, metricId, periods.slice(n, n + PERIODS_PER_LIST))) out.push(...noteThreads(byPeriod.get(period) ?? []).filter((t) => keep(s, t)));
  }
  return out;
}

/** As standingNoteThreads, and the notes of values since replaced, which stand in the history only: what a Workspace Export
 * carries. A removed or deleted note is never among them, so none of its words leaves. */
export async function noteThreadsForFile(actor: Actor, metricId: number): Promise<NoteThread[]> {
  return seenThreads(actor, metricId, (s, t) => !t.removed && !t.erased && (t.replaced || stands(s, t)));
}

/** The key of one Metric's period in what periodsWithNotes answers. */
export const noteKey = (metricId: number, period: string) => `${metricId}:${period}`;

/** Which of these periods have a note this person may read, for a mark that says so without a word of it (the Period
 * Timeline). A program's key is answered only if it may read Metrics, as its creator. */
export async function periodsWithNotes(actor: Actor | KeyActor, of: readonly { metricId: number; period: string }[]): Promise<Set<string>> {
  const found = new Set<string>();
  if (actor.key && !actor.key.scopes.includes("metrics:read")) return found;
  if (!of.length) return found;
  const person = actor.key ? creatorOf(actor) : actor;
  // Which of the Metrics have any note there at all, by ids alone, before anything is decided or opened.
  const { data, error } = await db().from("value_notes").select("metric_id").eq("workspace_id", actor.workspaceId).in("metric_id", [...new Set(of.map((x) => x.metricId))]).in("period_start", [...new Set(of.map((x) => x.period).filter(isDay))]).is("note_id", null).is("proposal", null);
  if (error) throw new Error("The notes could not be read.");
  const noted = [...new Set((data ?? []).map((r) => Number(r.metric_id)))].map((metricId) => ({ metricId, periods: of.filter((x) => x.metricId === metricId).map((x) => x.period) }));
  for (const { metricId, standing } of await standingOfMany(person, noted)) for (const x of standing) found.add(noteKey(metricId, x.period));
  return found;
}

// Nobody writes on an Archived Metric or a Condensed Value.
async function assertTakesNotes(ws: string, metric: Metric, period: string): Promise<void> {
  if (metric.archived_at) throw new Refused(ARCHIVED_REFUSAL);
  const condensed = await condensedOn(ws, metric.id, period);
  if (condensed) throw new Refused(condensedRefusal(condensed));
}

/** Whether a note written now says "added later": the period is locked, or its value was approved. */
export async function isAfterApprovalOrLock(ws: string, metricId: number, period: string): Promise<boolean> {
  if (await isLocked(metricId, period)) return true;
  const { data, error } = await db().from("audit_events").select("id, details").eq("workspace_id", ws).eq("object_type", "metric").eq("object_id", String(metricId)).eq("kind", "approval.given").order("id", { ascending: false }).limit(500);
  if (error) throw new Error("The approvals could not be read.");
  const events = (await openRows("audit_events", ws, (data ?? []) as Record<string, unknown>[])) as { details?: { period?: string } | null }[];
  return events.some((e) => e.details?.period === period);
}

function wordsOf(input: unknown): string {
  const cleaned = cleanNote(input, "refuse");
  if ("problem" in cleaned) throw new Refused(cleaned.problem);
  return cleaned.words;
}

const NOT_YOURS = "There is no value here that you can write a note on.";

// Whose value a person writes on: their own or one they entered; the owner and Editors on any.
const mayWriteOn = (actor: Actor, s: Sight, c: Contribution) => s.editor || c.submitter_id === actor.personId || c.entered_by === actor.personId;

/** Writes a note on a period's value: the Metric Owner or an Editor on any period, anyone else on a value they sent or
 * entered (`observationId`, else their newest). On a calculated Metric only the owner and Editors. Answers the note's
 * id; the same words on the same value again add nothing. */
export async function writeValueNote(actor: Actor, input: { metricId: number; period: string; words: unknown; observationId?: number }, by: { source?: SourceId; ownOnly?: boolean } = {}): Promise<{ id: number }> {
  refuseInDemo(actor);
  const s = await sightOf(actor, input.metricId, input.period);
  if (!s) throw new Forbidden();
  const ws = actor.workspaceId;
  await assertTakesNotes(ws, s.metric, input.period);
  // With `ownOnly` (a key that may not read Metrics), an Editor's right to write on anyone's value does not apply: it
  // would tell the key that someone else's value is there.
  const own = s.contributions.filter((c) => mayWriteOn(actor, by.ownOnly ? { ...s, editor: false } : s, c));
  const target = input.observationId === undefined ? own.at(-1) : own.find((c) => c.id === input.observationId);
  if (s.metric.formula ? !s.editor || by.ownOnly || input.observationId !== undefined : !target) throw new Forbidden(NOT_YOURS);
  const words = wordsOf(input.words);
  const saidOf = await saidOfAtWrite(ws, s.metric.id, input.period, target ? target.value : s.calculated!);
  const entries = await noteEntries(ws, s.metric.id, input.period);
  const there = noteThreads(entries).find((t) => stands(s, t) && t.latest.words === words && t.latest.said_of === saidOf && t.first.observation_id === (target?.id ?? null) && (!by.ownOnly || t.first.author_id === actor.personId));
  if (there) return { id: there.first.id };
  if (entries.filter((e) => e.kind !== "removed").length >= NOTES_PER_PERIOD) throw new Refused(NOTES_FULL);
  return { id: await addEntry(ws, { metric_id: s.metric.id, period_start: input.period, note_id: null, kind: "written", observation_id: target?.id ?? null, words, said_of: saidOf, author_id: actor.personId, source: by.source ?? "web_form", added_later: await isAfterApprovalOrLock(ws, s.metric.id, input.period) }) };
}

// The Metric and period of a note of the actor's Workspace; the id comes from a browser.
async function placeOf(actor: Actor, noteId: unknown): Promise<{ metricId: number; period: string }> {
  if (typeof noteId !== "number" || !Number.isSafeInteger(noteId)) throw new Forbidden();
  const { data } = await db().from("value_notes").select("metric_id, period_start").eq("workspace_id", actor.workspaceId).eq("id", noteId).is("note_id", null).is("proposal", null).maybeSingle();
  if (!data) throw new Forbidden();
  return { metricId: Number(data.metric_id), period: String(data.period_start) };
}

// A note the actor may change: they see its value, they wrote it or are the owner or an Editor, and notes are taken.
async function changeable(actor: Actor, noteId: number): Promise<{ s: Sight; thread: NoteThread; period: string; entries: NoteEntry[] }> {
  refuseInDemo(actor);
  const { metricId, period } = await placeOf(actor, noteId);
  const s = await sightOf(actor, metricId, period);
  if (!s) throw new Forbidden();
  const entries = await noteEntries(actor.workspaceId, metricId, period);
  const thread = noteThreads(entries).find((t) => t.first.id === noteId);
  if (!thread || !(s.editor || thread.first.author_id === actor.personId)) throw new Forbidden("Only its author, the Metric's owner and Editors change a note.");
  await assertTakesNotes(actor.workspaceId, s.metric, period);
  return { s, thread, period, entries };
}

/** Corrects a note: its author, the Metric Owner or an Editor. The new words show; the earlier ones stay in the history. */
export async function correctValueNote(actor: Actor, noteId: number, input: unknown): Promise<void> {
  const { s, thread, period, entries } = await changeable(actor, noteId);
  if (!stands(s, thread)) throw new Refused("This note is part of the history now and can no longer be corrected.");
  const words = wordsOf(input);
  if (words === thread.latest.words) return;
  if (entries.filter((e) => e.kind !== "removed").length >= NOTES_PER_PERIOD) throw new Refused(NOTES_FULL);
  const ws = actor.workspaceId;
  await addEntry(ws, { metric_id: s.metric.id, period_start: period, note_id: noteId, kind: "corrected", observation_id: thread.first.observation_id, words, said_of: thread.first.said_of, author_id: actor.personId, source: "web_form", added_later: await isAfterApprovalOrLock(ws, s.metric.id, period) });
}

/** Removes a note: its author, the Metric Owner or an Editor. Its words are hidden and the history says who removed it. */
export async function removeValueNote(actor: Actor, noteId: number): Promise<void> {
  const { s, thread, period } = await changeable(actor, noteId);
  if (thread.removed) return;
  const ws = actor.workspaceId;
  await addEntry(ws, { metric_id: s.metric.id, period_start: period, note_id: noteId, kind: "removed", observation_id: thread.first.observation_id, words: null, said_of: thread.first.said_of, author_id: actor.personId, source: "web_form", added_later: false });
  // Without the words: they are in no log.
  await audit(actor, { kind: "value_note.removed", object: { type: "metric", id: s.metric.id, name: s.metric.name }, details: { period } });
}

/** Deletes a note's words for good, for something that should never have been written: the Metric Owner only, also on
 * an Archived Metric and whatever happened to the note. Every entry of it is emptied; that it was there stays. The
 * intake log never holds a note's words (a reply's note is left out of what is logged), and an open offer made from
 * them takes nothing once they are gone. A Snapshot and a frozen View Link keep a Goal tile's note extract as it was, so the note's words
 * are emptied there too (`scrubGoalWords`, the one thing that changes a Snapshot afterwards): its Step, label, figures and period stay. */
export async function deleteValueNoteForGood(actor: Actor, noteId: number): Promise<void> {
  refuseInDemo(actor);
  const ws = actor.workspaceId;
  const { metricId, period } = await placeOf(actor, noteId);
  const metrics = await getMetrics(ws);
  const metric = metrics.find((m) => m.id === metricId);
  if (actor.key || !metric || metric.owner_id !== actor.personId || actor.role === "guest" || !(await visibleMetricIds(ws, actor.personId, metrics)).has(metricId)) {
    throw new Forbidden("Only the Metric's owner deletes a note's words for good.");
  }
  const now = new Date().toISOString();
  // The first entry and then every further one of the same note. An erase that was already made keeps its time; whatever the earlier one
  // left unscrubbed in a Snapshot or frozen View Link stays marked (`scrub_pending_at`) until every copy is emptied, so asking again, or the job,
  // finishes it (`scrubGoalWords` clears the mark last).
  let marked = false; // this call is the one that erased the note (not a repeat, not a simultaneous second owner's)
  for (const column of ["id", "note_id"]) {
    const first = await db().from("value_notes").update({ words: null, erased_at: now, scrub_pending_at: now }).eq("workspace_id", ws).eq(column, noteId).is("erased_at", null).select("id");
    const rest = await db().from("value_notes").update({ words: null, scrub_pending_at: now }).eq("workspace_id", ws).eq(column, noteId).not("erased_at", "is", null).is("scrub_pending_at", null);
    if (first.error || rest.error) throw new Error("The note's words could not be deleted.");
    if (column === "id" && (first.data?.length ?? 0) > 0) marked = true;
  }
  // The audit line is written as soon as the words are gone, before the scrub: a failed scrub must not leave words erased without a record
  // (the job that finishes it writes none). Only the call that set `erased_at` writes it, so a repeat or a second owner at the same time does not.
  if (marked) await audit(actor, { kind: "value_note.deleted", object: { type: "metric", id: metricId, name: metric.name }, details: { period } });
  await scrubGoalWords(ws, metricId, noteId);
}

/** The longest note line shown beside "Last <period>: <Step>" (characters). */
export const LAST_NOTE_MAX = 120;

// One sentence of untrusted words as the line beside the last check-in: plain text, cut short; null for nothing or for words that did not open.
const lineOf = (words: unknown): string | null => (typeof words === "string" && !isSealed(words) ? firstSentence(words, LAST_NOTE_MAX) : null);

/** The note line of the check-in a signed-in person is about to answer after: the first sentence of the newest note standing on `period` of a Metric,
 * for the check-in sheet. Security: it is read by `periodValueNotes`, so the rule is the screen's own: null for a period whose value this person may not
 * see (a Guest never one waiting for approval), nothing removed, replaced or deleted for good, and a Guest's names hidden from the words. Fails closed:
 * any trouble reading is "no note", never an error on a page that works without it. */
export async function lastCheckInNote(actor: Actor, metricId: number, period: string): Promise<string | null> {
  try {
    const notes = await periodValueNotes(actor, metricId, period, { currentOnly: true });
    return lineOf(notes?.current[0]?.words);
  } catch {
    return null;
  }
}
