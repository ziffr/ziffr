// The words for the two levels of Aggregation (GLOSSARY: In-period Aggregation, Aggregation, Period Figure, Raw Record; spec 0110):
// how a period's value is made from the values that arrived in it, and how periods add up into a longer one. One place, so the
// two Metric forms and the guide say the same thing and the two levels never blur.

/** The label of the field that sets how a period's value is made (the Submission Rule, in words). */
export const PERIOD_VALUE_LABEL = "How a period's value is made";

/** Help under that field. */
export const PERIOD_VALUE_HELP = "What the period shows when more than one value arrives for it.";

/** The label of the Aggregation field: how periods combine into a longer one. */
export const PERIODS_ADD_UP_LABEL = "How periods add up";

/** Help under that field. */
export const PERIODS_ADD_UP_HELP = "How the periods combine into a quarter or a year, and for comparisons such as QoQ and YoY.";

/** Said where Average is chosen: an average of averages is not weighted. */
export const AVERAGE_OF_AVERAGES =
  "Average takes the plain average of the periods' figures. A month with 100 readings counts the same as a month with 3: Ziffr does not weight them, so this is not a weighted average. If that is wrong for this Metric, choose Sum and add a count Metric, or make a Derived Metric.";

/** The folding trade-off, in plain words. */
export const FOLDING_NOTE =
  "While a period is open, Ziffr keeps its newest readings and folds older ones into one summary, so the figure stays exact. A folded reading cannot be taken back on its own: after that, fix a wrong figure with a Correction.";

/** Said under the field once a Metric has values: what changing the choice does to them. */
export const PERIOD_CHANGE_NOTE =
  "Changing this leaves every recorded figure as it is, locked and approved ones too. From the next value on, the new way applies, and the figure so far counts as one value.";
