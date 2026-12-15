// GET /api/v1/actions (ticket #427; GLOSSARY: Action, Question, Task): the Questions and Tasks waiting for the key's
// creator and those they asked, a page at a time (scope actions:read). The core decides what the creator may read; this
// only shapes the page.
// POST /api/v1/actions: asks a person about a Metric, or gives them a Task (scope actions:ask), as the key's creator. The
// person is told, so the body takes nothing but the Metric, period, person, kind, words and a due day, and the core
// refuses a person who cannot see the Metric. An Idempotency-Key makes a repeat answer with the first Action.
import { ActionRefused, askWithKey, listActionsWithKey, readAskedWithKey } from "@ziffr/core/api-actions";
import { once, type BatchRun, type StoredAnswer } from "@ziffr/core/api-submissions";
import { errorBody, json, jsonBody, keyRoute, query, toCursor } from "@/lib/api";
import { idempotencyKey, idempotentAnswer } from "@/lib/api-idempotency";
import { ActionList, actionsQuery, ApiAction, AskPerson } from "../schemas";
import { sourceOfCall } from "./actions";

/** The creator's Actions, newest first. */
export const GET = keyRoute("actions:read", async (actor, req) => {
  const { limit, cursor, role, status } = actionsQuery.parse(query(req));
  const page = await listActionsWithKey(actor, { after: cursor, limit, role, status });
  return json(ActionList.parse({ items: page.items, next: toCursor(page.next) }));
});

/** Asks a person. 201 with the Action; 404 for a Metric the creator does not see; 422 in plain words (the person cannot see the Metric, the
 * day's limit is reached, the period is not clear); 409 for a reused Idempotency-Key with another body. What an Idempotency-Key keeps is only the
 * new Action's id (its words are sealed in the database, and a stored copy would be readable): a repeat reads the Action again through the
 * creator's own visibility. The id is recorded as soon as the Action is saved, so a retry after a failure that came later neither asks twice
 * nor tells the person twice. */
export const POST = keyRoute("actions:ask", async (actor, req) => {
  const idem = idempotencyKey(req);
  const input = AskPerson.parse(await jsonBody(req));
  const shaped = async (id: number): Promise<StoredAnswer> => ({ status: 201, body: ApiAction.parse(await readAskedWithKey(actor, id)) });
  const answer = async (run?: BatchRun): Promise<StoredAnswer> => {
    // A call that took over from one that saved the Action and then died: the Action exists, so only the answer is given.
    const earlier = Number((run?.done[0] as { action_id?: unknown } | undefined)?.action_id);
    if (Number.isInteger(earlier) && earlier > 0) return { status: 201, body: { action_id: earlier } };
    let saved: number | undefined;
    try {
      const made = await askWithKey(actor, { ...input, due: input.due ?? null }, sourceOfCall(), async (id) => { saved = id; await run?.record({ action_id: id }); });
      return { status: 201, body: { action_id: Number(made.id) } };
    } catch (e) {
      // Saved, but the Action could not be read back: still answered with its id, never "nothing was sent".
      if (saved !== undefined) return { status: 201, body: { action_id: saved } };
      // A refusal is not stored: nothing was sent, so the same key may try again once the cause is gone.
      if (e instanceof ActionRefused) return { ...errorBody("unprocessable", e.message), keep: false };
      throw e;
    }
  };
  const result = idem === null ? await answer() : await once(actor, idem, { endpoint: "ask_person", ...input }, answer, { items: 1, resumable: true });
  // Only what a stored or fresh answer says: the Action's id. It is read again here, so what leaves is what the creator may read now.
  if (!("conflict" in result) && result.status === 201) {
    const id = Number((result.body as { action_id?: unknown } | null)?.action_id);
    if (Number.isInteger(id)) {
      // One the creator may not read any more is a 404 like anywhere (the key route turns Forbidden into it).
      return idempotentAnswer({ ...result, body: (await shaped(id)).body }, "creation", null);
    }
  }
  return idempotentAnswer(result, "creation", null);
});
