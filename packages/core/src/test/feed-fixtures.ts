// Extreme Feed fixtures for spec 0110 "How we prove it" (ticket H2; GLOSSARY: Feed, Period Figure, In-period Aggregation).
// One shared place for the sets a Feed may send, each with the answer written down before the feature exists: the
// figure comes from the reference model (period-figure-harness.ts), never from reading what the code stored. Today's
// path (a Feed's items, each through the In-period Aggregations) runs the fixtures that exist today; the State and Events
// modes of a Feed (spec 0110 ticket 7) are listed in FEED_MODE_FIXTURES, skipped with a reason until they land.
import { aggregate, seeded } from "./period-figure-harness";
import { FEED_BATCH_MAX } from "../feeds";

/** One set of values a Feed sends for one period, and what the Period Figure must be. */
export type FeedFixture = { name: string; values: number[]; note: string };

/** The decimals that broke adders before, many of them: ten tenths must make exactly 1. */
const tenths = Array.from({ length: 10 }, () => 0.1);

/** The values of each extreme set, in the order sent. All fit one call, at most FEED_BATCH_MAX items. */
export const FEED_FIXTURES: readonly FeedFixture[] = [
  { name: "largest batch", values: Array.from({ length: FEED_BATCH_MAX }, (_, i) => (i % 7) + 0.25), note: "as many items as one call accepts" },
  { name: "duplicates", values: Array.from({ length: 60 }, () => 12.5), note: "the same value many times" },
  { name: "zero and negative", values: [0, -1, 0, -250.75, 3], note: "zero and negatives" },
  { name: "huge", values: [1e12, 999999999999.99, -1e12, 1e9], note: "large magnitudes, no overflow" },
  { name: "tiny", values: [0.000001, 0.000002, 0.000003], note: "small magnitudes, no rounding to zero" },
  { name: "many decimals", values: [...tenths, 0.2, 0.3, 0.123456, 0.654321], note: "exact: 0.1 added ten times is 1" },
  { name: "shuffled", values: shuffled([0.5, 1.5, -2, 7.25, 0.1, 0.2, 100, 3, 3, 3]), note: "the same set as the plain order, in another order" },
];

/** A seeded shuffle of a list: the same order on every machine. */
function shuffled<T>(list: readonly T[], seed = 2670): T[] {
  const next = seeded(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** The set `shuffled` is a shuffle of, in plain order. */
export const SHUFFLE_ORIGINAL: readonly number[] = [0.5, 1.5, -2, 7.25, 0.1, 0.2, 100, 3, 3, 3];

/** What the Period Figure must be after a Feed sent the values, one after another, under an In-period Aggregation (oracle). */
export function figureAfter(rule: "reject" | "overwrite" | "add", values: readonly number[]): number | null {
  return aggregate(rule === "reject" ? "first" : rule === "overwrite" ? "last" : "sum", values);
}

/** Things a call must refuse and store nothing of: not numbers (the API's shape check turns these away before the core). */
export const NOT_NUMBERS: readonly unknown[] = ["abc", "", "12", null, true, false, [], {}, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

/** Cases of the extreme-Feed table that need a Feed's State or Events mode (spec 0110 ticket 7), each run in both modes when built. */
export const FEED_MODE_FIXTURES = [
  { name: "same set in another order has the same fingerprint (unchanged)", about: "Order" },
  { name: "empty set is refused with a plain reason; the explicit 'this period is empty' flag removes the Feed's earlier set", about: "Empty set" },
  { name: "failure at item 5,000 leaves the earlier set: all or nothing", about: "Failure halfway" },
  { name: "two Feeds on one period each replace only their own set", about: "Two Feeds" },
  { name: "a Feed alternating between set A and set B records only real changes", about: "Alternating" },
  { name: "human values are never touched by a Feed replacement", about: "Mixed with people" },
  { name: "100,000 items in one call are refused cleanly, never a half-write (a State call may hold more than one batch)", about: "Size" },
] as const;
