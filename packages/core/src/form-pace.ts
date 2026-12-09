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

type Pace = { recent: number[]; underway: number };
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
  const t = now();
  const pace = people.get(actor.personId) ?? { recent: [], underway: 0 };
  pace.recent = pace.recent.filter((at) => at > t - 60_000);
  const refuse = (retryAfter: number) => ({ ok: false as const, retryAfter, message: slowDown(retryAfter) });
  if (pace.underway >= FORM_SENDS_AT_ONCE) return refuse(BUSY_RETRY_SECONDS);
  if (pace.recent.length >= limit) return refuse(Math.max(1, Math.ceil((pace.recent[0] + 60_000 - t) / 1000)));
  pace.recent.push(t);
  pace.underway++;
  people.set(actor.personId, pace);
  if (people.size > 10_000) forgetIdle(t);
  let ended = false;
  return { ok: true, done: () => { if (ended) return; ended = true; pace.underway = Math.max(0, pace.underway - 1); } };
}

/** Drops people with nothing under way and no send in the last minute, so the map never grows with the people seen. */
function forgetIdle(t: number): void {
  for (const [id, p] of people) if (p.underway === 0 && !p.recent.some((at) => at > t - 60_000)) people.delete(id);
}
