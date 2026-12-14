// The choices a new Metric's lists allow (GLOSSARY: Metric Description, Metric File). Pure and free of the database, so
// `createMetric` and the reader of a Metric File check a cell against the very same lists and cannot drift apart.
import type { Format, Period, Polarity, SourceId, SubmissionRule } from "./types";

/** The Number styles a Metric may have. */
export const FORMATS: Format[] = ["number", "currency", "percent"];
/** The periods a Metric may be recorded for. */
export const PERIODS: Period[] = ["day", "week", "month", "quarter", "year"];
/** What a second value for the same period does. */
export const RULES: SubmissionRule[] = ["reject", "overwrite", "add", "keep_both"];
/** Which way is good. */
export const POLARITIES: Polarity[] = ["higher", "lower", "target"];
/** How periods add up. */
export const AGGREGATIONS = ["sum", "average", "last", "none"];
/** The ways to send values a Metric may take. */
export const SOURCES: SourceId[] = ["slack", "mail", "web_form", "api", "telegram", "teams", "whatsapp"];
