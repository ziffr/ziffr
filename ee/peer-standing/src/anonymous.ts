// Peer standing, Part B (spec 0097, ticket 7; GLOSSARY: Peer standing, Offer, Feature Access): what a fund's Owner calls to publish and
// withdraw an anonymous view for one company. Publishing asks the gate first, with the very peers it then stores: the anonymous view needs
// at least 5 peers, so a Workspace on the free 3 is refused in words and only a grant opens it (spec 0097, Licensing decision 2).
// Withdrawing and listing are never gated: a view that was published can always be ended and seen. The rules about the Offers, the floor
// and who may publish are in the core (`peer-standing-views`), which only this file may import (a guard test lists the callers).
import type { Actor } from "@ziffr/core/actor";
import { listViews, publishView, readViewInput, viewCandidates, withdrawView } from "@ziffr/core/peer-standing-views";
import { gatePeerStanding } from "./gate";

export type { PublishedView } from "@ziffr/core/peer-standing-views";

/** Publishes an anonymous view to one company: reads the request with limits, asks the gate with its peers, then the core publishes. */
export async function publishAnonymousView(actor: Actor, raw: unknown): Promise<{ id: string }> {
  await gatePeerStanding(actor, readViewInput(raw).peers.map(String));
  return publishView(actor, raw);
}

/** Ends a published view; the company loses it from its next read. Never gated. */
export const withdrawAnonymousView = withdrawView;
/** The live views of this Workspace as a fund, for its Owner. */
export const listAnonymousViews = listViews;
/** The Offered Metrics with the company's switch on that this Workspace's Owner may pick as peers: names only. */
export const anonymousCandidates = viewCandidates;
