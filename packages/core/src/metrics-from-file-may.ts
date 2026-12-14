// Who may use the Metric File page and its template (GLOSSARY: Metric File; spec 0115, "Decided" 1): the one yes or no that
// the screen, its links and the template download share, so the page and its buttons can never disagree. Pure and cheap: the
// operations in metrics-from-file-run.ts read the membership again and decide for themselves before anything is read or made.
import { can, type Actor } from "./actor";

/** Whether this person may open the Metric File page: an Owner or Admin of the Workspace, as a person (never an Access Key,
 * never an Organisation Admin who is not a Member), who may create Metrics. Offers the page; it grants nothing. */
export function mayUseMetricFile(actor: Actor): boolean {
  if (actor.key || actor.viaKey || !actor.personId || !actor.workspaceId) return false;
  return (actor.role === "owner" || actor.role === "admin") && can(actor, "create");
}
