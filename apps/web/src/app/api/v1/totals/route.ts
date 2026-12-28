// POST (#3809): makes a Total from Metrics the key's creator owns or edits (scopes metrics:write and metrics:read),
// within the key's daily limit of new Metrics.
import { admitMetric, MetricChangeRefused, METRICS_PER_DAY, TooManyMetrics } from "@ziffr/core/api-metrics";
import { createTotalWithKey } from "@ziffr/core/api-totals";
import { LimitReached } from "@ziffr/core/workspace-limits";
import { apiError, json, jsonBody, limitErrorBody, wordedRoute } from "@/lib/api";
import { CreateTotal, MetricDetail } from "../schemas";

const limited = () => apiError("rate_limited", `This key created ${METRICS_PER_DAY} Metrics in the last 24 hours; try again later.`);

/** Makes a Total. */
export const POST = wordedRoute("metrics:write", async (actor, req) => {
  const input = CreateTotal.parse(await jsonBody(req));
  if (!(await admitMetric(actor)).ok) return limited();
  try {
    return json(MetricDetail.parse(await createTotalWithKey(actor, input)), 201);
  } catch (e) {
    if (e instanceof TooManyMetrics) return limited();
    if (e instanceof MetricChangeRefused) return apiError("unprocessable", e.message);
    if (e instanceof LimitReached) return json(limitErrorBody(e).body, limitErrorBody(e).status);
    throw e;
  }
});
