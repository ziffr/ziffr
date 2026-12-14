// How Ziffr judges a result: its state (found, nothing stands out, too early to tell) and how sure it is, in three steps (GLOSSARY:
// Takeaway; spec 0109, ticket 1). Pure. Ziffr is careful: where it cannot tell, a result reads "too early to tell" and never "found",
// and every rule below errs towards the lower step. The state is decided by a rule, not by wording: can the check see a clear step at
// this history length? A clear step is one of 5 times the usual ups and downs (`CLEAR_STEP`), seen in at least 4 of 5 series.
//
// The bar for "can see" and the cut points of the sureness steps are not chosen by hand: they come from the committed tables and closed forms of
// detectability.ts (spec 0109, ticket 2), recorded in docs/guides/methods.md ("How small a step Ziffr can see"). The Heads-up's cut points (`HEADS_UP_SURE`)
// are still a first value, for ticket 8.
import { BAR_Z, changePointSeenStep, CHANGE_POINT_FOUND_FROM, CLEAR_LINK_R, CLEAR_STEP, gapFoundFrom, gapSeenRatio, LINK_FOUND_FROM, QUITE_LINK_R, QUITE_STEP, SEEN_Z } from "./detectability";

export { CLEAR_LINK_R, CLEAR_STEP, SEEN_Z };

/** The three states of a claim: the check cleared its bar, or it did not and could see a clear step, or it did not and could not. */
export type ResultState = "found" | "nothing" | "too-early";

/** Every state, for a test that walks them. */
export const RESULT_STATES: readonly ResultState[] = ["found", "nothing", "too-early"];

/** How sure, in three steps: 3 "Quite sure", 2 "Fairly sure", 1 "Not very sure". Never a percentage. */
export type Sureness = 1 | 2 | 3;

/** A result's state and how sure it is. */
export type Judgement = { state: ResultState; sureness: Sureness };

/** How many times its own bar a gap must be to be seen 4 times in 5 when the degrees of freedom are not known: 1 + 0.8416 ÷ 1.96 = 1.4294, the normal curve's, which is the careful side of every Student's t ratio. */
export const SEEN_RATIO = 1 + SEEN_Z / BAR_Z;

/** A "found" result's sureness steps by how many times its bar it clears it, for the change point (measured, see detectability.ts). */
export const FOUND_FROM = CHANGE_POINT_FOUND_FROM;

/** A "nothing stands out" result is "quite sure" only when the check sees a step this many times smaller than the clear step: the clear step (5) over the step that is seen with 60 periods (3). */
export const NOTHING_QUITE_MARGIN = CLEAR_STEP / QUITE_STEP;

/** The same for a link: the clear link (|r| 0.7) over the middle of "moderate" (|r| 0.5), as the margin of a link counts (z of 0.7 over z of 0.5). */
export const LINK_NOTHING_QUITE_MARGIN = Math.atanh(CLEAR_LINK_R) / Math.atanh(QUITE_LINK_R);

/** A Heads-up's corrected chance of a false alarm, at or under which it is "quite sure" (1 in 1000) and "fairly sure" (1 in 200). PLACEHOLDER (ticket 8 for Heads-ups). */
export const HEADS_UP_SURE = { quite: 0.001, fairly: 0.005 } as const;

/** The state and sureness from four facts: whether the check's bar was cleared and by how many times (`ratio`), how many times better the check sees than it needs to
 * for a clear step (`margin`, 1 or more means it can see one; NaN or less means it cannot), and whether a caution stands under the result (a caution is never the top step). */
export function judge(o: { claims: boolean; ratio: number; margin: number; caution: boolean; from?: { fairly: number; quite: number }; quiteMargin?: number }): Judgement {
  const from = o.from ?? FOUND_FROM;
  if (o.claims) {
    const step = o.ratio >= from.quite ? 3 : o.ratio >= from.fairly ? 2 : 1;
    return { state: "found", sureness: o.caution && step === 3 ? 2 : step };
  }
  // Written so that a margin that is not a number falls to "too early".
  if (!(o.margin >= 1)) return { state: "too-early", sureness: 1 };
  return { state: "nothing", sureness: o.margin >= (o.quiteMargin ?? NOTHING_QUITE_MARGIN) && !o.caution ? 3 : 2 };
}

/** The same judgement with its sureness at most `most` (a result with something beside it that moved too is never the top step). */
export function atMost(j: Judgement, most: Sureness): Judgement {
  return { ...j, sureness: Math.min(j.sureness, most) as Sureness };
}

/** A link between two Metrics (correlation, rank, partial, lagged, a driver of a fit). `strength` is the word already worked out from `r` over `n` pairs (so the state
 * and the word never disagree), `bar` the normal-curve point its chance rule read (1.96, higher for several looks). It "sees" a clear link (|r| 0.7) when
 * atanh(0.7) · √(n − 3) reaches `bar` + 0.84: for the bar 1.96 that is 14 pairs (√11 · 0.8673 = 2.88 against 2.80; 13 pairs give 2.74). */
export function linkJudgement(o: { strength: string; r: number; n: number; bar: number; caution: boolean }): Judgement {
  const room = o.n >= 4 && Number.isFinite(o.r);
  const z = room ? Math.atanh(Math.min(Math.abs(o.r), 1)) * Math.sqrt(o.n - 3) : 0;
  const margin = room ? (Math.atanh(CLEAR_LINK_R) * Math.sqrt(o.n - 3)) / (o.bar + SEEN_Z) : 0;
  return judge({ claims: o.strength !== "cant-tell", ratio: z / o.bar, margin, caution: o.caution, from: LINK_FOUND_FROM, quiteMargin: LINK_NOTHING_QUITE_MARGIN });
}

/** A gap against a trend ("Did it work"). `bar` is the half-width of its 95 % range, which a gap must pass; `spread` the usual ups and downs (the typical miss of the
 * line). The check sees a step of `gapSeenRatio(df)` · `bar` (1.43 · `bar` for many periods) in 4 of 5 series, which is a clear step when that is no more than 5 · `spread`. `blind` where the reading cannot
 * be trusted at all (a yearly pattern it cannot follow, misses that carry over, values on an exact line): never "nothing stands out", then. */
export function gapJudgement(o: { claims: boolean; gap: number; bar: number; df: number; spread: number; blind: boolean; caution: boolean }): Judgement {
  const sees = !o.blind && o.bar > 0 && o.spread > 0;
  return judge({ claims: o.claims, ratio: o.bar > 0 ? Math.abs(o.gap) / o.bar : 0, margin: sees ? (CLEAR_STEP * o.spread) / (gapSeenRatio(o.df) * o.bar) : 0, caution: o.caution, from: gapFoundFrom(o.df) });
}

/** The change point. `ratio` is how many times the bar its gain clears: −ln(kept) · (effective − 4) ÷ (2 · ln(20 · tries)), the very quantity the rule compares with 1; `effective` is
 * the periods the misses are worth (never more than the periods), which the table of `CHANGE_POINT_SEEN_STEP` is read on (the check sees a clear step when the table's step for that many periods is no more than `CLEAR_STEP`). */
export function changePointJudgement(o: { found: boolean; kept: number | null; effective: number; tries: number; oneIn: number; caution: boolean }): Judgement {
  const gain = o.kept === null ? 0 : -Math.log(o.kept) * (o.effective - 4);
  return judge({ claims: o.found, ratio: gain / (2 * Math.log(o.oneIn * o.tries)), margin: CLEAR_STEP / changePointSeenStep(o.effective), caution: o.caution });
}

/** The values a usual range is drawn from: `answers` from which on a value inside it is "nothing stands out", `fairly` and `quite` from which on that is what Ziffr says about how sure it is. `fairly` is the measured 21 (detectability.ts: about 6 in 10 ranges are close to the truth with 12 values, 8 in 10 with 21); answering from 12 is the owner's choice, at the lowest sureness. */
export const USUAL_RANGE_FROM = { answers: 12, fairly: 21, quite: 24 } as const;

/** Where a value asked about lies against a usual range drawn from `n` values: outside is "found" (one stands out), inside is "nothing stands out" only with at least `USUAL_RANGE_FROM.answers` values, else "too early". How sure follows `n`; a caution under it is never the top step. */
export function usualRangeJudgement(o: { outside: boolean; n: number; caution: boolean }): Judgement {
  const step = o.n >= USUAL_RANGE_FROM.quite ? 3 : o.n >= USUAL_RANGE_FROM.fairly ? 2 : 1;
  const sureness = (o.caution && step === 3 ? 2 : step) as Sureness;
  if (o.outside) return { state: "found", sureness };
  return o.n < USUAL_RANGE_FROM.answers ? { state: "too-early", sureness: 1 } : { state: "nothing", sureness };
}

/** A Heads-up is found by being reported; how sure follows its corrected chance of a false alarm (never the top step above 1 in 1000). */
export function headsUpJudgement(adjusted: number): Judgement {
  return { state: "found", sureness: adjusted <= HEADS_UP_SURE.quite ? 3 : adjusted <= HEADS_UP_SURE.fairly ? 2 : 1 };
}

/** A forecast's sureness, read from its own track record: how often its 80 % range would have held on the periods already known. PLACEHOLDER cut points on the careful side
 * (the range should hold about 4 times in 5): "quite" needs 8 periods tested and 3 in 4 held, "fairly" 6 tested and 3 in 5 held; fewer tests, or no record, is "not very sure".
 * A caution under it is never the top step. */
export const FORECAST_SURE = { quite: { tested: 8, held: 0.75 }, fairly: { tested: 6, held: 0.6 } } as const;

/** The sureness of a forecast from its track record (`null` where nothing could be tested) and whether a caution stands under it. */
export function forecastSureness(record: { tested: number; inBand: number } | null, caution: boolean): Sureness {
  if (!record) return 1;
  const held = record.tested > 0 ? record.inBand / record.tested : 0;
  const step = record.tested >= FORECAST_SURE.quite.tested && held >= FORECAST_SURE.quite.held ? 3 : record.tested >= FORECAST_SURE.fairly.tested && held >= FORECAST_SURE.fairly.held ? 2 : 1;
  return Math.min(step, caution ? 2 : 3) as Sureness;
}

/** The sureness of a what-if: the lowest of its rows. A value worked out from a formula is exact (3); one read from a link follows that link's strength word (strong 3, moderate 2,
 * otherwise 1); a guess outside what was seen is 1. A caution is never the top step. No row that says anything: 1. */
export function whatIfSureness(rows: readonly { kind: string; strength: string | null }[], caution: boolean): Sureness {
  const steps = rows.filter((r) => r.kind !== "refused").map((r) => (r.kind === "worked-out" ? 3 : r.kind === "estimated" && r.strength === "strong" ? 3 : r.kind === "estimated" && r.strength === "moderate" ? 2 : 1));
  return Math.min(steps.length > 0 ? Math.min(...steps) : 1, caution ? 2 : 3) as Sureness;
}

/** One judgement for a result made of several rows: the first row that found something (the rows come strongest first), else "nothing stands out" only if every row says so (at the lowest
 * step), else "too early". No rows, no judgement. */
export function combine(rows: readonly Judgement[]): Judgement | null {
  if (rows.length === 0) return null;
  const found = rows.find((r) => r.state === "found");
  if (found) return found;
  if (rows.every((r) => r.state === "nothing")) return { state: "nothing", sureness: Math.min(...rows.map((r) => r.sureness)) as Sureness };
  return { state: "too-early", sureness: 1 };
}
