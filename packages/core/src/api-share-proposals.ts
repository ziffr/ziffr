// Share Proposals for assistants and programs (ticket #538, GLOSSARY: Share Proposal, Access Key). A key with
// shares:propose and dashboards:read (and metrics:read to name Metrics) prepares a share of what its creator owns; proposing
// never carries it out. The creator confirms or declines in Ziffr with their own sign-in (share-proposals.ts). Only an
// Assistant Connection that may also act after a yes can confirm one, with what it is given to read back (assistant-share.ts). The answer carries only what the key may read anyway (the dashboard as get_dashboard shows it) and the words
// the creator will be asked about: no values, so a proposal tells the assistant nothing it could not read.
import { assertScope, Forbidden, Refused, type KeyActor, creatorOf } from "./actor";
import { getDashboardWithKey, type ApiDashboard } from "./api-dashboards";
import { issuer } from "./assistant-connections";
import { assertMayActAfterYes } from "./after-a-yes";
import { needsZiffr, shareHandler, viewLinkHandler } from "./assistant-share";
import { proposeChange, type AssistantProposal } from "./assistant-proposals";
import { createShareProposal, openProposalOfKey, getShareProposal, proposalPath, type ProposalInput } from "./share-proposals";

/** A Share Proposal as the key that made it sees it: what it asks, in plain words, and where the person confirms it. */
export type ApiShareProposal = {
  id: number;
  status: "open";
  how: "view_link" | "share";
  /** The dashboard, or null when Metrics are shared. */
  dashboard: { id: number; name: string } | null;
  metrics: { id: number; name: string }[];
  role: "viewer" | "editor";
  recipient: string;
  /** The last day a View Link works, or null for a Share. */
  ends: string | null;
  message: string | null;
  /** Whether a View Link shows the numbers live; false when they are kept as they are when it is made. */
  live: boolean;
  /** When it can no longer be confirmed. */
  expires: string;
  /** The page where the person confirms or declines; confirming is never possible through a key. */
  url: string;
  /** The dashboard as the key reads it: its introduction and widgets, for a preview; null when Metrics are shared. */
  preview: ApiDashboard | null;
  /** What to read back and confirm, when this connection may do it on the person's yes; null when only Ziffr can. */
  confirm: AssistantProposal | null;
};


/** Prepares a share for the key's creator to confirm (scopes shares:propose and dashboards:read). Refuses what the creator
 * may not share themselves, like a dashboard that is not theirs (Forbidden: "not found"), and words for the rest (Refused). */
export async function proposeShareWithKey(actor: KeyActor, input: ProposalInput): Promise<ApiShareProposal> {
  assertScope(actor, "shares:propose");
  assertScope(actor, "dashboards:read");
  if (input.metrics !== undefined) assertScope(actor, "metrics:read");
  const { id } = await createShareProposal(creatorOf(actor), Number(actor.key.id), input);
  const p = await getShareProposal(creatorOf(actor), id);
  if (!p) throw new Forbidden();
  return {
    id, status: "open", how: p.kind, dashboard: p.dashboard, metrics: p.metrics, role: p.role, recipient: p.recipient.label, ends: p.endsOn, message: p.message,
    live: p.kind === "view_link" && !p.frozen, expires: p.expiresAt, url: `${issuer()}${proposalPath(id)}`, preview: p.dashboard ? await getDashboardWithKey(actor, p.dashboard.id) : null,
    confirm: await spokenYes(actor, id),
  };
}

/** The read-back for a spoken yes, or null: the connection may not, the change is one only Ziffr confirms, or it was refused.
 * The Share Proposal waits in Ziffr either way, so a refusal here loses nothing. */
async function spokenYes(actor: KeyActor, proposal: number): Promise<AssistantProposal | null> {
  try {
    const row = await openProposalOfKey(creatorOf(actor), Number(actor.key.id), proposal);
    if (!row || needsZiffr(row)) return null;
    // Asked first, so that a connection without these counts nothing against the day's limit.
    await assertMayActAfterYes(actor, "shares:confirm");
    if (row.kind === "view_link") await assertMayActAfterYes(actor, "addresses:new");
    return await proposeChange(actor, row.kind === "share" ? shareHandler : viewLinkHandler, { proposal });
  } catch (e) {
    if (e instanceof Refused || e instanceof Forbidden) return null;
    throw e;
  }
}
