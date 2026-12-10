// POST /api/jobs/calculated (spec 0104 ticket 3, GLOSSARY: Derived Metric, Offer): works out and stores the values of every Metric
// calculated over offered numbers, from final values only, and again when a source corrects one. Each run looks again at the Offers behind
// the Metric and writes nothing for one that is no longer live. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404.
// It answers only counts.
import { calculatedJob } from "@ziffr/core/calculated-values";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Runs the sweep of calculated Metrics. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json(await calculatedJob(), { headers: { "cache-control": "no-store" } });
}
