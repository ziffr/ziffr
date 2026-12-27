// The choices a new Metric's lists allow (GLOSSARY: Metric Description, Metric File). Pure and free of the database, so
// `createMetric` and the reader of a Metric File check a cell against the very same lists and cannot drift apart.
import type { Format, Metric, Period, PeriodChoice, Polarity, SourceId, SubmissionRule } from "./types";

/** The Number styles a Metric may have. */
export const FORMATS: Format[] = ["number", "currency", "percent"];
/** The periods a Metric may be recorded for. */
export const PERIODS: Period[] = ["day", "week", "month", "quarter", "year"];
/** How a period's value is made, in the order the lists offer it. */
export const PERIOD_CHOICES: PeriodChoice[] = ["overwrite", "reject", "add", "average", "min", "max", "keep_both"];

/** The two columns a choice is stored in. Both are always written, so neither is left over from an earlier choice.
 * Average, Min and Max keep every value, and the doors treat a second one as taken (`overwrite`). */
export function storedChoice(choice: PeriodChoice): { submission_rule: SubmissionRule; in_period_aggregation: NonNullable<Metric["in_period_aggregation"]> } {
  if (choice === "average" || choice === "min" || choice === "max") return { submission_rule: "overwrite", in_period_aggregation: choice };
  return { submission_rule: choice, in_period_aggregation: choice === "add" ? "sum" : choice === "reject" ? "first" : "last" };
}

/** What the period's value is called for the three choices that are made from all of its values. */
export const FIGURE_WORDS: Partial<Record<PeriodChoice, string>> = { average: "the average", min: "the lowest value", max: "the highest value" };

/** The rule an offer to put another number in is worded by: with Average, Min and Max it is one more value. */
export function offerRule(m: { submission_rule: SubmissionRule; in_period_aggregation?: string | null }): SubmissionRule {
  return FIGURE_WORDS[choiceOf(m)] ? "keep_both" : m.submission_rule;
}

/** The choice a stored Metric stands for; the inverse of `storedChoice`. */
export function choiceOf(m: { submission_rule: PeriodChoice; in_period_aggregation?: string | null }): PeriodChoice {
  const how = m.in_period_aggregation;
  return how === "average" || how === "min" || how === "max" ? how : m.submission_rule;
}
/** Whether the period's value is made from several people's values (Add up, Average, Min, Max), so that the one who
 * sent one of them may not be told it. */
export function combinesValues(m: { submission_rule: PeriodChoice; in_period_aggregation?: string | null }): boolean {
  const choice = choiceOf(m);
  return choice === "add" || Boolean(FIGURE_WORDS[choice]);
}

/** Which way is good. */
export const POLARITIES: Polarity[] = ["higher", "lower", "target"];
/** How periods add up. */
export const AGGREGATIONS = ["sum", "average", "last", "none"];
/** The ways to send values a Metric may take. */
export const SOURCES: SourceId[] = ["slack", "mail", "web_form", "api", "telegram", "teams", "whatsapp"];
