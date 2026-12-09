// /api/v1/observations/table (spec 0082, #1731; GLOSSARY: Access Key, Value Note). POST: a table of values, periods down and
// Metrics across, in one call (scope values:submit; the same scope as one value). Each filled cell goes through the same core path
// as one value, with one result per cell. The cells are claimed against the key's day in one locked step before any is taken, a
// call that would cross the limit is refused whole, and an Idempotency-Key covers the call.
import { assertRoomForValues, claimValues, once, settleValues, type BatchRun, type StoredAnswer } from "@ziffr/core/api-submissions";
import { cellsOf, submitValueTable, TableRefused, type TableCellResult } from "@ziffr/core/api-value-table";
import { ApiError, errorBody, jsonBody, keyRoute } from "@/lib/api";
import { idempotencyKey, idempotentAnswer } from "@/lib/api-idempotency";
import { SubmitValueTable, ValueTableAnswer } from "../../schemas";

/** 500 values with 50 Metrics and 500 periods fit in this. */
const MAX_BODY = 1024 * 1024;

/** Submits a table. 200 with a result per filled cell; 422 for a table that cannot be read, nothing recorded; 409 for a reused
 * Idempotency-Key with another body; 429 when the day's limit would be crossed. */
export const POST = keyRoute("values:submit", async (actor, req) => {
  const idem = idempotencyKey(req);
  const input = SubmitValueTable.parse(await jsonBody(req, MAX_BODY));
  // Shape, repeats and size are checked before anything is claimed, so a table that is too big near the limit gets the
  // size refusal (422), not 429, and a refused table costs the day nothing.
  let filled: number;
  try {
    filled = cellsOf(input).length;
  } catch (e) {
    if (e instanceof TableRefused) throw new ApiError("unprocessable", e.message);
    throw e;
  }
  let retryAfter: number | null = null;
  const answer = async (run?: BatchRun): Promise<StoredAnswer> => {
    // A call that took over carries on under the first call's claim, which counted every cell whole and stays counted;
    // when the first call died before it claimed, the taker claims.
    const resumed = Boolean(run?.resumed);
    const ownsClaim = !resumed || !run?.claimed;
    if (ownsClaim) await assertRoomForValues(actor, filled);
    const claimed = ownsClaim ? await (run ? run.claimValues(filled) : claimValues(actor, filled)) : { ok: true as const, claim: 0 };
    if (!claimed.ok) {
      retryAfter = claimed.retryAfter;
      return { ...errorBody("rate_limited", `This key may submit ${claimed.limit} values in 24 hours, and this call would cross that; ${resumed ? "nothing more was recorded" : "nothing was recorded"}. Try again in ${claimed.retryAfter} seconds.`), keep: false, pause: resumed };
    }
    let table: Awaited<ReturnType<typeof submitValueTable>>;
    try {
      table = await submitValueTable(actor, input, undefined, run && { done: run.done as TableCellResult[], record: run.record, alive: run.alive });
    } catch (e) {
      // Refused whole before any cell was taken (a shape the core will not read): the claim is given back, and the answer is not stored.
      if (ownsClaim) await settleValues(actor, claimed.claim, 0);
      if (e instanceof TableRefused) throw new ApiError("unprocessable", e.message);
      throw e;
    }
    const { results, untouched } = table;
    // From here on values may be written, so nothing may throw: `once` would free the Idempotency-Key and a retry would
    // record them again. A locked value counts too, as it sends a proposed Correction, and so does one that may have been written.
    if (ownsClaim) await settleValues(actor, claimed.claim, results.filter((r) => r.status === "recorded" || r.status === "awaiting_approval" || (r.status === "refused" && (r.code === "locked" || r.code === "failed"))).length);
    const body = ValueTableAnswer.safeParse({ results });
    if (body.success) return { status: 200, body: body.data, keep: !untouched };
    console.error("The answer to a table of values could not be built.", body.error);
    return { ...errorBody("internal", "Something went wrong with the answer, and values of this call may have been recorded. Look at the Metrics before sending any of them again."), keep: !untouched };
  };
  const result = idem === null ? await answer() : await once(actor, idem, { endpoint: "observations_table", ...input }, answer, { resumable: true, items: filled });
  return idempotentAnswer(result, "batch", retryAfter);
});
