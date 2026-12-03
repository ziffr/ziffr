// POST /api/jobs/account-deletions (spec 0071, ticket 3; spec 0084 B10): runs the account deletions and the Workspace deletions whose day has come, for a scheduler to
// call every few minutes. Only with the job secret (lib/jobs.ts). It answers only counts, never who.
import { runDueAccountDeletions } from "@ziffr/core/account-deletion";
import { runDueWorkspaceDeletions } from "@ziffr/core/workspace-deletion-request";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Runs what is due. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json({ ...(await runDueAccountDeletions()), workspaces: await runDueWorkspaceDeletions() }, { headers: { "cache-control": "no-store" } });
}
