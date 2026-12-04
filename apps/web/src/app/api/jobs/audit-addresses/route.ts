// POST /api/jobs/audit-addresses (spec 0084 tickets B3 and B7): clears the network address from lines of the Installation's
// audit older than 90 days, daily. The rest of a line stays: the audit is add-only, and only this one column is let go, so
// the addresses of refused attempts (which can be anyone's) do not stay. Only with the job secret (lib/jobs.ts); anyone
// else gets the same bare 404 as for any job. It answers only a count.
import { clearOldAuditAddresses } from "@ziffr/core/admin-second-factor";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Clears the old addresses. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json({ cleared: await clearOldAuditAddresses() }, { headers: { "cache-control": "no-store" } });
}
