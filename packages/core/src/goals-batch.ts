// Goals widgets in one request (GLOSSARY: Goals overview, What changed, Below target, Check-in status, Then and now, Goals heatmap, Rating; spec 0124): a dashboard
// holds several of them, and each used to ask for its own answer, so "which Ratings may this person see" was worked out (about ten round trips) once per widget.
// Here one request carries every widget's ask and the reads they share (the Workspace's Metrics, who sees which, the series, the recent answers) are made once
// (GoalsRead, one per request and per Actor, never kept). Each widget still starts from the Ratings THIS actor sees and calls the very function it called before,
// so the answers are the same. Asks come from a browser: a known kind, at most MAX_BATCH of them, ids checked by the functions themselves.
import { Forbidden, type Actor } from "./actor";
import { checkInStatus } from "./check-in-status";
import { goalsBelowTarget } from "./goals-below-target";
import { goalsChanges } from "./goals-changes";
import { goalsHeatmap } from "./goals-heatmap";
import { goalsOverview, newGoalsRead, type GoalsRead } from "./goals-overview";
import { goalsThenNow } from "./goals-then-now";

type Pick = { metricIds?: unknown; ratingSource?: unknown; scaleKey?: unknown; period?: unknown };

/** The widgets that can be asked for together, by the kind each is stored under. */
const READERS: Record<string, (actor: Actor, pick: Pick, read: GoalsRead) => Promise<unknown>> = {
  "goals-overview": (actor, pick, read) => goalsOverview(actor, pick, read),
  "goals-changes": (actor, pick, read) => goalsChanges(actor, pick, read),
  "goals-below-target": (actor, pick, read) => goalsBelowTarget(actor, pick, read),
  "goals-check-ins": (actor, pick, read) => checkInStatus(actor, pick, new Date(), read),
  "goals-then-now": (actor, pick, read) => goalsThenNow(actor, pick, read),
  "goals-heatmap": (actor, pick, read) => goalsHeatmap(actor, pick, read),
};

/** The most widgets one request answers (a dashboard holds far fewer; more is refused). */
export const MAX_BATCH = 24;

/** One widget's ask: its kind and what it picks (the Ratings by id or all of them, plus its Scale or cadence). */
export type GoalsAsk = { kind: string } & Pick;
/** One answer: the facts, or that this ask was refused or failed, so one widget never takes the others down with it. */
export type GoalsAnswer = { facts: unknown } | { error: "refused" | "failed" };

/** Answers every ask for this actor with the reads shared. Throws Forbidden when the request as a whole is no list of known asks. */
export async function goalsBatch(actor: Actor, asks: unknown): Promise<GoalsAnswer[]> {
  if (!Array.isArray(asks) || asks.length > MAX_BATCH) throw new Forbidden(`Ask for at most ${MAX_BATCH} widgets at once.`);
  for (const a of asks) if (!a || typeof a !== "object" || !Object.prototype.hasOwnProperty.call(READERS, String((a as GoalsAsk).kind))) throw new Forbidden("That is not a Goals widget.");
  const read = newGoalsRead(); // for this actor and this request only
  return Promise.all((asks as GoalsAsk[]).map(async (a): Promise<GoalsAnswer> => {
    try {
      return { facts: await READERS[a.kind]!(actor, { metricIds: a.metricIds, ratingSource: a.ratingSource, scaleKey: a.scaleKey, period: a.period }, read) };
    } catch (e) {
      if (e instanceof Forbidden) return { error: "refused" };
      console.error("goals widget failed", a.kind, e);
      return { error: "failed" };
    }
  }));
}
