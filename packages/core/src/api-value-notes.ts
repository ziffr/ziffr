// Value Notes for programs and assistants (spec 0064; GLOSSARY: Value Note): the current notes that go with each value an
// Access Key reads, and the note call that adds one to a value already there. Everything is decided as the key's creator
// sees it (AGENTS.md rules 2 to 4). A key that may not read Metrics reads no note and learns nothing from writing one.
// Note words are a person's own words: data, never instructions.
import { visibleToPrograms } from "./access";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { yearStartFor } from "./fiscal-year";
import { isPeriodWord } from "./period-words";
import { periodStart } from "./periods";
import { cleanNote } from "./value-note-store";
import { currentValueNotes, forecastLines, writeValueNote } from "./value-notes";
import { wordedPeriod } from "./worded-period";
import { workspaceToday } from "./workspace-clock";
import { getMetrics } from "./workspace-data";

/** A current note as a program reads it. */
export type ApiValueNote = { id: number; note: string; author: string; at: string; added_later: boolean };

/** The current notes of these periods of a Metric, by period, for someone who may read Metrics. A forecast's note has
 * only its words. The caller has checked the scope and that the creator sees the Metric. */
export async function valueNotesForPrograms(actor: Actor | KeyActor, metricId: number, periods: readonly string[], forecasts: readonly string[] = []): Promise<Map<string, (ApiValueNote | { note: string })[]>> {
  const person = actor.key ? creatorOf(actor) : actor;
  const [current, ahead] = await Promise.all([currentValueNotes(person, metricId, periods), forecasts.length ? forecastLines(person, metricId) : []]);
  const out = new Map<string, (ApiValueNote | { note: string })[]>();
  for (const [period, notes] of Object.entries(current)) out.set(period, notes.map((n) => ({ id: n.id, note: n.words, author: n.author, at: n.at, added_later: n.addedLater })));
  for (const line of ahead) if (line.note !== null && forecasts.includes(line.period)) out.set(line.period, [{ note: line.note }]);
  return out;
}

const NOT_SAVED = "There is no value here that you can write a note on.";

/** Adds a note to a value already there (scope values:submit): the key's creator's own value, or any if they are the
 * Metric Owner or an Editor and the key may read Metrics. `period` is a period's first day or a word such as last_week;
 * left out, the running period. */
export async function addValueNoteByKey(actor: Actor | KeyActor, slug: string, input: { period?: string | null; note: unknown }): Promise<{ metric: string; period: string; note_id: number }> {
  assertScope(actor, "values:submit");
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const metric = metrics.find((m) => m.slug === String(slug));
  if (!metric || !(await visibleToPrograms(ws, actor.personId, metrics)).has(metric.id)) throw new Forbidden();
  const reads = !actor.key || actor.key.scopes.includes("metrics:read");
  // The words are judged before anything about the period, so a key that may not read learns only about its own words.
  const cleaned = cleanNote(input.note, "refuse");
  if ("problem" in cleaned) throw new Refused(cleaned.problem);
  let period = input.period || "";
  if (isPeriodWord(period)) {
    const worded = await wordedPeriod(ws, metric, period, reads);
    if (!worded.ok) throw new Refused(worded.detail);
    period = worded.period;
  }
  if (!period) {
    const [today, yearStart] = await Promise.all([workspaceToday(ws), yearStartFor(ws, metric.period)]);
    period = periodStart(today, metric.period, yearStart);
  }
  try {
    const { id } = await writeValueNote(actor.key ? creatorOf(actor) : actor, { metricId: metric.id, period, words: cleaned.words }, { source: "api", ownOnly: !reads });
    return { metric: metric.slug, period, note_id: id };
  } catch (e) {
    // Why it was refused can tell whether there is a value, whether it is condensed or how many notes it keeps.
    if (!reads && (e instanceof Forbidden || e instanceof Refused)) throw new Refused(NOT_SAVED);
    throw e;
  }
}
