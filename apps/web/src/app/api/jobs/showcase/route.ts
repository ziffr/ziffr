// POST /api/jobs/showcase (spec 0101 ticket 6 part B; GLOSSARY: Showcase): each call claims one Showcase job, or continues a running
// one, and runs ONE bounded step of the Runner's plan, for a scheduler to call every few seconds. Only with the job secret
// (lib/jobs.ts); anyone else gets a bare 404, and so does everyone where ZIFFR_SHOWCASES is off, so a wrong secret and a switched-off
// service look the same. It takes no body: which Showcase and what to do come from the job row alone. It answers counts and words only.
import { showcaseScheduleTick } from "@ziffr/core/showcase-expiry";
import { showcaseJobTick } from "@ziffr/core/showcase-job";
import { showcasesAreOn } from "@ziffr/core/showcase-switch";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** A step may take up to a minute (the core ends one at 50 seconds). */
export const maxDuration = 60;

/** Runs one step of one Showcase job. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  if (!(await showcasesAreOn())) return jobNotFound();
  // Once every quarter minute at most: what is due by the date (an ended Showcase, the nightly reset) is queued before the step runs.
  // A failure there never stops the step.
  if (new Date().getUTCSeconds() % 60 < 15) await showcaseScheduleTick().catch(() => console.error("Showcase schedule failed."));
  return Response.json(await showcaseJobTick(), { headers: { "cache-control": "no-store" } });
}
