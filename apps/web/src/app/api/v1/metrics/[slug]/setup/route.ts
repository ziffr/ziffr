// GET /api/v1/metrics/{slug}/setup (GLOSSARY: Metric, Submission Rule, Submitter, Workflow): what the Metric is set up to
// do, in plain sentences, for an assistant to pass on after it made one. Scope metrics:read. Only what the key's creator
// may see: who was asked only for the Metric's owner, people only as the sharing panel shows them. A Metric they may not
// see answers 404 (the core's Forbidden).
import { metricRoute } from "@/lib/api-metric-route";
import { metricSetupWithKey } from "@ziffr/core/metric-setup";
import { json } from "@/lib/api";
import { MetricSetup } from "../../../schemas";

/** Describes one visible Metric's setup in words. */
export const GET = metricRoute("metrics:read", async (actor, _req, slug) => json(MetricSetup.parse(await metricSetupWithKey(actor, slug))));
