// GET /api/v1/metrics/{slug}/flow: Where used (GLOSSARY: Where used, Metric, Access Key; spec 0120). The core cuts the
// answer to what the key's creator sees and the key's scopes read.
import { FlowLimit, metricFlowWithKey } from "@ziffr/core/metric-flow";
import { apiError, json } from "@/lib/api";
import { metricRoute } from "@/lib/api-metric-route";
import { MetricFlowAnswer } from "../../../schemas";

/** The chart of one Metric as boxes and lines; asked too often, 429 with Retry-After. */
export const GET = metricRoute("metrics:read", async (actor, _req, slug) => {
  try {
    return json(MetricFlowAnswer.parse(await metricFlowWithKey(actor, slug)));
  } catch (e) {
    if (e instanceof FlowLimit) return apiError("rate_limited", e.message, { "retry-after": String(e.retryAfter) });
    throw e;
  }
});
