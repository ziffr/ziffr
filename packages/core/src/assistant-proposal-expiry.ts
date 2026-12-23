// The clean-up of Assistant Proposals (GLOSSARY: Assistant Proposal; spec 0134): proposals past their ten minutes end as "expired", a claimed
// one that never finished becomes "failed", and rows are deleted 30 days after they were made. A confirm is refused at its time without this
// job (the claim checks it). Security: service level, no Actor; only the job route calls it, behind the job secret. It answers counts only.
import { db } from "./db";

/** Ends the proposals past their time and deletes those older than 30 days. Throws plain words when it cannot run. */
export async function expireAssistantProposals(): Promise<{ ended: number; deleted: number }> {
  const { data, error } = await db().rpc("assistant_proposals_expire");
  if (error || !data) throw new Error("Assistant Proposals could not be cleared.");
  return { ended: Number((data as { ended?: number }).ended ?? 0), deleted: Number((data as { deleted?: number }).deleted ?? 0) };
}
