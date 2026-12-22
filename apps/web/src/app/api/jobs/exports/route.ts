// POST /api/jobs/exports (spec 0132, ticket #3516; GLOSSARY: Export Run): runs the Scheduled Exports that are due and deletes the
// files that are past their time or may no longer be given out. Pushes what waits for its storage and mails the Owners
// about what was given up (ticket #3518). Only with the job secret; answers counts, nothing a Workspace
// holds. Safe to call often: a due time is run once.
import { runDueExports } from "@ziffr/core/export-runs";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

export const maxDuration = 300;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json(await runDueExports(), { headers: { "cache-control": "no-store" } });
}
