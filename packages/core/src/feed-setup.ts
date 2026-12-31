// Setting up a Feed in one go (spec 0130, option C; GLOSSARY: Feed, Feed Key, Feed figure): the name, the Metrics it may fill with each
// one's figure, how often its automation runs and a key, saved together. Everything is checked first and nothing is written until it
// all holds; only a failure of the database itself part-way leaves something, and the words then say exactly what was saved.
// Security: Owners and Admins only (never a key, never the demo); each step is the existing core function, so each checks who may again.
import { feedTimings } from "./feed-frequency";
import { joinedWords } from "./pack-join-words";
import type { Actor } from "./actor";
import { getOrdinaryMetrics } from "./workspace-data";
import { getShares, visibleMetricIds } from "./access";
import { assertNotMadeUp } from "./made-up-person";
import { assertKeysAllowed } from "./access-keys";
import { addFeedToMetric, assertManagesFeeds, createFeed, createFeedKey, FEED_FIGURE, figureNarrows, setFeedFigure } from "./feeds";
import { setFeedSchedule } from "./feed-schedule";
import { cleanFeedSchedule, knownTimeZone } from "./feed-schedule-rules";
import { editableMetric } from "./metrics";
import { Forbidden } from "./actor";

/** At most this many Metrics when a Feed is made in one go (the same as one template download). */
export const FEED_SETUP_METRICS_MAX = 200;

/** What a person fills in: the Metrics with their figure (blank for none), a schedule only for an automation tool, a key or none. */
export type FeedSetupInput = {
  name: string;
  metrics: { metricId: number; figure?: string | null }[];
  schedule?: { schedule: unknown; timeZone: string | null } | null;
  key?: { name: string; expiresOn: string } | null;
};

/** What was made. `secret` is the Feed Key, shown this once, or null when none was asked for. */
export type FeedSetupResult = { /** A sentence per Metric the schedule is too slow for; it warns and never blocks (spec 0149). */ tooRare: string[]; feedId: string; name: string; secret: string | null; metricIds: number[]; /** The Workflows the connected Metrics joined. */ joined: string[] };

/** The Metrics a person may put in a new Feed (Owners and Admins): those they may see and change the Submitters of (their own, or as an Editor); never a Derived or Archived Metric. Names are for them already: they see these Metrics. */
export async function feedSetupMetricChoices(actor: Actor): Promise<{ id: number; name: string }[]> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) return [];
  const metrics = await getOrdinaryMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const editor = new Set((await getShares(actor.workspaceId)).filter((s) => s.workspace_id === actor.workspaceId && s.object_type === "metric" && s.user_id === actor.personId && s.role === "editor").map((s) => Number(s.object_id)));
  return metrics
    .filter((m) => seen.has(m.id) && !m.formula && !m.archived_at && (m.owner_id === actor.personId || editor.has(Number(m.id))))
    .slice(0, 500)
    .map((m) => ({ id: Number(m.id), name: String(m.name) }));
}

/** Makes a Feed with its Metrics, figures, schedule and key in one step (Owners and Admins). */
export async function createFeedWithSetup(actor: Actor, input: FeedSetupInput): Promise<FeedSetupResult> {
  // 1. Check everything, writing nothing.
  await assertNotMadeUp(actor, "make a Feed");
  assertManagesFeeds(actor);
  const name = String(input?.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) throw new Error("Give the Feed a name, such as the system it brings values from.");
  const wanted = Array.isArray(input?.metrics) ? input.metrics : [];
  if (wanted.length > FEED_SETUP_METRICS_MAX) throw new Error(`A Feed is set up with at most ${FEED_SETUP_METRICS_MAX} Metrics at once. Add the rest on the Metrics.`);
  const ids = wanted.map((m) => Number(m?.metricId));
  if (ids.some((id) => !Number.isInteger(id)) || new Set(ids).size !== ids.length) throw new Error("Each Metric can be chosen once.");
  const steps: { metricId: number; name: string; figure: string }[] = [];
  for (const [i, m] of wanted.entries()) {
    const metric = await editableMetric(actor, ids[i], "who submits");
    if (metric.formula) throw new Error(`“${metric.name}” is a Derived Metric: it is computed and takes no values.`);
    const raw = m.figure;
    if (raw != null && typeof raw !== "string") throw new Error("A figure is text.");
    const figure = (raw ?? "").trim();
    if (figure && !FEED_FIGURE.test(figure)) throw new Error(`The figure for “${metric.name}” is 1 to 80 characters: letters, digits and : = . _ - only.`);
    if (figure && figureNarrows(figure) && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only an Admin can choose a figure that names a person or a question.");
    steps.push({ metricId: ids[i], name: String(metric.name), figure });
  }
  const schedule = input?.schedule ? { schedule: cleanFeedSchedule(input.schedule.schedule), timeZone: input.schedule.timeZone == null || input.schedule.timeZone === "" ? null : String(input.schedule.timeZone) } : null;
  if (schedule?.timeZone && !knownTimeZone(schedule.timeZone)) throw new Error("Pick a time zone from the list.");
  if (input?.key) {
    await assertKeysAllowed(actor.workspaceId);
    const latest = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    const expires = String(input.key.expiresOn ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || expires <= new Date().toISOString().slice(0, 10) || expires > latest) throw new Error("Pick an end date within a year.");
  }

  // 2. Write, in order. If the database fails part-way, say what is saved and what is not.
  const done: string[] = [];
  // The Feed stays when a later step fails, so what joined stays too, and the error says so.
  const joined = new Set<string>();
  const todo = (from: number) => [...steps.slice(from).map((s) => `the Metric “${s.name}”`), ...(schedule ? ["its schedule"] : []), ...(input?.key ? ["its key"] : [])];
  const stop = (e: unknown, doing: string, left: string[]): never => {
    const why = e instanceof Error && e.message ? e.message : "an unexpected error";
    throw new Error(`The Feed “${name}” was made${done.length ? ` with ${done.join(", ")}` : ""}, but ${doing} failed: ${why} Not saved: ${left.length ? left.join(", ") : "nothing else"}. Finish it on the Feeds page.${joined.size ? ` ${joinedWords([...joined])}` : ""}`);
  };
  const { id: feedId } = await createFeed(actor, name, "state");
  for (const [i, s] of steps.entries()) {
    try {
      const flow = await addFeedToMetric(actor, s.metricId, feedId);
      if (flow) joined.add(flow);
      done.push(`the Metric “${s.name}”`);
      if (s.figure) await setFeedFigure(actor, s.metricId, feedId, s.figure);
    } catch (e) { stop(e, `adding the Metric “${s.name}”`, todo(i + (done.includes(`the Metric “${s.name}”`) ? 1 : 0))); }
  }
  if (schedule) {
    try { await setFeedSchedule(actor, feedId, schedule); done.push("its schedule"); } catch (e) { stop(e, "saving the schedule", ["its schedule", ...(input?.key ? ["its key"] : [])]); }
  }
  let secret: string | null = null;
  if (input?.key) {
    try { secret = (await createFeedKey(actor, feedId, { name: input.key.name, expiresOn: input.key.expiresOn })).secret; } catch (e) { stop(e, "making the key", ["its key"]); }
  }
  const tooRare = (await feedTimings(actor, [feedId]))[feedId].warnings.map((w) => w.words);
  return { feedId, name, secret, metricIds: ids, joined: [...joined], tooRare };
}
