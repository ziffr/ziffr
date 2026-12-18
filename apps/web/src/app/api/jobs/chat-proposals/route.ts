// POST /api/jobs/chat-proposals (spec 0123; GLOSSARY: Chat Proposal): every five minutes ends the proposals past their ten minutes, gives back
// what they held against the daily cap and deletes decided ones after 30 days. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404.
import { expireChatProposals } from "@ziffr/core/chat-proposal-expiry";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Ends and clears Chat Proposals; answers counts only. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  try {
    return Response.json(await expireChatProposals(), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error(`Chat Proposals: ${e instanceof Error ? e.message : "they could not be cleared"} It is tried again in five minutes.`);
    return Response.json({ ended: 0, deleted: 0, failed: true }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}
