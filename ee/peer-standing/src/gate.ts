// Peer standing (spec 0097, ticket 0; GLOSSARY: Feature Access, Method): the one gate every route to the Analysis calls. The web
// action, the API, MCP, a saved widget and a Deck tile all reach the result through the function that works out the standing
// (ticket 1), and that function calls `gatePeerStanding` first, so none can skip it. A hidden button is not a gate.
// Lapse is stricter than spec 0081 on purpose (spec 0097, Licensing decision 6): the read itself is gated, so when a grant ends
// the key falls back to the free 3 and a saved widget with more peers says "Needs more" instead of showing a result. Nothing
// is deleted. The key is the Workspace's (its Organisation's), never the acting person's, so a Guest, a Member and an Owner of
// one Workspace get the same answer.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { featureAccess } from "@ziffr/core/feature-access";
import { peerAllowanceOf, peerLimitWords } from "./peer-allowance";

/** Thrown when a standing would use more peers than the Workspace's Feature Access allows; the message is plain words. */
export class PeerStandingLimit extends Forbidden {
  constructor(message: string, public allowed: number) {
    super(message);
    this.name = "PeerStandingLimit";
  }
}

/** The most peers this Workspace's standing may use now. Reading it is free for anyone who may use the Workspace. */
export async function peerStandingAllowance(actor: Actor): Promise<number> {
  return peerAllowanceOf((await featureAccess(actor, "peer_standing_peers")).value);
}

/** The gate: refuses (PeerStandingLimit) a pick of more peers than the key allows, in words, and a count that is not a whole
 * number. Returns the allowance. Call it before working out any standing, from whatever route; a count below the Analysis's
 * own minimum is the Method's refusal, not this gate's. */
export async function gatePeerStanding(actor: Actor, peerCount: number): Promise<number> {
  const allowed = await peerStandingAllowance(actor);
  if (!Number.isInteger(peerCount) || peerCount < 0) throw new PeerStandingLimit("Pick the Metrics to compare.", allowed);
  const words = peerLimitWords(allowed, peerCount);
  if (words !== null) throw new PeerStandingLimit(words, allowed);
  return allowed;
}
