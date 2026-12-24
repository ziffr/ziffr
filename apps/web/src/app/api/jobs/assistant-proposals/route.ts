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
  // Each step on its own: one that fails keeps none of the others back, and the ones past their time are always ended.
  let failed = false;
  const step = async <T>(run: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await run();
    } catch (e) {
      failed = true;
      console.error(`Assistant Proposals: ${e instanceof Error ? e.message : "a step of the job could not run"} It is tried again in a minute.`);
      return undefined;
    }
  };
  // A held Deck Mail needs its file, which the app draws.
  const released = await step(() => releaseHeldProposals({ ...ASSISTANT_PROPOSAL_HANDLERS, deck_mail: deckMailHandler(deckMailFile) as never }));
  await step(() => retryOwedDrops());
  await step(() => sendWhatStillWaits());
  const expired = await step(() => expireAssistantProposals());
  return Response.json({ ...released, ...(expired ?? { ended: 0, deleted: 0 }), ...(failed ? { failed: true } : {}) }, { status: failed ? 500 : 200, headers: { "cache-control": "no-store" } });
}
