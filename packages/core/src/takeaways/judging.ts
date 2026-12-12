// How Ziffr judges a result: its state (found, nothing stands out, too early to tell) and how sure it is, in three steps (GLOSSARY:
// Takeaway; spec 0109, ticket 1). Pure. Ziffr is careful: where it cannot tell, a result reads "too early to tell" and never "found",
// and every rule below errs towards the lower step. The state is decided by a rule, not by wording: can the check see a clear step at
// this history length? A clear step is one of about 3 times the usual ups and downs (`CLEAR_STEP`), seen in at least 4 of 5 series.
//
// PLACEHOLDERS: the bar for "can see" per Method and the cut points of the sureness steps are first values, worked by hand from the
// arithmetic named at each one, and not yet measured by simulation; spec 0109 ticket 2 replaces them by committed tables. They are
// all in this file so that ticket changes one place.

/** The three states of a claim: the check cleared its bar, or it did not and could see a clear step, or it did not and could not. */
export type ResultState = "found" | "nothing" | "too-early";

/** Every state, for a test that walks them. */
export const RESULT_STATES: readonly ResultState[] = ["found", "nothing", "too-early"];

/** How sure, in three steps: 3 "Quite sure", 2 "Fairly sure", 1 "Not very sure". Never a percentage. */
export type Sureness = 1 | 2 | 3;

/** A result's state and how sure it is. */
export type Judgement = { state: ResultState; sureness: Sureness };

/** A step this many times the usual ups and downs is "clear": the check has to see it in at least 4 of 5 series to say "nothing stands out". */
export const CLEAR_STEP = 3;

/** The 80 % point of the normal curve (SciPy `norm.ppf(0.8)`): a step that many standard errors above the bar is seen in 4 of 5 series. */
export const SEEN_Z = 0.8416212335729143;

/** The 97.5 % point of the normal curve, the bar of a 95 % range. */
const BAR_Z = 1.959963984540054;

/** How many times its own bar a step must be to be seen 4 times in 5: 1 + 0.8416 ÷ 1.96 = 1.4294. The bar of a range comes from a t quantile (at least 1.96), so this over-asks a little: the careful side. */
export const SEEN_RATIO = 1 + SEEN_Z / BAR_Z;

/** The link a "clear step" means for two Metrics: |r| of 0.7, the bar of the word "strong" (strength.ts). */
export const CLEAR_LINK_R = 0.7;

/** The effective periods a change point needs before it can see a clear step in 4 of 5 series. PLACEHOLDER on the careful side: at 24 periods even a step of 5 times the usual ups and downs is found in only about 60 of 100 (issue 2562), so a step of 3 needs more than 24; ticket 2 replaces this by the measured table. */
export const CHANGE_POINT_SEES_CLEAR_STEP = 48;

/** A "found" result's sureness steps, by how many times its bar it clears it. PLACEHOLDER cut points (ticket 2): from 1.15 times the bar "fairly", from 1.5 times "quite"; under 1.15 "not very". */
export const FOUND_FROM = { fairly: 1.15, quite: 1.5 } as const;

/** A "nothing stands out" result is "quite sure" only when the check saw a step this many times smaller than the clear step (PLACEHOLDER, ticket 2). */
export const NOTHING_QUITE_MARGIN = 1.5;

/** A Heads-up's corrected chance of a false alarm, at or under which it is "quite sure" (1 in 1000) and "fairly sure" (1 in 200). PLACEHOLDER (ticket 8 for Heads-ups). */
export const HEADS_UP_SURE = { quite: 0.001, fairly: 0.005 } as const;

/** The state and sureness from four facts: whether the check's bar was cleared and by how many times (`ratio`), how many times better the check sees than it needs to
 * for a clear step (`margin`, 1 or more means it can see one; NaN or less means it cannot), and whether a caution stands under the result (a caution is never the top step). */
export function judge(o: { claims: boolean; ratio: number; margin: number; caution: boolean }): Judgement {
  if (o.claims) {
    const step = o.ratio >= FOUND_FROM.quite ? 3 : o.ratio >= FOUND_FROM.fairly ? 2 : 1;
    return { state: "found", sureness: o.caution && step === 3 ? 2 : step };
  }
  // Written so that a margin that is not a number falls to "too early".
  if (!(o.margin >= 1)) return { state: "too-early", sureness: 1 };
  return { state: "nothing", sureness: o.margin >= NOTHING_QUITE_MARGIN && !o.caution ? 3 : 2 };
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
  return judge({ claims: o.strength !== "cant-tell", ratio: z / o.bar, margin, caution: o.caution });
}

/** A gap against a trend ("Did it work"). `bar` is the half-width of its 95 % range, which a gap must pass; `spread` the usual ups and downs (the typical miss of the
 * line). The check sees a step of 1.4294 · `bar` in 4 of 5 series, which is a clear step when that is no more than 3 · `spread`. `blind` where the reading cannot
 * be trusted at all (a yearly pattern it cannot follow, misses that carry over, values on an exact line): never "nothing stands out", then. */
export function gapJudgement(o: { claims: boolean; gap: number; bar: number; spread: number; blind: boolean; caution: boolean }): Judgement {
  const sees = !o.blind && o.bar > 0 && o.spread > 0;
  return judge({ claims: o.claims, ratio: o.bar > 0 ? Math.abs(o.gap) / o.bar : 0, margin: sees ? (CLEAR_STEP * o.spread) / (SEEN_RATIO * o.bar) : 0, caution: o.caution });
}

/** The change point. `ratio` is how many times the bar its gain clears: −ln(kept) · (effective − 4) ÷ (2 · ln(20 · tries)), the very quantity the rule compares with 1; `effective` is
 * the periods the misses are worth (never more than the periods), which the table of `CHANGE_POINT_SEES_CLEAR_STEP` is read on. */
export function changePointJudgement(o: { found: boolean; kept: number | null; effective: number; tries: number; oneIn: number; caution: boolean }): Judgement {
  const gain = o.kept === null ? 0 : -Math.log(o.kept) * (o.effective - 4);
  return judge({ claims: o.found, ratio: gain / (2 * Math.log(o.oneIn * o.tries)), margin: o.effective / CHANGE_POINT_SEES_CLEAR_STEP, caution: o.caution });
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
