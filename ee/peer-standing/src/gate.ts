// Peer standing (spec 0097, ticket 0; GLOSSARY: Feature Access, Method): the one gate every route to the Analysis calls. The web
// action, the API, MCP, a saved widget and a Deck tile all reach the result through the function that works out the standing
// (ticket 1), and that function calls `gatePeerStanding` first, so none can skip it. A hidden button is not a gate.
// Lapse is stricter than spec 0081 on purpose (spec 0097, Licensing decision 6): the read itself is gated, so when a grant ends
// the Analysis is off without `analyses_paid`, and with it the key falls back to the free 3 and a saved widget with more peers says "Needs more" instead of showing a result. Nothing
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

/** What the key allows now: `full` is the full analysis, which the standing follows (spec 0116); without it nothing is allowed,
 * whatever the peer count key says. */
async function allowance(actor: Actor): Promise<{ full: boolean; allowed: number }> {
  const full = (await featureAccess(actor, "analyses_paid")).value !== false;
  return { full, allowed: full ? peerAllowanceOf((await featureAccess(actor, "peer_standing_peers")).value) : 0 };
}

/** The most peers this Workspace's standing may use now. Reading it is free for anyone who may use the Workspace. */
export async function peerStandingAllowance(actor: Actor): Promise<number> {
  return (await allowance(actor)).allowed;
}

/** The gate: refuses (PeerStandingLimit) a standing of more peers than the key allows, in words. It takes the peers themselves,
 * the very list the standing is then worked out from, and counts the distinct ones itself, so a caller cannot state a smaller
 * number than the list it computes with. Returns the allowance and the distinct peers (use that array, not the input). Call it
 * before working out any standing, from whatever route; a count below the Analysis's own minimum is the Method's refusal. */
export async function gatePeerStanding(actor: Actor, peers: readonly string[]): Promise<{ allowed: number; peers: string[] }> {
  const { full, allowed } = await allowance(actor);
  if (!full) throw new PeerStandingLimit("Where does each stand? is included in the Business plan and in the Trial.", 0);
  if (!Array.isArray(peers) || peers.some((p) => typeof p !== "string" || p === "")) throw new PeerStandingLimit("Pick the Metrics to compare.", allowed);
  const distinct = [...new Set(peers)];
  const words = peerLimitWords(allowed, distinct.length);
  if (words !== null) throw new PeerStandingLimit(words, allowed);
  return { allowed, peers: distinct };
}
