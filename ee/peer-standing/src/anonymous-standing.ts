// Peer standing, Part B (spec 0097, ticket 8; GLOSSARY: Peer standing, Offer, Feature Access): the reduced result of a published view, the only
// thing of the group that ever leaves the fund's context. One function works it out at every read: the gate for the FUND first (the key is the
// fund's, the company needs nothing), then the peers counted afresh from live Offers (core `readViewValues`), then only the reduction below.
//
// What leaves, and nothing else: the number of companies, the middle and the middle half rounded (to the Metric's display precision and to at
// most 3 significant figures, so a middle of five companies does not hand over one company's number), the company's own value and its place as
// a band. Never a minimum, a maximum, a list, a rank, a Metric id, a slug or a name of another company. No stored series. A company that was
// not given the view, a view that ended, a fund whose grant ended, a group below the minimum and peers that do not fit together all answer
// the same plain words (rule 9); only the fund's Owner reading its own view is told why a group is too small.
import type { Actor } from "@ziffr/core/actor";
import { loadView, readViewValues, TOO_FEW_WORDS, viewIdsForCompany, type ViewMeasure } from "@ziffr/core/peer-standing-views";
import { PeerStandingLimit, gatePeerStanding } from "./gate";
import { peerStandingOf } from "./standing";

/** The one line for every way a view is not shown (rule 9). */
export const NOT_AVAILABLE_WORDS = "Not available";
/** Where the company stands, in four steps; never a rank number (rule 3). */
export type Band = "top quarter" | "upper middle" | "lower middle" | "bottom quarter";

/** A reduced result: numbers already rounded for showing; `own` and `band` are for the company only (null for the fund's Owner, who has the company's number elsewhere). */
export type AnonymousStanding =
  | { ok: true; count: number; period: string; middle: number; middleHalf: { low: number; high: number }; own: number | null; band: Band | null; metric: string | null; measure: ViewMeasure }
  | { ok: false; message: string };

/** Rounds for showing: to the Metric's decimals and to at most 3 significant figures, the coarser of the two. */
export function roundedForShow(v: number, decimals: number): number {
  return Number(Number(v.toPrecision(3)).toFixed(Math.max(0, Math.min(decimals, 20))));
}

const unavailable = (why?: string): AnonymousStanding => ({ ok: false, message: why ?? NOT_AVAILABLE_WORDS });
const BANDS: Band[] = ["top quarter", "upper middle", "lower middle", "bottom quarter"];

/** The reduced result of one live view for the person asking: a member of the company (not a Guest, a key or a link), or the fund's Owner.
 * The same words for every refusal. Reads on every call and keeps nothing. */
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
  const read = await readViewValues(view);
  if (read.kind === "too_few") return unavailable(view.audience === "fund" ? TOO_FEW_WORDS : undefined);
  if (read.kind === "none") return unavailable();
  // The Method's own arithmetic over anonymous inputs: the ids and names are placeholders that never leave this function.
  const inputs = read.values.map((value, i) => ({ id: `p${i}`, name: `p${i}`, value, unit: read.measure.unit, format: read.measure.format, polarity: read.measure.polarity, period: read.period }));
  const mine = inputs.findIndex((p) => p.value === read.own);
  const standing = peerStandingOf(inputs);
  if (standing.kind !== "standing" || standing.quartiles === null || mine < 0) return unavailable();
  const place = standing.places.find((p) => p.id === `p${mine}`)!.place!;
  const d = read.measure.decimals;
  return {
    ok: true,
    count: standing.counted,
    period: read.period,
    middle: roundedForShow(standing.middle, d),
    middleHalf: { low: roundedForShow(standing.quartiles.q1, d), high: roundedForShow(standing.quartiles.q3, d) },
    own: view.audience === "company" ? read.own : null,
    band: view.audience === "company" ? BANDS[Math.min(3, Math.floor(((place - 1) * 4) / standing.counted))] : null,
    metric: view.audience === "company" ? read.ownName : null,
    measure: read.measure,
  };
}

/** The reduced results of every live view given to this person's Workspace as a company, newest first; "Not available" ones stay in the list. */
export async function myAnonymousStandings(actor: Actor): Promise<AnonymousStanding[]> {
  const ids = await viewIdsForCompany(actor);
  return Promise.all(ids.map((id) => readAnonymousStanding(actor, id)));
}
