// GET /api/v1/metrics/{slug}/deletion (ticket #1497; GLOSSARY: Metric, Metric Owner, Access Key): what deleting the
// Metric in Ziffr would do and what stands in its way. It deletes nothing. Scope metrics:write; an assistant's sign-in
// may read it, and answers its person with it. Counts only, never the names of dashboards, decks, links or other
// Metrics. A Metric the key's creator may not see answers 404 (the core's Forbidden).
import { metricRoute } from "@/lib/api-metric-route";
import { previewMetricDeletionWithKey } from "@ziffr/core/api-metrics";
import { json } from "@/lib/api";
import { MetricDeletion } from "../../../schemas";

/** Describes a deletion of one visible Metric without doing it. */
export const GET = metricRoute("metrics:write", async (actor, _req, slug) => {
  return json(MetricDeletion.parse(await previewMetricDeletionWithKey(actor, slug)));
});
