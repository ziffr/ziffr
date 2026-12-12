// POST /api/jobs/retention (spec 0033, ticket #382; GLOSSARY: Retention): once a day, lets confirmed Retentions start and
// sends their reminders, then condenses or deletes the old values of every Metric with a Retention in force, in small
// steps. Each Metric runs once a day however many calls come. Only with the job secret (lib/jobs.ts); anyone else gets a
// bare 404. It answers only counts.
import { retentionJob } from "@ziffr/core/retention-job";
import { purgeVisitLog } from "@ziffr/core/showcase-visit";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Runs the day's Retention steps. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  // The Showcase visit log keeps 90 days (spec 0101 decision 39); the nightly call is on top of the purge each new visit does.
  // A failure must not stop the job, but it must be seen: a plain line in the log and a count in the answer.
  const purgeFailed = await purgeVisitLog().then(() => 0, (e: unknown) => {
    console.error(`Retention job: the Showcase visit log could not be cleared of old rows (${e instanceof Error ? e.message : "unknown reason"}). It is tried again tomorrow.`);
    return 1;
  });
  return Response.json({ ...(await retentionJob()), visitLogPurgeFailed: purgeFailed }, { headers: { "cache-control": "no-store" } });
}
