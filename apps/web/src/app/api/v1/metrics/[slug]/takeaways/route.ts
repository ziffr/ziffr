// /api/v1/metrics/{slug}/takeaways (spec 0082, ticket #1732; GLOSSARY: Takeaway): GET reads what Ziffr already knows about one
// Metric (scope metrics:read), as its page shows it. Not found for a Metric the key's creator does not see.
import { metricRoute } from "@/lib/api-metric-route";
import { listTakeawaysWithKey } from "@ziffr/core/api-analysis";
import { json } from "@/lib/api";
import { MetricTakeaways } from "../../../schemas";

/** The analyses of one visible Metric that gave an answer. */
export const GET = metricRoute("metrics:read", async (actor, _req, slug) => json(MetricTakeaways.parse(await listTakeawaysWithKey(actor, slug))));
