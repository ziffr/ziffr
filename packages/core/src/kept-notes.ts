// The Value Notes a copy or an outside reader carries (GLOSSARY: Value Note, Snapshot, View Link, Slide Element; spec 0064).
// Who may read a note is the rule of value-notes.ts: this file only asks it, for the periods a copy shows, and cuts what was
// kept down to what the reader may see now. Removed, deleted and proposed notes are never captured (AGENTS.md rule 3).
import type { Actor } from "./actor";
import { nameHider } from "./hide-names";
import { peopleToHide } from "./submissions";
import { currentValueNotesOfMany, periodsSeenBy, type ShownNote } from "./value-notes";
import type { CanvasData, Metric, Point } from "./types";

/** A note as a copy keeps it. `changed` is added when the copy is read, never stored: the note was corrected or removed since. */
export type KeptNote = ShownNote & { changed?: boolean };

/** Kept notes by Metric id, then period, newest first. */
export type KeptNotes = Record<number, Record<string, KeptNote[]>>;

/** How many of a series' newest periods are looked at for notes, as for a chart's marks (chart-notes.ts). */
const PERIODS = 400;

const asks = (metrics: readonly Pick<Metric, "id" | "slug">[], series: Record<string, Point[]>) =>
  metrics.map((m) => ({ metricId: m.id, periods: (series[m.slug] ?? []).map((p) => p.period).slice(-PERIODS) })).filter((a) => a.periods.length);

/** The current notes this person may read for the periods these series show; undefined where there are none. */
export async function captureNotes(actor: Actor, metrics: readonly Pick<Metric, "id" | "slug">[], series: Record<string, Point[]>): Promise<KeptNotes | undefined> {
  const found = await currentValueNotesOfMany(actor, asks(metrics, series));
  // "Written when it showed" is a number the taker may see and another reader may not (a Total counts per person): it is
  // never kept, and is worked out again for each reader.
  const kept = Object.entries(found).flatMap(([id, periods]) => Object.keys(periods).length ? [[id, Object.fromEntries(Object.entries(periods).map(([p, rows]) => [p, rows.map((n) => ({ ...n, writtenWhenItShowed: null }))]))] as const] : []);
  return kept.length ? (Object.fromEntries(kept) as KeptNotes) : undefined;
}

/** Only the notes of periods these series still show: a copy opened later may show fewer than it kept (an ended Offer,
 * retention, a narrower Share). The one rule for Snapshots and every kind of View Link. */
export function notesInSeries(notes: KeptNotes, data: Pick<CanvasData, "metrics" | "series">): KeptNotes {
  return Object.fromEntries(data.metrics.flatMap((m) => {
    const periods = Object.entries(notes[m.id] ?? {}).filter(([period, rows]) => rows.length && (data.series[m.slug] ?? []).some((p) => p.period === period));
    return periods.length ? [[m.id, Object.fromEntries(periods)] as const] : [];
  }));
}

/** A copy's notes for one reader: only of periods the shown series hold and whose note they may read now; a Guest reads no
 * names (not the author, not in the words). Each note says whether it changed since. With `dropRemoved` (an outside
 * reader of a copy read live, such as a Snapshot's link) a note removed since is left out. */
export async function notesForReader(actor: Pick<Actor, "personId" | "workspaceId"> & { role?: Actor["role"]; key?: Actor["key"] }, notes: KeptNotes | undefined, data: Pick<CanvasData, "metrics" | "series">, opts: { dropRemoved?: boolean } = {}): Promise<KeptNotes | undefined> {
  if (!notes || actor.key) return undefined;
  const reader = actor as Actor;
  const gated = notesInSeries(notes, data);
  const shown = data.metrics.filter((m) => gated[m.id]);
  const inSeries = (m: Metric) => Object.keys(gated[m.id]!);
  const [current, hidden, seen] = await Promise.all([
    currentValueNotesOfMany(reader, shown.map((m) => ({ metricId: m.id, periods: inSeries(m) }))),
    actor.role === "guest" ? peopleToHide(actor.workspaceId) : Promise.resolve([]),
    Promise.all(shown.map(async (m) => [m.id, await periodsSeenBy(actor, m.id, inSeries(m))] as const)),
  ]);
  const hide = actor.role === "guest" ? nameHider(hidden.filter((p) => p.id !== actor.personId)) : null;
  const out: KeptNotes = {};
  for (const m of shown) {
    const may = new Map(seen).get(m.id)!;
    for (const period of inSeries(m)) {
      if (!may.has(period)) continue;
      const now = current[m.id]?.[period] ?? [];
      const rows = notes[m.id]![period]!.flatMap((n): KeptNote[] => {
        const words = hide ? hide(n.words) : n.words;
        const still = now.find((c) => c.id === n.id);
        if (opts.dropRemoved && !still) return [];
        return [{ ...n, words, writtenWhenItShowed: still?.writtenWhenItShowed ?? null, ...(hide ? { author: "Someone", correctedBy: null } : {}), ...(still?.words === words ? {} : { changed: true }) }];
      });
      if (rows.length) (out[m.id] ??= {})[period] = rows;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** A copy's Goal tile notes for an outside reader of a copy read live, as `dropRemoved` above: the words stay only while
 * the Value Note they were taken from still stands for this person. Without it the entry keeps its period and no words. */
export async function goalsStillNoted(actor: Pick<Actor, "personId" | "workspaceId">, goals: NonNullable<CanvasData["goals"]>): Promise<NonNullable<CanvasData["goals"]>> {
  const asks = Object.entries(goals).flatMap(([id, g]) => (g.note && g.period ? [{ metricId: Number(id), periods: [g.period] }] : []));
  const current = await currentValueNotesOfMany(actor as Actor, asks);
  return Object.fromEntries(Object.entries(goals).map(([id, g]) => {
    const still = !g.note || (current[Number(id)]?.[g.period ?? ""] ?? []).some((n) => n.id === g.noteId);
    return [id, still ? g : { ...g, note: null }];
  }));
}

/** What leaves with a View Link: no note ids, and with "Show names" off no author (the words are hidden with the rest). */
export function notesForLink(notes: KeptNotes, showNames: boolean): KeptNotes {
  return Object.fromEntries(Object.entries(notes).map(([id, periods]) => [id, Object.fromEntries(Object.entries(periods).map(([period, rows]) => [period, rows.map((n) => ({ ...n, id: 0, writtenWhenItShowed: null, ...(showNames ? {} : { author: "", correctedBy: null }) }))]))]));
}
