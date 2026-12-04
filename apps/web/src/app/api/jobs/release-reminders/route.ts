// POST /api/jobs/release-reminders (spec 0081; GLOSSARY: Release Reminder): reminds the Owner of each Release List that has a
// monthly or quarterly cadence, once per period, when the period's day has come and some Metrics have new values. Publishes nothing
// and tells no Recipient. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404. It answers only counts.
import { runReleaseReminders } from "@ziffr/ee-release-lists";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Runs the reminders that are due. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json(await runReleaseReminders(), { headers: { "cache-control": "no-store" } });
}
