// /api/v1/analyses/run (spec 0082, ticket #1732; GLOSSARY: Method, Takeaway): POST runs one Method on the Metrics named and
// answers its Takeaway (scope metrics:read). It changes nothing and saves nothing.
import { Refused } from "@ziffr/core/actor";
import { runAnalysisWithKey } from "@ziffr/core/api-analysis";
import { apiError, json, jsonBody, keyRoute } from "@/lib/api";
import { AnalysisResult, RunAnalysis } from "../../schemas";

/** Runs the Method. 404 for a Metric the creator does not see; 422 with the words when it cannot be run on those Metrics. */
export const POST = keyRoute("metrics:read", async (actor, req) => {
  const input = RunAnalysis.parse(await jsonBody(req));
  try {
    return json(AnalysisResult.parse(await runAnalysisWithKey(actor, input)));
  } catch (e) {
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
});
