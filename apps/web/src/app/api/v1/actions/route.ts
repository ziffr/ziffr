// GET /api/v1/actions (ticket #427; GLOSSARY: Action, Question, Task): the Questions and Tasks waiting for the key's
// creator and those they asked, a page at a time (scope actions:read). The core decides what the creator may read; this
// only shapes the page.
// POST /api/v1/actions: asks a person about a Metric, or gives them a Task (scope actions:ask), as the key's creator. The
// person is told, so the body takes nothing but the Metric, period, person, kind, words and a due day, and the core
// refuses a person who cannot see the Metric. An Idempotency-Key makes a repeat answer with the first Action.
import { ActionRefused, AskedNotTold, askWithKey, findAskedWithKey, listActionsWithKey, readAskedWithKey, reserveAskedWithKey, tellAskedWithKey } from "@ziffr/core/api-actions";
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
 * creator's own visibility. A claim is recorded before the Action is asked and the id as soon as it is saved: a retry after a failure neither asks twice
 * (a taken-over call looks for the Action first) nor leaves the person untold (it sends the message when none exists). */
export const POST = keyRoute("actions:ask", async (actor, req) => {
  const idem = idempotencyKey(req);
  const input = AskPerson.parse(await jsonBody(req));
  const shaped = async (id: number): Promise<StoredAnswer> => ({ status: 201, body: ApiAction.parse(await readAskedWithKey(actor, id)) });
  const answer = async (run?: BatchRun): Promise<StoredAnswer> => {
    const entries = (run?.done ?? []) as { action_id?: unknown; claim?: unknown; reserved_id?: unknown }[];
    let earlier = Number(entries.find((e) => e && e.action_id !== undefined)?.action_id);
    // A call that took over from one that claimed and died before it recorded the id: it may have saved the Action all the same, so look for the
    // exact id that was reserved and recorded with the claim (never a guess by content), before asking again.
    const reserved = Number(entries.find((e) => e && e.reserved_id !== undefined)?.reserved_id);
    if (!(earlier > 0) && reserved > 0) {
      const found = await findAskedWithKey(actor, reserved);
      if (found !== null) { earlier = found; await run?.record({ action_id: found }); }
    }
    // The Action exists (saved by an earlier call): only the person may still be untold, and only then is the message sent, if it is still allowed.
    if (Number.isInteger(earlier) && earlier > 0) {
      try { await tellAskedWithKey(actor, earlier, sourceOfCall()); } catch (e) {
        if (e instanceof ActionRefused) return errorBody("unprocessable", e.message);
        throw e;
      }
      return { status: 201, body: { action_id: earlier } };
    }
    // The claim comes first, with the Action's id set aside: it keeps the call alive for the takeover rule and tells a later call exactly which
    // Action this one may have saved.
    const reservedId = reserved > 0 ? reserved : await reserveAskedWithKey(actor);
    if (!(reserved > 0)) await run?.record({ claim: new Date().toISOString(), reserved_id: reservedId });
    let saved: number | undefined;
    try {
      const made = await askWithKey(actor, { ...input, due: input.due ?? null }, sourceOfCall(), async (id) => { saved = id; await run?.record({ action_id: id }); }, reservedId);
      return { status: 201, body: { action_id: Number(made.id) } };
    } catch (e) {
      // Saved, but the person was not told: a retry (same Idempotency-Key) tells them; without one, try once more here.
      if (e instanceof AskedNotTold || saved !== undefined) {
        if (run && e instanceof AskedNotTold) throw e;
        // Saved and told, but not readable back (or no way to retry): still answered with its id, never "nothing was sent".
        if (e instanceof AskedNotTold) { try { await tellAskedWithKey(actor, e.actionId, sourceOfCall()); } catch { /* logged by the core */ } }
        return { status: 201, body: { action_id: saved ?? (e as AskedNotTold).actionId } };
      }
      // A refusal is not stored: nothing was sent, so the same key may try again once the cause is gone.
      if (e instanceof ActionRefused) return { ...errorBody("unprocessable", e.message), keep: false };
      throw e;
    }
  };
  const result = idem === null ? await answer() : await once(actor, idem, { endpoint: "ask_person", ...input }, answer, { items: 2, resumable: true });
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
