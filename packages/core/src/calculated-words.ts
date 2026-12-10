// Calculated values (GLOSSARY: Derived Metric; spec 0104 ticket 3): the words and the database code for a person trying to write a
// value of a Metric that is calculated over offered numbers. Kept apart so every write path can name them without importing the job.

/** What is said to anyone who tries to write a calculated value, on every path. It names nothing. */
export const CALCULATED_REFUSAL = "This number is calculated by Ziffr from other numbers, so nobody types it in. Change what it is calculated from instead.";

/** The database's code for a value refused because its Metric is calculated (trigger observations_not_calculated). */
export const CALCULATED_CODE = "ZF455";

/** What the target sees on a stopped calculated Metric. Names no Workspace and no Metric: whoever reads it may not see the source. */
export const CALCULATION_STOPPED_WORDS = "Source withdrawn. The numbers this Metric is calculated from are no longer offered to this Workspace. Its values so far stay, and it takes no new ones.";
/** What the Metric Owner is told, once, in a notice. */
export const CALCULATION_STOPPED_NOTICE = "A calculated Metric of yours stopped: the numbers it is calculated from are no longer offered to this Workspace. Its values so far stay and it takes no new ones. Open it to resume once they are offered again.";
