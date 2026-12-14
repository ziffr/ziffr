// A Metric found by a person's words, for a program that sends values for them, as an assistant does (spec 0077, #1548;
// GLOSSARY: Metric, Other Name, Access Key, Submitter). The words are matched by the one matcher that reads messages
// (capture-reading.ts), and only against the Metrics the key's creator sends values to with a Token of their own.
// Nothing is guessed and nothing is recorded here. Words that fit none may carry the offer of a new Metric
// (metric-offer.ts), only to a key that may create one.

import { visibleMetricIds } from "./access";
import { assertScope, Refused, type Actor, type KeyActor } from "./actor";
import { creatorOf } from "./actor";
import { admitMetric } from "./api-metrics";
import { VALUES_PER_CALL } from "./api-submissions";
import { figuresNamed, METRIC_WORDS_CHARS } from "./capture-reading";
import { offersByName, type NewMetricOffer } from "./metric-offer";
import { namesOfSubmittedMetrics } from "./submitted-names";
import type { Period } from "./types";
import { getMetrics } from "./workspace-data";

/** How many sets of words one call may ask about: as many as the values one call may send. */
export const WORDS_PER_CALL = VALUES_PER_CALL;

/** A Metric the words fit, with what is needed to ask the person which one is meant and to send the value. */
export type MetricChoice = { slug: string; name: string; unit: string; period: Period };
/** What one set of words fits: no Metric, one, or several to choose from. `offer`: the new Metric that may be offered
 * where they fit none. */
export type WordsMatch = { words: string; metrics: MetricChoice[]; offer?: NewMetricOffer };

/** For each set of words, every Metric whose name or Other Name they are, among those the actor sends values to, those
 * that take values from the API first. One that does not is answered too: two fits are the person's to settle, and a
 * value sent to it is refused in words that say why. A key needs both metrics:read and values:submit. */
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
  const takesApi = (c: (typeof mine)[number]) => Number(c.metric.sources.includes("api"));
  const ordered = [...mine].sort((a, b) => takesApi(b) - takesApi(a));
  const matches: WordsMatch[] = words.map((said) => {
    const fits = figuresNamed(said, ordered);
    return { words: said, metrics: fits.map(({ metric: m }) => ({ slug: m.slug, name: m.name, unit: m.unit, period: m.period })) };
  });
  const none = matches.filter((m) => !m.metrics.length);
  // The offer is extra: where it cannot be worked out, the matches stand as they are.
  const offers = actor.key && none.length ? await offersFor(actor as KeyActor, none.map((m) => m.words)).catch(() => []) : [];
  none.forEach((match, n) => {
    const offer = offers[n];
    if (offer) match.offer = offer;
  });
  return matches;
}

/** The offers for a key, which gets one only where it could create the Metric itself: the scope metrics:write, room in
 * its day, and a creator who may create a Metric here, as creating through the key checks. */
async function offersFor(actor: KeyActor, words: string[]): Promise<(NewMetricOffer | null)[]> {
  // Visibility: only a key that may create is told that it could.
  if (!actor.key.scopes.includes("metrics:write") || !(await admitMetric(actor)).ok) return [];
  return offersByName(creatorOf(actor), words);
}
