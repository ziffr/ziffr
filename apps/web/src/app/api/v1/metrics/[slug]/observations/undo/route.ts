// /api/v1/metrics/{slug}/observations/undo (ticket #1521; GLOSSARY: Undo). POST: takes back the latest value the calling
// Access Key sent for one period (scope values:submit), with an optional Idempotency-Key.
import { Refused } from "@ziffr/core/actor";
import { once, undoObservation, type StoredAnswer } from "@ziffr/core/api-submissions";
import { errorBody, jsonBody } from "@/lib/api";
import { idempotencyKey, idempotentAnswer } from "@/lib/api-idempotency";
import { metricRoute } from "@/lib/api-metric-route";
import { sourceOfCall } from "../../../../actions/actions";
import { UndoAnswer, UndoObservation } from "../../../../schemas";

/** Undoes the key's latest value for one Metric and period. 200 when undone, 422 when it cannot be (in the core's words,
 * which leave a key that may not read metrics without what others did), 409 for a reused Idempotency-Key. */
export const POST = metricRoute("values:submit", async (actor, req, slug) => {
  const idem = idempotencyKey(req);
  const input = UndoObservation.parse(await jsonBody(req));
  // No daily limit of its own, only the key's call limit: a value is undone once, and sending it was counted.
  const answer = async (): Promise<StoredAnswer> => {
    try {
      return { status: 200, body: UndoAnswer.parse(await undoObservation(actor, slug, input, sourceOfCall())) };
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      return errorBody("unprocessable", e.message);
    }
  };
  // A refusal is kept too: a late repeat must not undo a value sent after the first call.
  const result = idem === null ? await answer() : await once(actor, idem, { undo: slug, ...input }, answer, { items: 1 });
  return idempotentAnswer(result, "Undo", null);
});
