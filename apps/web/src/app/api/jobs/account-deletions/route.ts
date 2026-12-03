// POST /api/jobs/account-deletions (spec 0071, ticket 3): runs the account deletions whose day has come, for a scheduler to
// call every few minutes. Only with the job secret (lib/jobs.ts). It answers only counts, never who.
import { runDueAccountDeletions } from "@ziffr/core/account-deletion";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Runs what is due. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json(await runDueAccountDeletions(), { headers: { "cache-control": "no-store" } });
}
