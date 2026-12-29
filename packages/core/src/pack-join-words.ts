// The plain words a person reads about a Starter Kit's Metrics joining its Workflow (GLOSSARY: Pack, Workflow,
// Metric, Approver). No imports, so that screens in the browser may use them.

/** Said wherever a set-up picks Approvers and its Starter Kit has daily numbers, which `takesKitPeriod` keeps off. */
export const DAILY_NOT_APPROVED = "Daily numbers are not approved.";

/** Said once connecting a Feed has put Metrics on a Workflow, whose Approvers then see them; "" when none was. `one`
 * for a single Metric. */
export function joinedWords(names: string[], one = false): string {
  if (!names.length) return "";
  const flows = names.map((n) => `“${n}”`).join(" and ");
  return `${one ? "This Metric is" : "Its Metrics are"} now on the ${names.length === 1 ? "Workflow" : "Workflows"} ${flows}. The Approvers there can see ${one ? "its" : "their"} values.`;
}
