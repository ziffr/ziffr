// What a Metric is, in words, for the ⓘ beside a Metric that is being picked (GLOSSARY: Metric, Preview, Owner,
// Submitter, Feed, Derived Metric, Total): who owns it and where its values come from. Its description, unit and latest
// value are already with the picker, from getCanvasData. Asked for one Metric when its ⓘ is opened.
// Visibility (AGENTS.md rule 3): null for a Metric the person does not see. A calculation is written out only when the
// person sees every Metric it reads; else it names none, not even some. Names of people and Feeds are only those
// peopleFor and the Metric's page would show this person: a Guest is told only their own.
import type { Actor } from "./actor";
import { peopleFor, visibleMetricIds } from "./access";
import { formulaInWords } from "./calculation-note";
import { calculationSources, usesOfferedWords } from "./calculated-sources";
import { formulaInputs } from "./formula";
import { submittersSeen } from "./metric-setup";
import type { Metric } from "./types";
import { getMetrics } from "./workspace-data";

/** The most names one sentence lists before it says how many more there are. */
const NAMES_MAX = 8;
/** What is said of a calculation whose inputs this person does not all see, and of one that cannot be written out. */
const CALCULATED = "Calculated from other Metrics.";

/** The words about a Metric that the picker does not already hold. */
export type MetricAbout = {
  /** The owner's name, "you" for the person themselves; null where they may not be shown it. */
  owner: string | null;
  /** Where its values come from, as a sentence or two. */
  from: string;
};

const list = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const some = (all: string[]) => list(all.length > NAMES_MAX ? [...all.slice(0, NAMES_MAX), `${all.length - NAMES_MAX} more`] : all);

/** Which Metrics a calculated Metric reads and how, for someone who sees `seen`. */
async function calculatedWords(actor: Actor, m: Metric, seen: Metric[]): Promise<string> {
  if (m.uses_offered_inputs) {
    // The Workspaces the numbers come from are named to members only, never the Metrics there.
    return actor.role === "guest" ? CALCULATED : usesOfferedWords((await calculationSources(actor, [m])).get(m.id) ?? []);
  }
  const written = formulaInWords(m.formula!, seen);
  if (written === null) return CALCULATED;
  if (!m.total) return `Calculated from other Metrics: ${written}.`;
  // A Total's formula only names its parts for the core's rules, so the words say what it does with them.
  const names = new Map(seen.map((s) => [s.slug, s.name]));
  return `Calculated from other Metrics: it adds up ${some(formulaInputs(m.formula!).map((slug) => names.get(slug)!))}.`;
}

/** Who is asked for it and which system sends it, by the names this person may see. */
async function sentWords(actor: Actor, m: Metric): Promise<string> {
  const named = await submittersSeen(actor, m);
  const parties = named.filter((p) => !p.waits);
  const asked = [...parties.filter((p) => !p.system && p.self).map(() => "you"), ...parties.filter((p) => !p.system && !p.self).map((p) => p.name)];
  const systems = parties.filter((p) => p.system).map((p) => p.name);
  const words = [asked.length ? `Asked of ${some(asked)}.` : "", systems.length ? `Sent by a system: ${some(systems)}.` : ""].filter(Boolean).join(" ");
  if (words) return words;
  if (named.length) return "Nobody is asked yet.";
  // A Guest may not be told whether someone else sends it, so they are told neither way.
  return actor.role === "guest" ? "Sent in by a person or a system." : "Nobody is asked for it and no system sends it.";
}

/** Who owns a Metric and where its values come from, for someone who sees it; null for anyone else and for an id that
 * is none. The id comes from a browser. */
export async function metricAbout(actor: Actor, metricId: unknown): Promise<MetricAbout | null> {
  if (typeof metricId !== "number" || !Number.isSafeInteger(metricId) || metricId < 1) return null;
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const metric = metrics.find((m) => m.id === metricId);
  if (!metric || !visible.has(metric.id)) return null;
  const [people, from] = await Promise.all([
    peopleFor(actor),
    metric.formula ? calculatedWords(actor, metric, metrics.filter((m) => visible.has(m.id))) : sentWords(actor, metric),
  ]);
  return { owner: metric.owner_id === actor.personId ? "you" : people.find((p) => p.id === metric.owner_id)?.name ?? null, from };
}
