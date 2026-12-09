// /api/v1/observations (spec 0077, #1547; GLOSSARY: Access Key, Value Note). POST: up to 50 values of several Metrics
// in one call (scope values:submit), each through the same core path as one value, with one result per item. Each value
// counts against the key's day, a call that would cross it is refused whole, and an Idempotency-Key covers the call.
// All items are claimed in one locked database step before any is taken, and the claim is then set to what counted.
import { assertRoomForValues, claimValues, once, settleValues, submitObservations, type ApiItemResult, type BatchRun, type StoredAnswer } from "@ziffr/core/api-submissions";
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
  const answer = async (run?: BatchRun): Promise<StoredAnswer> => {
    // A call that took over carries on under the first call's claim, which counted every item whole and stays counted;
    // when the first call died before it claimed, the taker claims.
    const resumed = Boolean(run?.resumed);
    const ownsClaim = !resumed || !run?.claimed;
    if (ownsClaim) await assertRoomForValues(actor, input.items.length);
    const claimed = ownsClaim ? await (run ? run.claimValues(input.items.length) : claimValues(actor, input.items.length)) : { ok: true as const, claim: 0 };
    if (!claimed.ok) {
      retryAfter = claimed.retryAfter;
      return { ...errorBody("rate_limited", `This key may submit ${claimed.limit} values in 24 hours, and this call would cross that; ${resumed ? "nothing more was recorded" : "nothing was recorded"}. Try again in ${claimed.retryAfter} seconds.`), keep: false, pause: resumed };
    }
    // A call that stops here without an answer leaves its claim counted whole.
    const { results, untouched } = await submitObservations(actor, input.items.map((item) => ({ ...item, ask_which_period: input.ask_which_period })), undefined, run && { done: run.done as ApiItemResult[], record: run.record, alive: run.alive });
    // From here on values may be written, so nothing may throw: `once` would free the Idempotency-Key, and a retry would
    // record them again.
    // A locked value counts too, as it sends a proposed Correction, and so does one that may have been written. The
    // claim is the call's whole count: no x-ziffr-submitted header, which would count the values a second time.
    if (ownsClaim) await settleValues(actor, claimed.claim, results.filter((r) => r.status === "recorded" || r.status === "awaiting_approval" || (r.status === "refused" && (r.code === "locked" || r.code === "failed"))).length);
    // Not stored when nothing at all happened: the call may then be sent again, with periods, under the same key.
    const body = ObservationBatchAnswer.safeParse({ results });
    if (body.success) return { status: 200, body: body.data, keep: !untouched };
    console.error("The answer to a call with several values could not be built.", body.error);
    return { ...errorBody("internal", "Something went wrong with the answer, and values of this call may have been recorded. Look at the Metrics before sending any of them again."), keep: !untouched };
  };
  const result = idem === null ? await answer() : await once(actor, idem, { endpoint: "observations", ...input }, answer, { resumable: true, items: input.items.length });
  return idempotentAnswer(result, "batch", retryAfter);
});
