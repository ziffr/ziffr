// /api/v1/feed/observations (spec 0012, GLOSSARY: Feed, Import). POST: up to 500 values in one call, each through the
// same core path as any value, with one result per item. Only for Feed Keys; at most ZIFFR_LIMIT_VALUES_PER_FEED_PER_DAY values a day per Feed (10,000 unless set),
// counted over all its keys, and a batch that would cross that is refused whole, so a run never half-succeeds silently.
// One batch runs at a time per Feed; the claim is one locked database step, so parallel requests cannot pass it.
import { once, type BatchRun, type StoredAnswer } from "@ziffr/core/api-submissions";
import { callOutcome, claimFeedBatch, FEED_BATCH_MAX, feedUpdateMode, finishFeedBatch, freshResults, submitFeedObservations, type FeedItemResult } from "@ziffr/core/feeds";
import { FEED_STATE_SETS_MAX, FEED_STATE_SETS_WORDS, feedSetCount } from "@ziffr/core/feed-state";
import { ApiError, errorBody, feedRoute, jsonBody } from "@/lib/api";
import { idempotencyKey, idempotentAnswer } from "@/lib/api-idempotency";
import { FeedBatch, FeedBatchAnswer } from "../../schemas";

/** A batch of 500 values with Breakdowns fits in this. */
const MAX_BATCH_BODY = 4 * 1024 * 1024;

/** Records a batch. 200 with a result per item; 409 for a reused Idempotency-Key with another body; 429 when the day's
 * limit would be crossed. */
export const POST = feedRoute(async (feed, req) => {
  const idem = idempotencyKey(req);
  const { items, trigger } = FeedBatch.parse(await jsonBody(req, MAX_BATCH_BODY));
  // A Feed that updates as events takes 500 items a call; one that updates as state takes a whole set, up to the schema's limit (spec 0110).
  if (items.length > FEED_BATCH_MAX) {
    if ((await feedUpdateMode(feed.workspaceId, feed.feedId)) === "events") throw new ApiError("invalid_request", `This Feed takes at most ${FEED_BATCH_MAX} items in a call; a Feed that updates as state takes more.`);
    // Refused before anything is claimed or written (spec 0110).
    if (feedSetCount(items) > FEED_STATE_SETS_MAX) throw new ApiError("invalid_request", FEED_STATE_SETS_WORDS);
  }
  let retryAfter: number | null = null;
  let taken = 0;
  const answer = async (run?: BatchRun): Promise<StoredAnswer> => {
    // A call that took over has the items the first took on record: it claims the rest (the first batch was released, with
    // its taken items counted) and runs only those.
    const already = Math.min(run?.done.length ?? 0, items.length);
    const left = items.length - already;
    const claim = left > 0 ? await claimFeedBatch(feed, left) : { ok: true as const, batchId: 0 };
    if (!claim.ok) {
      retryAfter = claim.retryAfter;
      const message = claim.reason === "busy"
        ? "Another batch of this Feed is still running; send the next when it is done."
        : `This Feed may record ${claim.limit} values in 24 hours, and this batch would cross that; try again in ${claim.retryAfter} seconds.`;
      return { ...errorBody("rate_limited", message), keep: false, pause: Boolean(run?.resumed) };
    }
    if (claim.batchId) await run?.attachBatch(claim.batchId);
    let outcome: ReturnType<typeof callOutcome> = null;
    try {
      const results = await submitFeedObservations(feed, items, undefined, run && { done: run.done as FeedItemResult[], record: run.record, recordMany: run.recordMany, alive: run.alive });
      outcome = callOutcome(freshResults(run?.done ?? [], results));
      taken = freshResults(run?.done ?? [], results).filter((r) => r.status === "recorded" || r.status === "awaiting_approval").length;
      // A batch the Workspace's Raw Record allowance refused whole recorded nothing: it is not stored, so the same
      // Idempotency-Key works once the allowance is raised. Anything recorded, or any other kind of result, keeps the key,
      // so a mixed batch is never recorded twice.
      const untouched = results.length > 0 && results.every((r) => r.status === "refused" && r.code === "raw_allowance");
      return { status: 200, body: FeedBatchAnswer.parse({ results }), ...(untouched ? { keep: false } : {}) };
    } finally {
      // Every claimed item counts towards the day, whatever became of it: a locked item still writes a proposed
      // Correction, and a batch that fails part way may have written some. Refunds would let a Feed write more.
      if (claim.batchId) await finishFeedBatch(feed, claim.batchId, left, outcome, trigger ?? null);
    }
  };
  const result = idem === null ? await answer() : await once(feed, idem, { endpoint: "feed_batch", items }, answer, { resumable: true, items: items.length });
  // Counted towards the day's limit only for values taken now, not when a stored answer is replayed.
  return idempotentAnswer(result, "batch", retryAfter, taken ? { "x-ziffr-submitted": String(taken) } : {});
});
