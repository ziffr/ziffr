// The Value Notes a chart marks its points with (GLOSSARY: Value Note, Widget; spec 0064). Loaded for a signed-in person's
// own screen only: a View Link, a Snapshot and a Deck never call this, so no note travels with them (AGENTS.md rule 3).
import type { Actor } from "./actor";
import { currentValueNotes, type ShownNote } from "./value-notes";

/** The notes of one Metric's chart, by period: the newest note, and how many more stand beside it. */
export type ChartNotes = Record<string, { note: ShownNote; more: number }>;

/** How many of a chart's newest points are looked at for notes. */
const CHART_PERIODS = 400;

/** The notes this person may read for the drawn periods of each Metric, by Metric id; a Metric without one is left out.
 * Who may read what is `currentValueNotes`'s rule, and only its fields leave: no ids of people. */
export async function chartNotes(actor: Actor, asks: readonly { metricId: number; periods: readonly string[] }[]): Promise<Record<number, ChartNotes>> {
  const found = await Promise.all(asks.map(async ({ metricId, periods }) => {
    const notes = periods.length ? await currentValueNotes(actor, metricId, periods.slice(-CHART_PERIODS)) : {};
    return [metricId, Object.fromEntries(Object.entries(notes).map(([period, [note, ...others]]) => [period, { note: note!, more: others.length }]))] as const;
  }));
  return Object.fromEntries(found.filter(([, n]) => Object.keys(n).length));
}
