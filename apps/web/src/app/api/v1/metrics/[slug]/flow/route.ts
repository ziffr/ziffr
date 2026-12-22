// GET /api/v1/metrics/{slug}/flow: Where used (GLOSSARY: Where used, Metric, Access Key; spec 0120). The core cuts the
// answer to what the key's creator sees and the key's scopes read.
import { metricFlowWithKey } from "@ziffr/core/metric-flow";
import { json } from "@/lib/api";
import { metricRoute } from "@/lib/api-metric-route";
import { MetricFlowAnswer } from "../../../schemas";

/** The chart of one Metric as boxes and lines. */
export const GET = metricRoute("metrics:read", async (actor, _req, slug) => json(MetricFlowAnswer.parse(await metricFlowWithKey(actor, slug))));
