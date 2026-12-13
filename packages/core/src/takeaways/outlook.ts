// The two lines under an answer: what the check can see in the person's own periods, and what would help (GLOSSARY: Takeaway; spec 0109,
// "What would make it clearer"). Pure. Every size and every number of further periods comes from the committed tables and closed forms of
// detectability.ts; where none gives a number the line says so without one. Only a claim has lines, and one that is "Quite sure" needs none.
// The careful rule: further periods are counted in the person's own periods, so where values carry over (fewer effective periods) the number is
// scaled up, never down.
import { decimalsApart, sizeText } from "./sizes";
import type { ValueUnit } from "../format";
import type { Span } from "../periods";
import type { Judgement } from "./judging";
import { changePointMore, changePointSeenStep, CLEAR_LINK_R, gapMore, gapSeenRatio, linkMore, linkSeenR, QUITE_LINK_R } from "./detectability";
import { HELP_CAP, helpLine, seesLine } from "./judging-words";
import { say, type SayContext } from "./wording";

/** What the check can see and what would help; each null where there is nothing honest to say. */
export type Outlook = { sees: string | null; help: string | null };

const NONE: Outlook = { sees: null, help: null };
const silent = (j: Judgement) => j.state === "found" && j.sureness === 3;

/** A number of further effective periods as the person's periods: null where none is known or none is needed. */
function own(more: number | null, n: number, effective: number): number | null {
  if (more === null || !(more > 0)) return null;
  return Number.isFinite(more) ? Math.ceil((more * n) / Math.min(effective, n)) : Infinity;
}

/** A size in the Metric's unit, with enough decimals not to read as 0; null where it cannot be written. */
function size(value: number, unit: ValueUnit, ctx: SayContext): string | null {
  if (!(value > 0) || !Number.isFinite(value)) return null;
  const decimals = decimalsApart([value], unit.decimals, ctx.style);
  return decimals === null ? null : sizeText(value, unit, decimals, ctx.style);
}

/** The change point: the smallest step its table says is seen at this length, times the usual ups and downs (`spread`). No table row under 8
 * periods, so nothing is said there. The number of further periods is to the step the check should see (a clear one, or the finer one of "Quite sure"
 * about nothing), so a long wait is never read as "too small to show". */
export function changeOutlook(j: Judgement, o: { n: number; effective: number; span: Span; spread: number; unit: ValueUnit }, ctx: SayContext): Outlook {
  if (silent(j)) return NONE;
  const step = o.effective >= 8 ? size(changePointSeenStep(o.effective) * o.spread, o.unit, ctx) : null;
  const sees = step === null ? null : [seesLine({ n: o.n, span: o.span, size: step }, ctx), ...(j.state === "nothing" ? [say("sees-nothing-step", {}, ctx)] : [])].join(" ");
  // Nothing stands out has no third line beyond what the check can see (spec mock-up 2).
  const more = j.state === "too-early" ? own(changePointMore(o.effective), o.n, o.effective) : null;
  return { sees, help: j.state === "nothing" ? null : helpLine(more !== null && more <= HELP_CAP ? more : null, o.span, ctx) };
}

/** "Did it work?": the smallest gap the check sees from these periods before and since. `blind` (a reading that cannot be trusted: a pattern, a carry-over,
 * an exact line) says no size and no number; `yearly` compares with a year before, for which there is no function for further periods. */
export function gapOutlook(j: Judgement, o: { before: number; since: number; sinceDate: string; span: Span; gap: number; bar: number; df: number; spread: number; blind: boolean; yearly: boolean; unit: ValueUnit; /** Where the gap is said as a share: where the trend pointed. */ expected: number | null }, ctx: SayContext): Outlook {
  if (silent(j)) return NONE;
  const least = gapSeenRatio(o.df) * o.bar;
  const written = o.blind || !(o.spread > 0) ? null : o.expected === null ? size(least, o.unit, ctx) : size((100 * least) / o.expected, { unit: "%", unit_position: "after", decimals: 0 }, ctx);
  const sees = written === null ? null : [say("sees-gap", { before: o.before, after: o.since, since: o.sinceDate, span: o.span, size: written }, ctx), ...(j.state === "nothing" ? [say("sees-nothing-step", {}, ctx)] : [])].join(" ");
  const more = j.state !== "too-early" || o.blind || o.yearly || !(o.spread > 0) ? null : gapMore(o.before, o.since, Math.abs(o.gap) / o.spread);
  return { sees, help: j.state === "nothing" ? null : helpLine(more !== null && more > 0 ? more : null, o.span, ctx) };
}

/** A link between Metrics: how close a link the check sees with this many periods, said in words, and the further periods after which a link as close
 * as this one would clear the bar. `effective` is what the periods are worth to the chance rule (never more than `n`), `bar` its point. */
export function linkOutlook(j: Judgement, o: { n: number; effective: number; span: Span; r: number; bar: number }, ctx: SayContext): Outlook {
  if (silent(j)) return NONE;
  const seen = linkSeenR(o.effective, o.bar);
  const key = seen === null ? null : seen > CLEAR_LINK_R ? "sees-link-close" : seen > QUITE_LINK_R ? "sees-link-clear" : "sees-link-loose";
  const sees = key === null ? null : [say(key, { n: o.n, span: o.span }, ctx), ...(j.state === "nothing" ? [say("sees-nothing-link", {}, ctx)] : [])].join(" ");
  const more = j.state === "too-early" ? own(linkMore(o.effective, o.r, o.bar), o.n, o.effective) : null;
  const help = j.state === "nothing" ? null : more !== null && more > HELP_CAP ? say("help-cap-link", { span: o.span }, ctx) : helpLine(more, o.span, ctx);
  return { sees, help };
}
