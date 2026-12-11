// The period rule of a Derived Metric (GLOSSARY: Derived Metric, Aggregation; spec 0108): ONE function that the
// new-Metric form, the core (every place that writes a formula) and the starter kit check all call, so none of them
// can allow what another refuses. Pure: no database, safe in a browser.

const ORDER = ["day", "week", "month", "quarter", "half", "year"];

/** What a Derived Metric needs to know of each input it reads. */
export type PeriodInput = { name: string; period: string; aggregation: string };

const longer = (a: string, b: string) => ORDER.indexOf(a) > ORDER.indexOf(b);
const names = (n: string[]) => `${n.join(" and ")} ${n.length === 1 ? "is" : "are"} set to Aggregation none`;

/** Whether a Derived Metric of period `own` would have to split inputs counted by `inputs` into shorter periods: refused. */
export function splitsInputs(own: string, inputs: string): boolean {
  return longer(inputs, own);
}

/** How an input is combined into a longer period, in plain words: "added up", "averaged", "the last value". */
export function combineWords(aggregation: string): string {
  return aggregation === "sum" ? "added up" : aggregation === "average" ? "averaged" : aggregation === "last" ? "the last value" : "not combined";
}

/** Why a Derived Metric of period `own` cannot be calculated from `used`, or null. All inputs share one period, the
 * Derived Metric's own or a shorter one (never a longer one, which cannot be split); over a shorter one every input
 * is combined by its own Aggregation, which is then not none, and `prev` and `change` are refused. `noun` is
 * "Metric" in the app and "entry" in a starter kit; `checkSame` false leaves out the Aggregation check for inputs of the same period (the
 * Metric page and the widgets only ask whether there are values). */
export function derivedPeriodProblem(own: string, used: PeriodInput[], readsPrevious: boolean, noun: "Metric" | "entry" = "Metric", checkSame = true): string | null {
  const periods = new Set(used.map((m) => m.period));
  if (periods.size > 1) return "Its inputs are counted by different periods, so no period has a value of each. Give them the same period.";
  const [p] = periods;
  const none = used.filter((m) => m.aggregation === "none").map((m) => m.name);
  if (!p || p === own) {
    // A formula that reaches back is never combined into longer periods, so an input without an Aggregation is fine.
    return checkSame && none.length && !readsPrevious ? `${names(none)}: set ${none.length === 1 ? "it" : "them"} to sum, average or last value, so this ${noun} can be combined into longer periods.` : null;
  }
  if (splitsInputs(own, p)) return `Its inputs are counted by ${p}, it by ${own}. ${noun === "entry" ? "An entry" : "A Metric"} cannot be split into shorter periods: give it the period of its inputs or a longer one.`;
  if (readsPrevious) return `Its inputs are counted by ${p}, it by ${own}: it cannot reach back to the previous period (prev or change) as well. Give it the period of its inputs, or take prev and change out.`;
  return none.length ? `${names(none)}, so it cannot be combined into a ${own}: set ${none.length === 1 ? "it" : "them"} to sum, average or last value.` : null;
}
