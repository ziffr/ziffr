// The daily limits on submitted values, for every way of submitting (GLOSSARY: Installation Settings, Observation;
// sending-limits.ts: valuesPerPerson, valuesPerWorkspace, valuesPerFormLink). One admission, called by the one operation
// every value passes (takeValue in submissions.ts), so no way in can miss it: a counter table with indexes, counted in
// one locked database step (admit_values), so requests at the same moment share one count. Values sent by a Feed or
// pasted (bulk intake) keep their own limits (feeds.ts, paste-values.ts) and count apart, against the Workspace's bulk limit,
// so they never use up the room people's answers need; values that came by a form link are counted apart too (valuesPerWorkspaceLinks). The demo is not counted here: everyone there acts as the same
// made-up people, so a shared count would let one visitor lock the others out; its per-visit budget holds. Visibility: the words
// say nothing of how many values anyone else has sent.
import { db } from "./db";
import { sendingLimit } from "./sending-limit";
import { DEMO_WORKSPACE_ID } from "./team";

/** Who is submitting, for the limits: the person the value is recorded for (null for a Feed or a paste, which keep
 * their own limits and are marked `bulk`) and the form link it came by (the Token's code), when it came by one. */
export type Admitting = { workspaceId: string; personId: string | null; link: string | null; bulk?: boolean };

/** The limits in effect: the Workspace's bulk limit for bulk intake, its form links' limit for values that came by a link, its people's limit for everything else. The person's count is per Workspace. */
async function limitsFor(bulk: boolean, byLink: boolean): Promise<{ workspace: number; person: number; link: number }> {
  const [workspace, person, link] = await Promise.all([sendingLimit(bulk ? "valuesPerWorkspaceBulk" : byLink ? "valuesPerWorkspaceLinks" : "valuesPerWorkspace"), sendingLimit("valuesPerPerson"), sendingLimit("valuesPerFormLink")]);
  return { workspace, person, link };
}

/** When room frees up, in words a person can act on. */
export function waitWords(seconds: number): string {
  if (seconds < 3_600) return `${Math.max(1, Math.ceil(seconds / 60))} minute${Math.ceil(seconds / 60) === 1 ? "" : "s"}`;
  const hours = Math.ceil(seconds / 3_600);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

/** The refusal, for a person: nothing about anyone else's count. */
export function limitWords(seconds: number): string {
  return `Too many values were sent today to take another. This value was not recorded. Try again in ${waitWords(seconds)}, or ask an Owner to raise the limit.`;
}

/** Thrown to a caller that cannot return a result (a program's call): the words and the seconds until room frees up. */
export class ValuesLimited extends Error {
  constructor(message: string, readonly retryAfter: number) { super(message); this.name = "ValuesLimited"; }
}

/** The answer of the daily count: room, or how long to wait and the plain words. */
export type Admission = { ok: true } | { ok: false; retryAfter: number; detail: string };

/** Admits `count` values, or says in words why not and in how many seconds there is room. `dry` only asks (a batch asks
 * for all its values first, then each is admitted as it is taken). A count that cannot be made refuses, never lets through. */
export async function admitSubmitted(who: Admitting, count = 1, dry = false): Promise<Admission> {
  if (who.workspaceId === DEMO_WORKSPACE_ID) return { ok: true };
  const bulk = Boolean(who.bulk);
  const l = await limitsFor(bulk, who.link !== null);
  const { data, error } = await db().rpc("admit_values", {
    p_ws: who.workspaceId, p_person: who.personId, p_link: who.link, p_n: Math.max(1, Math.trunc(count)),
    p_ws_limit: l.workspace, p_person_limit: l.person, p_link_limit: l.link, p_dry: dry, p_bulk: bulk,
  });
  if (error) throw new Error("The day's values could not be counted. Try again in a moment.");
  const r = (Array.isArray(data) ? data[0] : data) as { ok: boolean; free_at: string | null } | null;
  if (!r) throw new Error("The day's values could not be counted. Try again in a moment.");
  if (r.ok) return { ok: true };
  const retryAfter = Math.max(1, Math.ceil((new Date(String(r.free_at)).getTime() - Date.now()) / 1000));
  return { ok: false, retryAfter, detail: limitWords(retryAfter) };
}
