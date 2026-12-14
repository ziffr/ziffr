// POST /api/jobs/billing-mails (spec 0114a; GLOSSARY: Billing Owner, Organisation Admin): tells Organisation Admins when billing moved
// and sends the one-time migration mails, only while billing is at the Organisation. Only with the job secret (lib/jobs.ts); anyone
// else gets a bare 404. It answers only counts.
import { runBillingMails } from "@ziffr/core/organisation-billing-mail";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Runs the billing mails that are due. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  return Response.json(await runBillingMails(), { headers: { "cache-control": "no-store" } });
}
