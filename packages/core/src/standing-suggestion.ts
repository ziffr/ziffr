// Which canvas Metrics the Analysis Canvas suggests as Peers (GLOSSARY: Peers, Peer standing, Total, Analysis Canvas; spec 0097,
// issue #2843): the largest set of one kind, and never a Metric that is calculated from others of that kind, such as a Total ranked
// among its own parts. It only decides what starts ticked: the person may tick anything, and the read (peer-standing-peers.ts)
// decides again. It is given only Metrics the person sees, and what it returns are ids of those.
import { formulaInputs } from "./formula";
import { DEFAULT_PERIOD_PEERS, MOST_PEERS } from "./peer-standing-peers";
import type { Metric } from "./types";

/** What starts ticked (empty below three of one kind) and which canvas Metrics are calculated from others of their kind. */
export type StandingSuggestion = { ticked: number[]; calculated: number[] };

// The same things a standing asks to be the same (peerValues): unit, its place, format and which side is better.
const kindOf = (m: Metric): string | null => (m.polarity === "target" ? null : JSON.stringify([m.unit, m.unit_position, m.format, m.polarity]));

/** The suggestion for the canvas Metrics, in canvas order. `all` are the Metrics a formula may be followed through. */
export function suggestPeers(canvas: readonly Metric[], all: readonly Metric[] = canvas): StandingSuggestion {
  const bySlug = new Map(all.map((m) => [m.slug, m]));
  // Whether `m` is worked out, directly or through other Metrics, from one of `ids`. An offered input is stored by id.
  const readsAnyOf = (m: Metric, ids: Set<number>, seen = new Set<number>()): boolean => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    if (m.offered_inputs?.some((i) => i.metric !== m.id && ids.has(i.metric))) return true;
    return formulaInputs(m.formula ?? "").some((slug) => {
      const input = bySlug.get(slug);
      return !!input && (ids.has(input.id) || readsAnyOf(input, ids, seen));
    });
  };
  const kinds = new Map<string, Metric[]>();
  for (const m of canvas) {
    const kind = kindOf(m);
    if (kind !== null) kinds.set(kind, [...(kinds.get(kind) ?? []), m]);
  }
  const calculated: number[] = [];
  let ticked: number[] = [];
  for (const group of kinds.values()) {
    const ids = new Set(group.map((m) => m.id));
    const plain = group.filter((m) => !readsAnyOf(m, new Set([...ids].filter((i) => i !== m.id))));
    calculated.push(...group.filter((m) => !plain.includes(m)).map((m) => m.id));
    // The largest set of one kind; of two as large, the one whose first Metric is first on the canvas.
    if (plain.length >= DEFAULT_PERIOD_PEERS && plain.length > ticked.length) ticked = plain.map((m) => m.id);
  }
  return { ticked: ticked.slice(0, MOST_PEERS), calculated };
}
