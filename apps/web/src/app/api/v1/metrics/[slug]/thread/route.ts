// /api/v1/metrics/{slug}/thread?period= (ticket #407; GLOSSARY: Thread): GET reads the Threads on one period of a Metric
// (scope metrics:read), only those the key's creator may read, through the same core rules as the app.
import { metricRoute } from "@/lib/api-metric-route";
import { getThreads } from "@ziffr/core/api";
import { Refused } from "@ziffr/core/actor";
import { apiError, json, query } from "@/lib/api";
import { ThreadAnswer, threadQuery } from "../../../schemas";

/** The readable Threads on one period of one visible Metric, with authors, times and words. 422 for a period word of
 * another unit than the Metric's Period. */
export const GET = metricRoute("metrics:read", async (actor, req, slug) => {
  const { period } = threadQuery.parse(query(req));
  try {
    return json(ThreadAnswer.parse(await getThreads(actor, slug, period)));
  } catch (e) {
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
});
