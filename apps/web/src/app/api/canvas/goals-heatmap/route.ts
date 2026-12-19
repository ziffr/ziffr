// GET /api/canvas/goals-heatmap?ids=1,2,3 or ?all=1, with &period=week (GLOSSARY: Goals heatmap, Rating; spec 0124): the grid a Goals heatmap widget draws, read for
// the signed-in person only. The core starts from the Ratings this person sees, so a hidden Rating is in no row, cell or count. A GET, not a server action, for the
// same reason as /api/canvas/series: actions run one after another and a widget must not wait for another.
import { goalsHeatmap } from "@ziffr/core/goals-heatmap";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { canvasRead } from "@/lib/canvas-read";

/** The Goals heatmap of the Ratings named in `ids`, or of every Rating the person sees with `all=1`, in the cadence `period` names (the core checks the word). */
export const GET = (req: Request) =>
  canvasRead(req, MANY_RATINGS_MAX, `ids must be up to ${MANY_RATINGS_MAX} whole numbers.`, (actor, ids, params) =>
    goalsHeatmap(actor, { metricIds: ids, ratingSource: params.get("all") === "1" ? "all" : null, period: params.get("period") }));
