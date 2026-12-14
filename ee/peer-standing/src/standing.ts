// Peer standing (spec 0097, ticket 1; GLOSSARY: Peer standing, Method, Metric, Polarity): the Method `standing`, "Where does each
// stand?". Given the peers' values for one period it works out the middle (median), the middle half (first to third quartile),
// the lowest and the highest, and each peer's place, best first. Pure; the quartile is the built-in Extension
// `ziffr/quantile` (Hyndman and Fan's type 7, position (n - 1) * p, worked out on the values' text), called as `usualRange` does. The quartiles are exact; the far-off caution is ordinary arithmetic, so values beyond 1e300 in size are refused.
//
// Visibility (AGENTS.md rule 3): this module reads nothing. The caller hands it only values the person may see, and it returns only
// each peer's name, value and place, never a Metric's inputs, formula or slug. It stores nothing. The wording and the chart are
// ticket 2, the Method picker and the canvas ticket 3; Offered peers are ticket 4 and arrive through the analysis adapter.
//
// The one gated entry is `peerStanding`: it asks the gate (ticket 0) first and then works out the standing from the very array of
// distinct peers the gate counted, so the count that was checked and the numbers that are shown cannot differ.
import type { Actor } from "@ziffr/core/actor";
import { builtInMethod } from "@ziffr/core/extensions";
import type { Format, Polarity } from "@ziffr/core/types";
import { gatePeerStanding } from "./gate";
import { PEER_STANDING_MIN_PEERS } from "./peer-allowance";

/** Peers needed for the quartiles to mean anything (spec 0097, decision 5): fewer show the range, the middle and the places only. */
export const QUARTILES_FROM = 5;
/** A peer further than this many median absolute deviations from the middle is far off (spec 0041, rule 12). */
const FAR_OFF_MADS = 4;
/** At most this many of the most extreme peers are left out to see whether they pull the middle (spec 0041, rule 12). */
const FAR_OFF_AT_MOST = 3;

/** One peer for one period: the Metric's id and name, its value (null: no final value in the period), unit, polarity and period. */
export type PeerInput = { id: string; name: string; value: number | null; unit: string; format: Format; polarity: Polarity; period: string };

/** One peer in the answer: name, value and place only (1 is best); the id is the caller's own handle to join the answer back to its pick, and must be dropped before anything reaches a Guest, a View Link or a Part B (an `offered:<id>` never leaves). A peer with no value has no place; peers with the same value share one. */
export type PeerPlace = { id: string; name: string; value: number | null; place: number | null; tied: boolean };

/** A peer far from the rest, with the middle worked out without it (and without any further far-off peer, up to 3 in all). */
export type FarOff = { id: string; name: string; middleWithout: number };

/** The standing of the peers in one period. `quartiles` is null under 5 peers with a value. `places` is best first, then those with no value. */
export type StandingResult = {
  kind: "standing";
  unit: string;
  polarity: "higher" | "lower";
  period: string;
  picked: number;
  counted: number;
  lowest: { value: number; names: string[] };
  highest: { value: number; names: string[] };
  middle: number;
  quartiles: { q1: number; q3: number } | null;
  places: PeerPlace[];
  farOff: FarOff[];
};

/** No number, only the reason in plain words. */
export type StandingRefusal = { kind: "refusal"; reason: string };

// The p-quantile of at least one number: every quantile of values that are all the same is that value (the Extension has no answer
// for them); "+ 0" makes a minus zero the 0 its text says.
function quantileOf(values: number[], p: number): number {
  if (values.every((v) => v === values[0])) return values[0] + 0;
  return builtInMethod("ziffr/quantile")(values, p) as number;
}

const middleOf = (values: number[]) => quantileOf(values, 0.5);

function farOffOf(valued: { id: string; name: string; value: number }[], middle: number, range: number): FarOff[] {
  const values = valued.map((p) => p.value);
  const mad = middleOf(values.map((v) => Math.abs(v - middle)));
  // With a median absolute deviation of nothing, more than half the peers sit on the middle: nothing is "far" from a spread of none.
  if (!(mad > 0)) return [];
  const far = valued.filter((p) => Math.abs(p.value - middle) > FAR_OFF_MADS * mad).sort((a, b) => Math.abs(b.value - middle) - Math.abs(a.value - middle)).slice(0, FAR_OFF_AT_MOST);
  if (far.length === 0) return [];
  const left = valued.filter((p) => !far.includes(p)).map((p) => p.value);
  if (left.length === 0) return [];
  const without = middleOf(left);
  // Only a caution when the far-off peers move the middle by more than a fifth of the range (spec 0041, rule 12), or across zero.
  const moved = Math.abs(without - middle) > range / 5 || (middle !== 0 && without !== 0 && Math.sign(without) !== Math.sign(middle));
  return moved ? far.map((p) => ({ id: p.id, name: p.name, middleWithout: without })) : [];
}

/** The standing of already gated peers (distinct ids) in one period: a refusal in words, or the numbers. Pure. */
export function peerStandingOf(peers: readonly PeerInput[]): StandingResult | StandingRefusal {
  const refuse = (reason: string): StandingRefusal => ({ kind: "refusal", reason });
  if (peers.some((p) => p.value !== null && !Number.isFinite(p.value))) return refuse("A value is not a number, so nothing is worked out.");
  if (peers.some((p) => p.value !== null && Math.abs(p.value) > 1e300)) return refuse("A value is too large to work with, so nothing is worked out.");
  if (new Set(peers.map((p) => p.format)).size > 1) return refuse("These Metrics are not shown the same way (number, currency or percent). Pick Metrics that are.");
  if (new Set(peers.map((p) => p.unit)).size > 1) return refuse("These Metrics are not in one unit. Pick Metrics that measure the same thing in the same unit.");
  if (new Set(peers.map((p) => p.period)).size > 1) return refuse("These Metrics are not for the same period. Pick one period they share.");
  if (new Set(peers.map((p) => p.polarity)).size > 1) return refuse("These Metrics do not agree on which side is better. Pick Metrics where higher is better, or all where lower is better.");
  const polarity = peers[0]?.polarity;
  if (polarity === "target") return refuse("A Metric that aims for a range has no best side, so it cannot be placed. Pick Metrics where higher or lower is better.");
  if (polarity === undefined) return refuse("Pick the Metrics to compare.");

  const valued = peers.filter((p): p is PeerInput & { value: number } => p.value !== null);
  if (valued.length < PEER_STANDING_MIN_PEERS) return refuse(`Needs at least ${PEER_STANDING_MIN_PEERS} peers with a value in this period: ${valued.length} of ${PEER_STANDING_MIN_PEERS}.`);

  const values = valued.map((p) => p.value);
  const low = Math.min(...values) + 0;
  const high = Math.max(...values) + 0;
  const middle = middleOf(values);
  // Place 1 is the best: the highest with "higher is better", the lowest with "lower". A tie shares the place of the first of them.
  const better = (a: number, b: number) => (polarity === "higher" ? a > b : a < b);
  const placed: PeerPlace[] = valued.map((p) => {
    const place = 1 + valued.filter((q) => better(q.value, p.value)).length;
    return { id: p.id, name: p.name, value: p.value, place, tied: valued.filter((q) => q.value === p.value).length > 1 };
  });
  placed.sort((a, b) => a.place! - b.place! || a.name.localeCompare(b.name));
  const missing: PeerPlace[] = peers.filter((p) => p.value === null).map((p) => ({ id: p.id, name: p.name, value: null, place: null, tied: false }));
  missing.sort((a, b) => a.name.localeCompare(b.name));
  const named = (v: number) => valued.filter((p) => p.value === v).map((p) => p.name).sort();
  return {
    kind: "standing",
    unit: peers[0].unit,
    polarity,
    period: peers[0].period,
    picked: peers.length,
    counted: valued.length,
    lowest: { value: low, names: named(low) },
    highest: { value: high, names: named(high) },
    middle,
    quartiles: valued.length >= QUARTILES_FROM ? { q1: quantileOf(values, 0.25), q3: quantileOf(values, 0.75) } : null,
    places: [...placed, ...missing],
    farOff: farOffOf(valued, middle, high - low),
  };
}

/** The standing for the acting person: the gate first (more peers than the Workspace's Feature Access allows is refused in words, and
 * the Analysis's own minimum is the Method's refusal), then the numbers from the very peers the gate counted. The caller passes only
 * values the person may see; a peer listed twice counts once, its first entry. */
export async function peerStanding(actor: Actor, peers: readonly PeerInput[]): Promise<StandingResult | StandingRefusal> {
  const gated = await gatePeerStanding(actor, peers.map((p) => p.id));
  const first = new Map<string, PeerInput>();
  for (const p of peers) if (!first.has(p.id)) first.set(p.id, p);
  return peerStandingOf(gated.peers.map((id) => first.get(id)!));
}
