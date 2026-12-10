// Calculated values (GLOSSARY: Derived Metric; spec 0104 ticket 3): the words and the database code for a person trying to write a
// value of a Metric that is calculated over offered numbers. Kept apart so every write path can name them without importing the job.

/** What is said to anyone who tries to write a calculated value, on every path. It names nothing. */
export const CALCULATED_REFUSAL = "This number is calculated by Ziffr from other numbers, so nobody types it in. Change what it is calculated from instead.";

/** The database's code for a value refused because its Metric is calculated (trigger observations_not_calculated). */
export const CALCULATED_CODE = "ZF455";
