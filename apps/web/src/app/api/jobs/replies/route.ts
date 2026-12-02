// POST /api/jobs/replies (spec 0083, ticket #1752; GLOSSARY: Mailbox): one look into the Mailbox for replies, for a
// scheduler to call every minute. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404. It answers only
// counts (taken, deleted, held, left, errors, heldDeleted) and the state, never a message, an address or a password.
import { repliesJob } from "@ziffr/core/mailbox-poller";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

// A run stops starting new messages after 45 seconds; the next call takes up the rest.
export const maxDuration = 60;

/** Runs one look into the Mailbox. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  const { reason: _reason, ...counts } = await repliesJob({ seconds: 45 });
  return Response.json(counts, { headers: { "cache-control": "no-store" } });
}
