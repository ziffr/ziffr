// The words of a result's state, how sure it is, what the check can see and what would help (GLOSSARY: Takeaway; spec 0109, ticket 3; spec 0041, rule 10).
// One writer, so a widget, a View Link, a deck, an email and the API text all read the same lines. The rule that decides the state and the step is judging.ts;
// this file only says it. The sizes and the number of further periods are given by the caller: they come from the committed tables of spec 0109 ticket 2,
// never typed here, and where no table or function exists the caller gives none and the line says "More months will help." without a number.
import type { Span } from "../periods";
import type { Judgement, Sureness } from "./judging";
import { DEFAULT_NUMBER_STYLE } from "../number-style";
import type { Takeaway } from "./takeaway";
import { say, type Language, type SayContext } from "./wording";

/** What a result is about: a change over time, or a link between Metrics. The phrase of "found" differs; the other two states read the same. */
export type JudgementFamily = "change" | "link" | "spread";

/** Above this many further periods the line gives no number: it says the change is too small to show (spec 0109, "What would make it clearer"). */
export const HELP_CAP = 24;

/** The dots of a sureness: filled for the step, empty for the rest. Decoration beside the words, which carry the meaning. */
export function surenessDots(s: Sureness): string {
  return "●".repeat(s) + "○".repeat(3 - s);
}

/** The state row of a claim: "Yes, something changed · ●●○ Fairly sure". No percent, no number. */
export function stateRow(j: Judgement, family: JudgementFamily, ctx: SayContext): string {
  const state = say(j.state === "found" ? (family === "change" ? "state-found-change" : family === "spread" ? "state-found-spread" : "state-found-link") : j.state === "nothing" ? "state-nothing" : "state-too-early", {}, ctx);
  return say("state-row", { state, dots: surenessDots(j.sureness), sure: say(`sure-${j.sureness}`, {}, ctx) }, ctx);
}

/** What the check can see, in the person's own periods: `size` is the smallest step seen 4 times in 5, already written in the Metric's unit. */
export function seesLine(o: { n: number; span: Span; size: string }, ctx: SayContext): string {
  return say("sees-step", { n: o.n, span: o.span, size: o.size }, ctx);
}

/** What would make it clearer. `more` is the number of further periods after which the result would clear the bar if it holds, or null where no function gives one
 * (then a plain sentence, never an invented number); above `HELP_CAP`, or `Infinity` where a result this small can never clear, the line says so and gives no number. */
export function helpLine(more: number | null, span: Span, ctx: SayContext): string {
  if (more === null) return say("help-plain", { span }, ctx);
  if (!(more <= HELP_CAP)) return say("help-cap", { span }, ctx);
  return say("help-more", { span, more: Math.max(1, Math.ceil(more)) }, ctx);
}

/** A Takeaway's state and sureness in words, for every screen and text that shows them (spec 0109 ticket 5; spec 0041 rule 10). */
export type JudgementWords = {
  /** "Yes, something changed"; null for a forecast and a what-if, which make no claim and show only how sure. */
  state: string | null;
  /** "Fairly sure". */
  sure: string;
  /** "●●○": decoration beside the words; the words carry the meaning. */
  dots: string;
  /** What a screen reader says for the dots: "Fairly sure, two of three". */
  aria: string;
  /** The plain-text form for an email, a deck and the API: the row, dots as characters. */
  plain: string;
  sureness: Sureness;
  /** The short parts of the "How sure are we?" sheet, in order. */
  sheet: { title: string; lines: string[]; /** The words of the link to the guide's stance, "How Ziffr judges your numbers". */ stance: string };
};

/** The words of a Takeaway's state and sureness, or null where it makes no claim (a refusal). A forecast and a what-if have the sureness only. Link results carry a strength word and read "they move together". */
export function judgementWords(t: Pick<Takeaway, "state" | "sureness" | "strength" | "range"> & { method?: Takeaway["method"] }, language: Language = "en"): JudgementWords | null {
  if (t.sureness == null) return null;
  const ctx: SayContext = { style: DEFAULT_NUMBER_STYLE, language };
  if (t.state == null) {
    // No claim (a forecast, a what-if): the row is only how sure, and the sheet says what the sureness is read from.
    const sure = say(`sure-${t.sureness}`, {}, ctx);
    const dots = surenessDots(t.sureness);
    return {
      state: null, sure, dots, aria: say(`sure-aria-${t.sureness}`, {}, ctx), plain: say("state-row-sure-only", { dots, sure }, ctx), sureness: t.sureness,
      sheet: { title: say("how-sure-title", {}, ctx), lines: [say(t.range ? "how-sure-forecast" : "how-sure-what-if", {}, ctx), say(`how-sure-step-${t.sureness}`, {}, ctx), say("how-sure-careful", {}, ctx)], stance: say("how-sure-stance", {}, ctx) },
    };
  }
  const j: Judgement = { state: t.state, sureness: t.sureness };
  const plain = stateRow(j, t.strength ? "link" : t.method === say("numbers-method-usual", {}, ctx) ? "spread" : "change", ctx);
  const [state] = plain.split(" \u00b7 ");
  return {
    state,
    sure: say(`sure-${t.sureness}`, {}, ctx),
    dots: surenessDots(t.sureness),
    aria: say(`sure-aria-${t.sureness}`, {}, ctx),
    plain,
    sureness: t.sureness,
    sheet: { title: say("how-sure-title", {}, ctx), lines: [say(`how-sure-${t.state}`, {}, ctx), say(`how-sure-step-${t.sureness}`, {}, ctx), say("how-sure-coin", {}, ctx), say("how-sure-careful", {}, ctx)], stance: say("how-sure-stance", {}, ctx) },
  };
}
