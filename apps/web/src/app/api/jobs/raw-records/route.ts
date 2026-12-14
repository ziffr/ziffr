// POST /api/jobs/raw-records (spec 0110, ticket 4; GLOSSARY: Raw Record, Lock): once a day, rolls up the Raw Records of periods that locked
// without it and folds the Raw Records of periods that ended N days ago and were never locked into their summary, in small steps that
// resume on their own. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404. It answers only counts.
import { rollUpJob } from "@ziffr/core/raw-roll-up";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Runs the day's roll-up. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json(await rollUpJob(), { headers: { "cache-control": "no-store" } });
}
