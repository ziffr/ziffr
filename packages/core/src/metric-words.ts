// A Metric found by a person's words, for a program that sends values for them, as an assistant does (spec 0077, #1548;
// GLOSSARY: Metric, Other Name, Access Key, Submitter). The words are matched by the one matcher that reads messages
// (capture-reading.ts), and only against the Metrics the key's creator sends values to with a Token of their own.
// Nothing is guessed and nothing is recorded here.

import { visibleMetricIds } from "./access";
import { assertScope, Refused, type Actor, type KeyActor } from "./actor";
import { creatorOf } from "./api";
import { VALUES_PER_CALL } from "./api-submissions";
import { figuresNamed, METRIC_WORDS_CHARS } from "./capture-reading";
import { namesOfSubmittedMetrics } from "./submitted-names";
import type { Period } from "./types";
import { getMetrics } from "./workspace-data";

/** How many sets of words one call may ask about: as many as the values one call may send. */
export const WORDS_PER_CALL = VALUES_PER_CALL;

/** A Metric the words fit, with what is needed to ask the person which one is meant and to send the value. */
export type MetricChoice = { slug: string; name: string; unit: string; period: Period };
/** What one set of words fits: no Metric, one, or several to choose from. */
export type WordsMatch = { words: string; metrics: MetricChoice[] };

/** For each set of words, the Metrics whose name or Other Name they are, among those the actor sends values to: first
 * those that take values from the API, and only where none of those fits the others, so that a value sent to one is
 * refused in words that say so. A key needs both metrics:read and values:submit. */
export async function metricsForWords(actor: Actor | KeyActor, words: string[]): Promise<WordsMatch[]> {
  // Visibility: every answer, "none" included, says whether a Metric is called so. A key that may only submit would
  // learn names from it that it cannot learn otherwise, so it gets no answer at all.
  assertScope(actor, "metrics:read");
  assertScope(actor, "values:submit");
  if (!Array.isArray(words) || !words.length || words.length > WORDS_PER_CALL || !words.every((w) => typeof w === "string" && w.length <= METRIC_WORDS_CHARS))
    throw new Refused(`Ask about 1 to ${WORDS_PER_CALL} sets of words, each of at most ${METRIC_WORDS_CHARS} characters.`);
  // Visibility: only the creator's own Tokens, and only Metrics they still see.
  const submitted = await namesOfSubmittedMetrics(creatorOf(actor), { own: true });
  const metrics = submitted.length ? await getMetrics(actor.workspaceId) : [];
  const visible = submitted.length ? await visibleMetricIds(actor.workspaceId, actor.personId, metrics) : new Set<number>();
  const mine = submitted.flatMap(({ metricId, name, otherNames }) => {
    const metric = metrics.find((m) => m.id === metricId);
    return metric && visible.has(metricId) ? [{ metric, name, otherNames }] : [];
  });
  const open = mine.filter((c) => c.metric.sources.includes("api"));
  const closed = mine.filter((c) => !c.metric.sources.includes("api"));
  return words.map((said) => {
    let fits = figuresNamed(said, open);
    if (!fits.length) fits = figuresNamed(said, closed);
    return { words: said, metrics: fits.map(({ metric: m }) => ({ slug: m.slug, name: m.name, unit: m.unit, period: m.period })) };
  });
}
