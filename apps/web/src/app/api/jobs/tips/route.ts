// POST /api/jobs/tips (spec 0091, ticket #2191; GLOSSARY: Tip): sends the Tips that are due, at most one to a person,
// to those who said yes. Each Tip is recorded before it is sent, so calls at once never send twice. Does nothing while
// Tips are off or no email is set up. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404. Answers counts.
import { tipsJob } from "@ziffr/core/tips-send";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Sends the Tips that are due. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json(await tipsJob(), { headers: { "cache-control": "no-store" } });
}
