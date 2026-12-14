// POST /api/jobs/organisation-requests (spec 0114; GLOSSARY: Organisation Request): reminds the Owners and Admins of a Workspace, once,
// of a request that has waited 14 days. Changes nothing else. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404.
// It answers only a count.
import { remindOrganisationRequests } from "@ziffr/core/organisation-requests";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Sends the reminders that are due. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json({ reminded: await remindOrganisationRequests() }, { headers: { "cache-control": "no-store" } });
}
