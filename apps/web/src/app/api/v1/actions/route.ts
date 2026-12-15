// GET /api/v1/actions (ticket #427; GLOSSARY: Action, Question, Task): the Questions and Tasks waiting for the key's
// creator and those they asked, a page at a time (scope actions:read). The core decides what the creator may read; this
// only shapes the page.
// POST /api/v1/actions: asks a person about a Metric, or gives them a Task (scope actions:ask), as the key's creator. The
// person is told, so the body takes nothing but the Metric, period, person, kind, words and a due day, and the core
// refuses a person who cannot see the Metric. An Idempotency-Key makes a repeat answer with the first Action.
import { ActionRefused, askWithKey, listActionsWithKey } from "@ziffr/core/api-actions";
import { once, type StoredAnswer } from "@ziffr/core/api-submissions";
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
 * day's limit is reached, the period is not clear); 409 for a reused Idempotency-Key with another body. */
export const POST = keyRoute("actions:ask", async (actor, req) => {
  const idem = idempotencyKey(req);
  const input = AskPerson.parse(await jsonBody(req));
  const answer = async (): Promise<StoredAnswer> => {
    try {
      return { status: 201, body: ApiAction.parse(await askWithKey(actor, { ...input, due: input.due ?? null }, sourceOfCall())) };
    } catch (e) {
      // A refusal is not stored: nothing was sent, so the same key may try again once the cause is gone.
      if (e instanceof ActionRefused) return { ...errorBody("unprocessable", e.message), keep: false };
      throw e;
    }
  };
  const result = idem === null ? await answer() : await once(actor, idem, { endpoint: "ask_person", ...input }, answer, { items: 1 });
  return idempotentAnswer(result, "creation", null);
});
