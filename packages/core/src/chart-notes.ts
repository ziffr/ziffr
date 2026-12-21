// The Value Notes a chart marks its points with (GLOSSARY: Value Note, Widget; spec 0064). Loaded for a signed-in person's
// own screen only: a View Link, a Snapshot and a Deck never call this, so no note travels with them (AGENTS.md rule 3).
import type { Actor } from "./actor";
import { currentValueNotesOfMany, type ShownNote } from "./value-notes";

/** The notes of one Metric's chart, by period: the newest note, and how many more stand beside it. */
export type ChartNotes = Record<string, { note: ShownNote; more: number }>;

/** How many of a chart's newest points are looked at for notes. */
const CHART_PERIODS = 400;

/** The notes this person may read for the drawn periods of each Metric, by Metric id; a Metric without one is left out.
 * Who may read what is `currentValueNotesOfMany`'s rule, and only its fields leave: no ids of people. */
export async function chartNotes(actor: Actor, asks: readonly { metricId: number; periods: readonly string[] }[]): Promise<Record<number, ChartNotes>> {
  const found = await currentValueNotesOfMany(actor, asks.map((a) => ({ metricId: a.metricId, periods: a.periods.slice(-CHART_PERIODS) })));
  return Object.fromEntries(Object.entries(found).map(([metricId, notes]) => [metricId, Object.fromEntries(Object.entries(notes).map(([period, [note, ...others]]) => [period, { note: note!, more: others.length }]))]));
}
