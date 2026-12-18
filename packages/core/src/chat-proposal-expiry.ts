// The clean-up of Chat Proposals (GLOSSARY: Chat Proposal; spec 0123): proposals past their ten minutes end as "expired" (shown) or "not shown"
// (never sent), what they held against the daily cap is given back, a claimed one that never finished becomes "failed", and decided rows are
// deleted after 30 days. A press is refused at its time without this job (the claim checks it); this only keeps the table and the counts true.
// Security: service level, no Actor; only the job route calls it, behind the job secret. It answers counts only.
import { db } from "./db";
import { recordAudit } from "./audit-log";

/** Ends the proposals past their time, deletes the old decided ones and writes one Audit Log line per expired proposal (not per unshown one).
 * Throws plain words when it cannot run; the route reports it. */
export async function expireChatProposals(): Promise<{ ended: number; deleted: number }> {
  const { data, error } = await db().rpc("chat_proposals_expire");
  if (error || !data) throw new Error("Chat Proposals could not be cleared.");
  const ended = ((data as { ended?: { workspace_id: string; person_id: string; kind: string; was: string }[] }).ended ?? []);
  for (const e of ended) {
    if (e.was === "open") await recordAudit(e.workspace_id, e.person_id, { kind: "ask_ziffr.proposal_expired", object: { type: "person", id: e.person_id }, details: { change: e.kind } });
  }
  return { ended: ended.length, deleted: Number((data as { deleted?: number }).deleted ?? 0) };
}
