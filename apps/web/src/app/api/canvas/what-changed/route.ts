// GET /api/canvas/what-changed?ids=1,2,3 or ?all=1, with &window=week|month|since and &since=YYYY-MM-DD (GLOSSARY: What changed (Metrics); spec 0126): the Metrics that moved furthest
// outside their own usual range, read for the signed-in person only. The core starts from the Metrics this person sees, so a hidden Metric is in no row or count; the window comes
// from the widget's settings and nothing is kept of when anyone last looked.
import { whatChanged } from "@ziffr/core/what-changed";
import { WHAT_CHANGED_PICK_MAX } from "@ziffr/core/what-changed-rank";
import { canvasRead } from "@/lib/canvas-read";

/** What changed among the Metrics named in `ids`, or among every Metric the person sees with `all=1`. */
export const GET = (req: Request) =>
  canvasRead(req, WHAT_CHANGED_PICK_MAX, `ids must be up to ${WHAT_CHANGED_PICK_MAX} whole numbers.`, (actor, ids, params) =>
    whatChanged(actor, { metricIds: ids, metricSource: params.get("all") === "1" ? "all" : null, changeWindow: params.get("window"), changeSince: params.get("since") }));
