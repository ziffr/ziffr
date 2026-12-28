// Ending Feed Proposals (spec 0142 section 2; GLOSSARY: Feed Proposal): what takes a person's or a connection's standing
// away also declines what is still open or confirmed and forgets its code. Its own module, so that the key and block
// modules can call it without importing the proposals. Callers have already decided that the standing is gone.
import { db } from "./db";

/** Declines the open and confirmed Feed Proposals of a person or of revoked keys, in the Workspaces given (all if none). */
export async function endFeedProposals(of: { personId: string; workspaceIds?: string[] } | { accessKeyIds: number[] }): Promise<void> {
  let q = db().from("feed_proposals").update({ status: "declined", decided_at: new Date().toISOString(), code_hash: null }).in("status", ["open", "confirmed"]);
  if ("accessKeyIds" in of) {
    if (!of.accessKeyIds.length) return;
    q = q.in("access_key_id", of.accessKeyIds);
  } else {
    q = q.eq("proposer_id", of.personId);
    if (of.workspaceIds) q = q.in("workspace_id", of.workspaceIds);
  }
  await q.throwOnError();
}
