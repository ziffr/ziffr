// /api/v1/observations (spec 0077, #1547; GLOSSARY: Access Key, Value Note). POST: up to 50 values of several Metrics
// in one call (scope values:submit), each through the same core path as one value, with one result per item. Each value
// counts against the key's day, a call that would cross it is refused whole, and an Idempotency-Key covers the call.
import { admitValues, once, submitObservations, type StoredAnswer } from "@ziffr/core/api-submissions";
import { errorBody, jsonBody, keyRoute } from "@/lib/api";
import { idempotencyKey, idempotentAnswer } from "@/lib/api-idempotency";
import { ObservationBatchAnswer, SubmitObservations } from "../schemas";

/** 50 values with Breakdowns and notes fit in this. */
const MAX_BODY = 1024 * 1024;

/** Submits several values. 200 with a result per item; 409 for a reused Idempotency-Key with another body; 429 when the
 * day's limit would be crossed. */
export const POST = keyRoute("values:submit", async (actor, req) => {
  const idem = idempotencyKey(req);
  const input = SubmitObservations.parse(await jsonBody(req, MAX_BODY));
  let retryAfter: number | null = null;
  let counted = 0;
  const answer = async (): Promise<StoredAnswer> => {
    const admitted = await admitValues(actor, input.items.length);
    if (!admitted.ok) {
      retryAfter = admitted.retryAfter;
      return { ...errorBody("rate_limited", `This key may submit ${admitted.limit} values in 24 hours, and this call would cross that; nothing was recorded. Try again in ${admitted.retryAfter} seconds.`), keep: false };
    }
    const { results, untouched } = await submitObservations(actor, input.items.map((item) => ({ ...item, ask_which_period: input.ask_which_period })));
    // A locked value counts too, as it sends a proposed Correction, and so does one that may have been written.
    counted = results.filter((r) => r.status === "recorded" || r.status === "awaiting_approval" || (r.status === "refused" && (r.code === "locked" || r.code === "failed"))).length;
    // Not stored when nothing at all happened: the call may then be sent again, with periods, under the same key.
    return { status: 200, body: ObservationBatchAnswer.parse({ results }), keep: !untouched };
  };
  const result = idem === null ? await answer() : await once(actor, idem, { endpoint: "observations", ...input }, answer);
  // Counted towards the day's limit only for values taken now, not when a stored answer is replayed.
  return idempotentAnswer(result, "batch", retryAfter, counted ? { "x-ziffr-submitted": String(counted) } : {});
});
