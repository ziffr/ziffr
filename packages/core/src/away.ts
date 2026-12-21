// The acting person's own Away dates (GLOSSARY: Away, Stand-in): read, set, cleared and put back, from chat, the API and
// MCP. Self only, on purpose: no function here takes a person, so nothing from outside can name one. Writing goes through
// setAway (workflows.ts), so the demo limits, the end of answer links and the Audit Log entry are the app's own.
import { assertScope, creatorOf, type Actor, type KeyActor } from "./actor";
import { auditedAsKey } from "./audit-log";
import { db } from "./db";
import { setAway } from "./workflows";
import { getMetrics } from "./workspace-data";
import { workspaceToday } from "./workspace-clock";

/** One person's Away dates, both days included; null when none are set. */
export type AwayRange = { starts: string; ends: string } | null;

/** Dates that cannot be taken, in words for the person who gave them; nothing was changed. */
export class AwayRefused extends Error {
  constructor(message: string) { super(message); this.name = "AwayRefused"; }
}

/** What a change came to: the dates now, the ones before (for Undo), how many of the person's Metrics have a Stand-in and
 * the names of those that have none. The names are of Metrics the person themselves sends values for, so nothing they may
 * not see; a key without "Read metrics" gets none of them. */
export type AwayChange = { away: AwayRange; previous: AwayRange; covered: number; uncovered: string[] };

const person = (actor: Actor | KeyActor): Actor => (actor.key ? creatorOf(actor) : (actor as Actor));

/** The write, so that the Audit Log names the Access Key where one made it. */
const asKey = <T>(actor: Actor | KeyActor, work: () => Promise<T>): Promise<T> => (actor.key ? auditedAsKey(Number(actor.key.id), work) : work());

/** True only for a day that exists, written YYYY-MM-DD. */
export const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** Why these dates cannot be Away dates, or null: real days, in order, at most a year, and not over. Every write of
 * dates that came from outside (a request, a chat button) passes through here. */
function awayFault(starts: unknown, ends: unknown, today: string): "not_days" | "reversed" | "over" | "too_long" | null {
  if (!isDay(starts) || !isDay(ends)) return "not_days";
  if (ends < starts) return "reversed";
  if (Date.parse(ends) - Date.parse(starts) > 366 * 86_400_000) return "too_long";
  return ends < today ? "over" : null;
}

const FAULT = {
  not_days: "Give the first and the last day as dates that exist (YYYY-MM-DD).",
  reversed: "The last day is before the first day.",
  over: "Those dates are over.",
  too_long: "Away can be a year long at most.",
};

async function read(personId: string): Promise<AwayRange> {
  const { data } = await db().from("away").select("starts, ends").eq("user_id", personId).maybeSingle();
  return data ? { starts: data.starts as string, ends: data.ends as string } : null;
}

/** The person's own Away dates, also ones that are over (scope actions:read for a key). */
export async function myAway(actor: Actor | KeyActor): Promise<AwayRange> {
  assertScope(actor, "actions:read");
  return read(actor.personId);
}

/** How many of the Metrics the person sends values for here have a Stand-in, and the names of those that have none. */
async function cover(actor: Actor): Promise<{ covered: number; uncovered: string[] }> {
  const { data } = await db().from("tokens").select("metric_id, stand_in_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", actor.personId).is("stands_in_for", null);
  const standIn = new Map((data ?? []).map((t) => [t.metric_id as number, Boolean(t.stand_in_id)]));
  if (!standIn.size) return { covered: 0, uncovered: [] };
  const mine = (await getMetrics(actor.workspaceId)).filter((m) => standIn.has(m.id) && !m.formula && !m.archived_at);
  return { covered: mine.filter((m) => standIn.get(m.id)).length, uncovered: mine.filter((m) => !standIn.get(m.id)).map((m) => m.name) };
}

async function changed(actor: Actor | KeyActor, previous: AwayRange, away: AwayRange): Promise<AwayChange> {
  const c = await cover(person(actor));
  const mayName = !actor.key || actor.key.scopes.includes("metrics:read");
  return { away, previous, covered: c.covered, uncovered: mayName ? c.uncovered : [] };
}

/** Sets the person's own Away dates, replacing any set before (scope away:write for a key). Dates that are not real,
 * end before they start, are over, or span more than a year change nothing (AwayRefused). */
export async function setMyAway(actor: Actor | KeyActor, starts: string, ends: string): Promise<AwayChange> {
  assertScope(actor, "away:write");
  const fault = awayFault(starts, ends, await workspaceToday(actor.workspaceId));
  if (fault) throw new AwayRefused(FAULT[fault]);
  const previous = await read(actor.personId);
  await asKey(actor, () => setAway(person(actor), actor.personId, starts, ends));
  return changed(actor, previous, { starts, ends });
}

/** Clears the person's own Away dates (scope away:write for a key). Nothing is written when none are set. */
export async function clearMyAway(actor: Actor | KeyActor): Promise<AwayChange> {
  assertScope(actor, "away:write");
  const previous = await read(actor.personId);
  if (previous) await asKey(actor, () => setAway(person(actor), actor.personId, null, null));
  return changed(actor, previous, null);
}

/** Undo: puts back the dates from before a change, only while the dates are still the ones that change made. Null where
 * they changed since. Both ranges may come from a chat button, so they are checked here; they only ever touch the actor's
 * own dates. */
export async function restoreMyAway(actor: Actor, expected: AwayRange, previous: AwayRange): Promise<AwayChange | null> {
  const now = await read(actor.personId);
  if (now?.starts !== expected?.starts || now?.ends !== expected?.ends) return null;
  const fault = previous && awayFault(previous.starts, previous.ends, await workspaceToday(actor.workspaceId));
  if (fault && fault !== "over") return null;
  // Dates that are over mean the same as none, and are never written again.
  const back = fault ? null : previous;
  await setAway(actor, actor.personId, back?.starts ?? null, back?.ends ?? null);
  return changed(actor, now, back);
}
