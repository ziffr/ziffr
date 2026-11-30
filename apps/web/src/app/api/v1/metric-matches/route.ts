// /api/v1/metric-matches (spec 0077, #1548; GLOSSARY: Metric, Other Name, Access Key, Submitter). POST: which of the
// Metrics the key's creator sends values to each set of words names. It changes nothing; the words go in the body, so
// that they are in no address and no log of addresses. A key needs both scopes, as any answer tells what a Metric is
// called.
import { scopeRefusal } from "@ziffr/core/actor";
import { metricsForWords } from "@ziffr/core/metric-words";
import { apiError, json, jsonBody, keyRoute } from "@/lib/api";
import { FindMetricsByWords, MetricMatchAnswer } from "../schemas";

/** Answers one match per set of words, in the order sent; 403 for a key that lacks one of the two scopes. */
export const POST = keyRoute("metrics:read", async (actor, req) => {
  if (!actor.key.scopes.includes("values:submit")) return apiError("forbidden", scopeRefusal("values:submit"));
  const { words } = FindMetricsByWords.parse(await jsonBody(req));
  return json(MetricMatchAnswer.parse({ matches: await metricsForWords(actor, words) }));
});
