// The pace of the web form (GLOSSARY: Installation Settings, Sending limits): how fast one person may send values from a
// Metric's page. Each send re-renders the page on the server, which costs far more than the value itself, so a script
// sending many at once could use up the server's memory (a signed-in person is the only one who reaches this path).
// Counted in memory in each server process: it protects this process, and a person's sends over several processes
// each get the limit. Nothing is stored and no value or Metric is kept here; only the person's id and the times.
import { sendingLimit } from "./sending-limit";
import type { Actor } from "./actor";
import { DEMO_WORKSPACE_ID } from "./team";

/** The sends of one person that may be under way at once. A person typing sends one at a time. */
export const FORM_SENDS_AT_ONCE = 2;

/** Seconds a person is told to wait when too many of their sends are under way: the longest one is about that. */
const BUSY_RETRY_SECONDS = 2;

const people = new Map<string, Pace>();

/** The sentence that says to wait, the same wherever a send is held back. */
export const slowDown = (seconds: number): string => `Slow down a little: try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;

/** Lets one send of a value from the web form begin, or says how long to wait. When it may begin, call `done` when the
 * send has ended (in a `finally`), so it stops counting as under way. A refused send counts for nothing, so a script
 * that waits is let in again. `now` is for tests. */
export async function admitFormSend(actor: Actor, now: () => number = Date.now): Promise<{ ok: true; done: () => void } | { ok: false; retryAfter: number; message: string }> {
  // The demo has its own charge per visit, and every visitor acts as the same made-up people: one shared pace would let one visitor hold the others back.
  if (actor.workspaceId === DEMO_WORKSPACE_ID) return { ok: true, done: () => {} };
  const limit = await sendingLimit("formValuesPerPerson");
  return admitPaced(people, [{ key: actor.personId, atOnce: FORM_SENDS_AT_ONCE, perMinute: limit, busyRetry: BUSY_RETRY_SECONDS }], now());
}

/** What one key has under way and has begun in the last minute. */
export type Pace = { recent: number[]; underway: number };
/** A key with how many of its calls may be under way at once, how many may begin in a minute, and the seconds to wait when busy. */
export type PaceLimit = { key: string; atOnce: number; perMinute: number; busyRetry: number };

/** Lets one call begin only if every key it counts against has room, and counts it for all of them; a refused call counts
 * for none. It does not wait in between, so two calls cannot both take the last place. */
export function admitPaced(paces: Map<string, Pace>, limits: PaceLimit[], t: number): { ok: true; done: () => void } | { ok: false; retryAfter: number; message: string } {
  const found = limits.map((limit) => {
    const pace = paces.get(limit.key) ?? { recent: [], underway: 0 };
    pace.recent = pace.recent.filter((at) => at > t - 60_000);
    return { limit, pace };
  });
  const refuse = (retryAfter: number) => ({ ok: false as const, retryAfter, message: slowDown(retryAfter) });
  for (const { limit, pace } of found) {
    if (pace.underway >= limit.atOnce) return refuse(limit.busyRetry);
    if (pace.recent.length >= limit.perMinute) return refuse(Math.max(1, Math.ceil((pace.recent[0] + 60_000 - t) / 1000)));
  }
  for (const { limit, pace } of found) {
    pace.recent.push(t);
    pace.underway++;
    paces.set(limit.key, pace);
  }
  if (paces.size > 10_000) forgetIdle(paces, t);
  let ended = false;
  return { ok: true, done: () => { if (ended) return; ended = true; for (const { pace } of found) pace.underway = Math.max(0, pace.underway - 1); } };
}

/** Drops keys with nothing under way and nothing begun in the last minute, so a map never grows with the keys seen. */
function forgetIdle(paces: Map<string, Pace>, t: number): void {
  for (const [key, p] of paces) if (p.underway === 0 && !p.recent.some((at) => at > t - 60_000)) paces.delete(key);
}
