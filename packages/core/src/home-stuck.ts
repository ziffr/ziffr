// Home's "Stuck with others" (spec 0080, ticket #1678; GLOSSARY: Home, Schedule, Due Date, Metric Owner, Prompt): for an
// Owner or Admin, the values of Metrics they are Metric Owner of that somebody else is late with or owes today, with who
// and how late, and "Ask again", which sends the request once more and then rests ten minutes. It is not counted.
// Security (AGENTS.md rules 2 to 4): both functions take the Actor first. The read is the Schedule's own
// (`othersOwedOnMyMetrics`, shared with the Metrics list's chip of #1764): only an Owner or Admin gets anything and only for
// Metrics they own themselves; a Member and a Guest get an empty list, a key and a Feed are refused. People are named by the
// Workspace's own names (sealed, opened for this Workspace). Ask again takes a Metric id and a person id from the browser
// as untrusted: both are checked for shape and then against the rows this actor is shown NOW, so any other pair is refused
// in the same words. It goes through `deliverPrompt`, so Quiet Hours, stops by the person, the Trial's limits and the
// unsubscribe rules hold; the ten minutes are claimed in the database per Metric and person. Only words, days and the
// pair of ids leave here; the browser is sent no Token, form code, address or other person's data.
import { differenceInCalendarDays, parseISO } from "date-fns";
import { Forbidden, type Actor } from "./actor";
import { shownReason } from "./ask-now";
import { refuseInDemo } from "./demo";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { othersOwedOnMyMetrics } from "./schedule";
import { openNames } from "./sealed-columns";

/** The most rows Home shows before a link leads on to the Schedule. */
export const STUCK_ROWS = 5;
/** How long Ask again rests, per Metric and person. */
export const ASK_AGAIN_EVERY_MINUTES = 10;

/** One person late with, or owing today, a value of a Metric the actor owns. `late` is whole days past the Due Date (0: due today). */
export type StuckRow = { metricId: number; submitterId: string; who: string; metric: string; due: string; late: number; asked: boolean };

/** What Home draws: at most five rows, and how many more there are. */
export type StuckWithOthers = { rows: StuckRow[]; more: number };

const GONE = "That is not there any more.";
const notAPerson = (a: Actor) => (a as { feed?: boolean }).feed || a.key || typeof a.personId !== "string";

/** Every row for this actor, most late first, one per Metric and person (their earliest open period). */
async function stuckAll(actor: Actor, now: Date): Promise<(StuckRow & { start: string })[]> {
  const { today, owed } = await othersOwedOnMyMetrics(actor, now);
  if (!owed.length) return [];
  const best = new Map<string, (typeof owed)[number]>();
  for (const o of owed) {
    const k = `${o.metricId}:${o.submitterId}`;
    const had = best.get(k);
    if (!had || o.due < had.due) best.set(k, o);
  }
  const ids = [...new Set([...best.values()].map((o) => o.submitterId))];
  const { data: people } = await db().from("profiles").select("id, name").in("id", ids);
  const names = new Map((await openNames(actor.workspaceId, people)).map((p) => [p.id as string, String(p.name ?? "")]));
  const { data: rests } = await db().from("ask_again_claims").select("metric_id, submitter_id").eq("workspace_id", actor.workspaceId).in("submitter_id", ids).gte("asked_at", new Date(now.getTime() - ASK_AGAIN_EVERY_MINUTES * 60_000).toISOString());
  const resting = new Set((rests ?? []).map((r) => `${r.metric_id}:${r.submitter_id}`));
  return [...best.entries()]
    .map(([k, o]) => ({ metricId: o.metricId, submitterId: o.submitterId, who: names.get(o.submitterId) || "A colleague", metric: o.metricName, due: o.due, late: Math.max(0, differenceInCalendarDays(parseISO(today), parseISO(o.due))), asked: resting.has(k), start: o.start }))
    .sort((a, b) => b.late - a.late || a.metric.localeCompare(b.metric) || a.who.localeCompare(b.who));
}

/** The actor's "Stuck with others": nothing for anyone but an Owner or Admin, and only on Metrics they own. `now` is for tests. */
export async function stuckWithOthers(actor: Actor, now = new Date()): Promise<StuckWithOthers> {
  if (notAPerson(actor)) throw new Forbidden();
  const all = await stuckAll(actor, now);
  return { rows: all.slice(0, STUCK_ROWS).map((r) => { const { start, ...row } = r; void start; return row; }), more: Math.max(0, all.length - STUCK_ROWS) };
}

/** What became of a press: sent (or kept in the Outbox), or not sent with Ziffr's own words. */
export type AskAgainResult = { ok: true } | { ok: false; note: string };

/** The ten-minute rest is given back only when nothing was sent. `deliverPrompt` reports the first way that is not
 * stopped, so "failed" can mean email failed while Slack delivered: once a Prompt exists the claim stays, or each press
 * would message the person again. */
export function givesBackClaim(outcome: false | { stopped?: true }): boolean { return !outcome || !!outcome.stopped; }

/** Asks the person again for the value of the Metric, for the period it is late. Refused unless that pair is in the
 * actor's own Stuck with others now. Once per ten minutes per Metric and person, claimed in the database; a press that
 * sent nothing gives the rest back. Refused in the demo. `now` is for tests. */
export async function askAgain(actor: Actor, metricId: unknown, submitterId: unknown, now = new Date()): Promise<AskAgainResult> {
  if (notAPerson(actor)) throw new Forbidden();
  refuseInDemo(actor);
  if (typeof metricId !== "number" || !Number.isSafeInteger(metricId) || metricId <= 0 || typeof submitterId !== "string" || submitterId.length < 1 || submitterId.length > 100) throw new Error(GONE);
  const row = (await stuckAll(actor, now)).find((r) => r.metricId === metricId && r.submitterId === submitterId);
  if (!row) throw new Error(GONE);
  const { data: claimed, error } = await db().rpc("claim_ask_again", { p_workspace: actor.workspaceId, p_metric: metricId, p_submitter: submitterId });
  if (error) throw new Error("Asking did not work. Try again.");
  if (!claimed) throw new Error(`Asked a moment ago. Ask again in ${ASK_AGAIN_EVERY_MINUTES} minutes.`);
  const release = async () => { await db().from("ask_again_claims").delete().eq("metric_id", metricId).eq("submitter_id", submitterId); };
  let outcome: Awaited<ReturnType<typeof deliverPrompt>> = false;
  try {
    outcome = await deliverPrompt({ metricId, submitterId, senderId: actor.personId, period: row.start, note: "Asking again.", requested: true });
  } catch (e) {
    console.error("Ask again could not make a Prompt:", (e as Error).message);
  }
  if (givesBackClaim(outcome)) await release();
  if (!outcome) return { ok: false, note: "It could not be asked." };
  if (outcome.stopped) return { ok: false, note: "They stopped requests for numbers." };
  if (outcome.state === "failed") return { ok: false, note: shownReason(outcome.notSent) ?? "It could not be delivered." };
  return { ok: true };
}
