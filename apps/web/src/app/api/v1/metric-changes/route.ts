// POST /api/v1/metric-changes (spec 0138; GLOSSARY: Metric, Access Key): one change to many Metrics at once, answering per
// Metric. Each kind of change needs the scope its single-Metric call needs, checked in the core, so the route takes any key.
// Handing over, hiding in lists and Retention stay with a person, and there is no Undo call.
// Changing access is never an assistant's (as POST /shares, sensitiveRoute): text in a Thread must not talk one into widening visibility.
import { Forbidden, Refused } from "@ziffr/core/actor";
import { changeMetricsWithKey } from "@ziffr/core/api-metric-changes";
import { apiError, json, jsonBody, keyRoute } from "@/lib/api";
import { calledFromMcp } from "@/lib/mcp-context";
import { ChangeMetrics, MetricsChanged } from "../schemas";

/** Changes the named Metrics, or with `dry_run` says what would happen. 200 with a line per Metric; 403 without the
 * scope the change needs, or for access from an assistant (dry run included); 422 for a change or fields that cannot be, with nothing written. */
export const POST = keyRoute(null, async (actor, req) => {
  const input = ChangeMetrics.parse(await jsonBody(req));
  if (input.change === "access" && calledFromMcp()) return apiError("forbidden", "Changing access is for a program's own Access Key, not for an assistant.");
  try {
    return json(MetricsChanged.parse(await changeMetricsWithKey(actor, input, undefined, { assistant: calledFromMcp() })));
  } catch (e) {
    if (e instanceof Forbidden) { if (e.message === "Forbidden") throw e; return apiError("forbidden", e.message); }
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
});
