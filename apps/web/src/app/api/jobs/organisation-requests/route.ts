// POST /api/jobs/organisation-requests (spec 0114; GLOSSARY: Organisation Request): reminds the Owners and Admins of a Workspace, once,
// of a request that has waited 14 days, and ends Workspace Transfer offers nobody answered in time (their address goes). Only with the job secret (lib/jobs.ts); anyone else gets a bare 404.
// It answers only counts.
import { remindOrganisationRequests } from "@ziffr/core/organisation-requests";
import { expireWorkspaceTransfers } from "@ziffr/core/workspace-transfer";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Sends the reminders that are due and ends old offers. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  const [reminded, expired] = await Promise.all([remindOrganisationRequests(), expireWorkspaceTransfers()]);
  return Response.json({ reminded, expired }, { headers: { "cache-control": "no-store" } });
}
