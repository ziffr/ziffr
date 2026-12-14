// The note on a Metric's page when nobody but its owner could approve a value outside the range (GLOSSARY: Allowed range, Approval;
// spec 0107, "Who is asked"). Reads who sees the Metric; changes nothing. Shown only to people who may see the range.
import { chooseApprover } from "./range-hold";
import type { Metric } from "./types";

/** Whether a value the Metric Owner sends outside the range would have nobody else to approve it: no other member who sees the
 * Metric (spec 0107, "Who is asked"). The Metric Owner is asked for everyone else's values; for their own they need a second person. */
export async function noApproverFor(ws: string, metric: Metric): Promise<boolean> {
  return (await chooseApprover(ws, metric, metric.owner_id, metric.owner_id)) === null;
}
