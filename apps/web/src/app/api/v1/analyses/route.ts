// /api/v1/analyses (spec 0082, ticket #1732; GLOSSARY: Method, Takeaway): GET lists the Methods that fit the Metrics named
// (scope metrics:read). Read only, for the key's creator's own Metrics: through the same core call as the Analyze page.
import { Refused } from "@ziffr/core/actor";
import { listAnalysesWithKey } from "@ziffr/core/api-analysis";
import { apiError, json, keyRoute } from "@/lib/api";
import { AnalysisList, analysesQuery } from "../schemas";

/** The Methods for the Metrics named by `metric` (a slug, repeated). 404 for a Metric the creator does not see. */
export const GET = keyRoute("metrics:read", async (actor, req) => {
  // `metric` may repeat, which query() would collapse into the last one.
  const { metric } = analysesQuery.parse({ metric: new URL(req.url).searchParams.getAll("metric") });
  try {
    return json(AnalysisList.parse(await listAnalysesWithKey(actor, metric)));
  } catch (e) {
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
});
