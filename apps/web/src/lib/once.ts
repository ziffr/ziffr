// One press makes one thing (GLOSSARY: none): a form that creates carries a token drawn with the page, and the same
// form sent again with it gets the first answer instead of making a second object. Kept in this process's memory, so
// it is a safety net under the disabled button, not a lock across several servers.
import { createHash } from "node:crypto";

const KEPT_MS = 2 * 60_000;
const made = new Map<string, { at: number; answer: Promise<unknown> }>();

/** Runs `work` once per person and form as sent. A form without a token always runs. A null answer or a failure is
 * forgotten, so the person can try again
 * (`keep` says which other answers are refusals). The key holds the person and workspace: nobody is answered with another's. */
export async function once<T>(who: { personId: string; workspaceId: string }, form: FormData, work: () => Promise<T>, keep: (answer: T) => boolean = (a) => a !== null): Promise<T> {
  const token = form.get("once");
  if (typeof token !== "string" || !token) return work();
  // Next's own fields (`$ACTION_…`) are not part of what the person sent.
  const sent = [...form.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]);
  const key = createHash("sha256").update(JSON.stringify([who.workspaceId, who.personId, sent])).digest("base64");
  const now = Date.now();
  for (const [k, v] of made) if (now - v.at > KEPT_MS) made.delete(k);
  const kept = made.get(key);
  if (kept) return kept.answer as Promise<T>;
  const answer = work();
  made.set(key, { at: now, answer });
  try {
    const result = await answer;
    if (!keep(result)) made.delete(key);
    return result;
  } catch (e) {
    made.delete(key);
    throw e;
  }
}
