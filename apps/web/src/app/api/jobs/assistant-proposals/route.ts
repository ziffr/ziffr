// POST /api/jobs/assistant-proposals (spec 0134; GLOSSARY: Assistant Proposal): every minute runs what was held after a yes and is now
// due, finishes what a broken-off run left (a clean-up, what waited for an invitation), ends the proposals past their ten minutes and deletes those older than 30 days. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404.
import { deckMailHandler } from "@ziffr/core/assistant-figures";
import { ASSISTANT_PROPOSAL_HANDLERS } from "@ziffr/core/assistant-handlers";
import { expireAssistantProposals } from "@ziffr/core/assistant-proposal-expiry";
import { sendWhatStillWaits } from "@ziffr/core/assistant-after-joining";
import { releaseHeldProposals, retryOwedDrops } from "@ziffr/core/assistant-held";
import { deckMailFile } from "@/lib/api-decks";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Releases, ends and clears Assistant Proposals; answers counts only. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  try {
    // A held Deck Mail needs its file, which the app draws.
    const released = await releaseHeldProposals({ ...ASSISTANT_PROPOSAL_HANDLERS, deck_mail: deckMailHandler(deckMailFile) as never });
    await retryOwedDrops();
    await sendWhatStillWaits();
    return Response.json({ ...released, ...(await expireAssistantProposals()) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error(`Assistant Proposals: ${e instanceof Error ? e.message : "the job could not run"} It is tried again in a minute.`);
    return Response.json({ ended: 0, deleted: 0, failed: true }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}
