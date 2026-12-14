// Peer standing, Part B (spec 0097, ticket 8; GLOSSARY: Peer standing, Offer, Feature Access): the reduced result of a published view, the only
// thing of the group that ever leaves the fund's context. One function works it out at every read: the gate for the FUND first (the key is the
// fund's, the company needs nothing), then the peers counted afresh from live Offers (core `readViewValues`), then only the reduction below.
//
// What leaves, and nothing else: the number of companies as a range, the middle and the middle half rounded (to the Metric's display precision and to at
// most 2 significant figures, kept from the first read so a middle of five companies does not hand over one company's number), the company's own value and its place as
// a band. Never a minimum, a maximum, a list, a rank, a Metric id, a slug or a name of another company. No stored series. A company that was
// not given the view, a view that ended, a fund whose grant ended, a group below the minimum and peers that do not fit together all answer
// the same plain words (rule 9); only the fund's Owner reading its own view is told why a group is too small.
import { createHash } from "node:crypto";
import type { Actor } from "@ziffr/core/actor";
import { freezeShown, loadView, readViewValues, type Shown, TOO_FEW_WORDS, viewIdsForCompany, type ViewMeasure } from "@ziffr/core/peer-standing-views";
import { PeerStandingLimit, gatePeerStanding } from "./gate";
import { peerStandingOf } from "./standing";

/** The one line for every way a view is not shown (rule 9). */
export const NOT_AVAILABLE_WORDS = "Not available";
/** Where the company stands, in four steps; never a rank number (rule 3). */
export type Band = "top quarter" | "upper middle" | "lower middle" | "bottom quarter";

/** A reduced result: numbers already rounded for showing; `own` and `band` are for the company only (null for the fund's Owner, who has the company's number elsewhere). */
export type AnonymousStanding =
  | { ok: true; companies: string; period: string; middle: number | null; middleHalf: { low: number; high: number } | null; own: number | null; band: Band | null; metric: string | null; measure: ViewMeasure }
  | { ok: false; message: string };

/** Rounds for showing: to the Metric's decimals and to at most 2 significant figures, the coarser of the two. */
export function roundedForShow(v: number, decimals: number): number {
  return Number(Number(v.toPrecision(2)).toFixed(Math.max(0, Math.min(decimals, 20))));
}

/** Only the fund's Owner is told why, and only that: the group changed since the view was first read. */
const CHANGED_WORDS = "The group has changed since this view was first shown. The result is paused.";
/** The fewest companies for which a rounded middle is shown, and for which the middle half is. The protection is the rounding and not knowing whose value it is, not these numbers; they only keep the shown figures few for small groups. */
const MIDDLE_FROM = 7;
const HALF_FROM = 10;
const unavailable = (why?: string): AnonymousStanding => ({ ok: false, message: why ?? NOT_AVAILABLE_WORDS });

/** The reduced result of one live view for the person asking: a member of the company (not a Guest, a key or a link), or the fund's Owner.
 * The same words for every refusal. Reads on every call; keeps only the rounded figures of the first read. */
export async function readAnonymousStanding(actor: Actor, viewId: unknown): Promise<AnonymousStanding> {
  const view = await loadView(actor, viewId);
  if (view === null) return unavailable();
  try {
    // The fund's key, asked with the very peers the view holds, before any value is read; a fund whose grant ended shows "Not available".
    await gatePeerStanding(view.fundActor, view.peers.map(String));
  } catch (e) {
    if (e instanceof PeerStandingLimit) return unavailable();
    throw e;
  }
  if (view.shown === "unreadable") return unavailable();
  const read = await readViewValues(view, view.shown?.period);
  if (read.kind === "too_few") return unavailable(view.audience === "fund" ? TOO_FEW_WORDS : undefined);
  if (read.kind === "none") return unavailable();
  // What is shown is worked out once and kept. Every later read checks, live, that the very same companies still contribute; if one came or
  // went, nothing is shown until the fund publishes again, so two reads can never be subtracted to give one company's part.
  const d = read.measure.decimals;
  const set = createHash("sha256").update(read.sources.join(",")).digest("hex");
  let shown: Shown | null = view.shown;
  if (shown === null) {
    // The Method's own arithmetic over anonymous inputs: the ids and names are placeholders that never leave this function.
    const standing = peerStandingOf(read.values.map((value, i) => ({ id: `p${i}`, name: `p${i}`, value, unit: read.measure.unit, format: read.measure.format, polarity: read.measure.polarity, period: read.period })));
    if (standing.kind !== "standing" || standing.quartiles === null) return unavailable();
    const edges = { middle: roundedForShow(standing.middle, d), q1: roundedForShow(standing.quartiles.q1, d), q3: roundedForShow(standing.quartiles.q3, d) };
    shown = await freezeShown(view, { period: read.period, set, own: read.own, band: bandOf(read.own, edges, read.measure.polarity), count: standing.counted, ...edges });
  }
  if (shown === null || shown.set !== set) return unavailable(view.audience === "fund" ? CHANGED_WORDS : undefined);
  // Few figures for small groups: under 7 companies only the band, from 7 the rounded middle, from 10 the middle half too. (An odd group's middle is one company's exact value before rounding: the rounding and not knowing whose it is protect it.)
  return {
    ok: true,
    companies: countBand(shown.count),
    period: shown.period,
    middle: shown.count >= MIDDLE_FROM ? shown.middle : null,
    middleHalf: shown.count >= HALF_FROM ? { low: shown.q1, high: shown.q3 } : null,
    own: view.audience === "company" ? read.own : null,
    // The band is the one kept at the first read; once the company's value has moved it is left out, never worked out again against the hidden edges.
    band: view.audience === "company" && read.own === shown.own ? (shown.band as Band) : null,
    metric: view.audience === "company" ? read.ownName : null,
    measure: read.measure,
  };
}

/** The number of companies as a range, never the exact count. */
function countBand(n: number): string {
  return n < 10 ? "5 to 9" : n < 20 ? "10 to 19" : "20 or more";
}

/** The company's place as one of four steps against the kept edges of the middle half: it can only say which side of numbers already shown. */
function bandOf(own: number, s: Pick<Shown, "middle" | "q1" | "q3">, polarity: "higher" | "lower"): Band {
  const v = polarity === "higher" ? own : -own, [q1, mid, q3] = polarity === "higher" ? [s.q1, s.middle, s.q3] : [-s.q3, -s.middle, -s.q1];
  return v >= q3 ? "top quarter" : v >= mid ? "upper middle" : v >= q1 ? "lower middle" : "bottom quarter";
}

/** The reduced results of every live view given to this person's Workspace as a company, newest first; "Not available" ones stay in the list. */
export async function myAnonymousStandings(actor: Actor): Promise<AnonymousStanding[]> {
  const ids = await viewIdsForCompany(actor);
  // A view this person may not load (they cannot see the company's Metric, or it is not theirs) is left out before anything is shown: a card, even
  // one saying "Not available", would tell them the fund published to their Workspace. "Not available" stays for the later refusals (grant, changed set).
  const mine = (await Promise.all(ids.map(async (id) => ((await loadView(actor, id)) === null ? null : id)))).filter((id): id is string => id !== null);
  return Promise.all(mine.map((id) => readAnonymousStanding(actor, id)));
}
