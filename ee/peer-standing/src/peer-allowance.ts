// Peer standing (spec 0097, ticket 0; GLOSSARY: Feature Access, Method): the pure rules of the gate, no database. How many
// peers one standing may use comes from the Feature Access key `peer_standing_peers`: the free 3 is a taste, a grant gives more
// (up to 50), 0 switches the Analysis off. The words are plain and name no price and no Catalogue Entry (only Ziffr Cloud
// knows those); the picker may add the Entry's name it was given.
import type { FeatureAccess } from "@ziffr/core/feature-access";

/** The most peers a standing may ever use, whatever the grant (spec 0097, decision 1). */
export const PEER_STANDING_MAX_PEERS = 50;

/** The fewest peers a standing needs (spec 0097, decision 5: under 3 is refused in words by the Method itself). */
export const PEER_STANDING_MIN_PEERS = 3;

/** How many peers a Feature Access value allows: null (no limit, as without a License) is the 50 of the Analysis; a number is
 * capped at 50 and floored at 0 (0 is the Analysis switched off). Anything that is not a whole number is 0, never more. */
export function peerAllowanceOf(value: FeatureAccess["value"]): number {
  if (value === null) return PEER_STANDING_MAX_PEERS;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return 0;
  return Math.min(value, PEER_STANDING_MAX_PEERS);
}

/** The words for a pick the allowance does not cover, or null when it does. `allowed` is peerAllowanceOf's answer. With an
 * allowance of 0 every pick is refused, since the Analysis is switched off. */
export function peerLimitWords(allowed: number, picked: number): string | null {
  if (allowed <= 0) return "Where does each stand? is switched off for your Ziffr.";
  if (picked <= allowed) return null;
  return `Your Ziffr includes ${allowed} peers; this needs more.`;
}

/** What the Method picker shows for the entry: listed for everyone, greyed with its reason when the picked Metrics are more than
 * the allowance (spec 0097, Licensing decision 5). `entryName` is the Catalogue Entry's name when Ziffr Cloud gave one;
 * the price is never here. */
export function peerPickerState(allowed: number, picked: number, entryName?: string | null): { greyed: boolean; reason: string | null } {
  const name = typeof entryName === "string" && entryName.trim() && entryName.length <= 60 ? entryName.trim() : null;
  if (allowed <= 0) return { greyed: true, reason: name ? `Needs ${name}` : "Switched off for your Ziffr" };
  if (picked <= allowed) return { greyed: false, reason: null };
  return { greyed: true, reason: name ? `Needs ${name} for more than ${allowed} peers` : `Your Ziffr includes ${allowed} peers` };
}
