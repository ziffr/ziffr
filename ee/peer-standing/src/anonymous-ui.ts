// Peer standing, Part B (spec 0097, ticket 9; GLOSSARY: Anonymous standing, Feature Access): whether the screens of the anonymous view are
// shown at all. They are for a fund that holds the Portfolio grant (Feature Access key `peer_standing_peers` above the free taste), so a
// standard account never meets the Offer switch or the "Anonymous views" section. What already exists stays reachable so it can be ended:
// a switch that is on can be turned off, a published view can be withdrawn. This only decides what a screen shows; the gate on publish and
// on every read (`gatePeerStanding`) is what keeps the feature closed, and a hidden control is not a gate.
import type { Actor } from "@ziffr/core/actor";
import { FEATURES } from "@ziffr/core/feature-access";
import { peerStandingAllowance } from "./gate";

/** True when this Workspace's Organisation holds more peers than the free taste, which is too few for an anonymous view (it needs 5). */
export async function holdsPortfolioGrant(actor: Actor): Promise<boolean> {
  return (await peerStandingAllowance(actor)) > FEATURES.peer_standing_peers.default;
}

/** Whether to show an anonymous-view control: the grant is held, or something of it is already in use (so it can be turned off). */
export async function showAnonymousControls(actor: Actor, alreadyInUse: boolean): Promise<boolean> {
  return alreadyInUse || (await holdsPortfolioGrant(actor));
}

/** The Offer switch of a Metric's page: shown with the grant, or where any of its Offers already has it on. Nothing to show without Offers. */
export async function showOfferAnonymousSwitch(actor: Actor, offers: readonly { anonymousStanding?: boolean }[]): Promise<boolean> {
  return offers.length > 0 && (await showAnonymousControls(actor, offers.some((o) => o.anonymousStanding === true)));
}
