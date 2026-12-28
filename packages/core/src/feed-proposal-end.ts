// Ending Feed Proposals (spec 0142 section 2; GLOSSARY: Feed Proposal): what takes a person's or a connection's standing
// away also declines what is still open or confirmed and forgets its code. Its own module, so that the key and block
// modules can call it without importing the proposals. Callers have already decided that the standing is gone.
import { recordAudit } from "./audit-log";
import { db } from "./db";

/** Declines the open and confirmed Feed Proposals of a person or of revoked keys, in the Workspaces given (all if none),
 * and records each as declined by Ziffr itself, with why. */
export async function endFeedProposals(of: { personId: string; workspaceIds?: string[]; accessKeyIds?: number[] } | { personId?: undefined; accessKeyIds: number[] }, why: "blocked" | "connection removed"): Promise<void> {
  if (of.accessKeyIds && !of.accessKeyIds.length) return;
  let q = db().from("feed_proposals").update({ status: "declined", decided_at: new Date().toISOString(), code_hash: null }).in("status", ["open", "confirmed"]);
  if (of.accessKeyIds) q = q.in("access_key_id", of.accessKeyIds);
  if (of.personId !== undefined) {
    q = q.eq("proposer_id", of.personId);
    if (of.workspaceIds) q = q.in("workspace_id", of.workspaceIds);
  }
  const { data } = await q.select("id, workspace_id, name").throwOnError();
  for (const r of data ?? []) {
    await recordAudit(String(r.workspace_id), null, { kind: "feed_proposal.declined", object: { type: "feed_proposal", id: String(r.id), name: r.name as string | null }, details: { why } });
  }
}
