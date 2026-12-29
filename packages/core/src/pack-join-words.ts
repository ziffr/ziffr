// The plain words a person reads about a Starter Kit's Metrics joining its Workflow (GLOSSARY: Pack, Workflow,
// Metric, Approver). No imports, so that screens in the browser may use them.

/** Said wherever a set-up picks Approvers and its Starter Kit has daily numbers, which `takesKitPeriod` keeps off. */
export const DAILY_NOT_APPROVED = "Daily numbers are not approved.";

/** Said once connecting a Feed has put Metrics on a Workflow, whose Approvers then see them; "" when none was. Fits
 * one Metric and many. */
export function joinedWords(names: string[]): string {
  if (!names.length) return "";
  const one = names.length === 1;
  return `Added to the ${one ? "Workflow" : "Workflows"} ${names.map((n) => `“${n}”`).join(" and ")}. ${one ? "Its" : "Their"} Approvers can see the values.`;
}
