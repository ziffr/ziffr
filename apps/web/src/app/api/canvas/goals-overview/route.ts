// GET /api/canvas/goals-overview?ids=1,2,3 or ?all=1 (GLOSSARY: Goals overview, Rating; spec 0124): the roll-up a Goals overview widget draws, read for
// the signed-in person only. The core starts from the Ratings this person sees, so a hidden Rating is in no row, count or total. A GET, not a server
// action, for the same reason as /api/canvas/series: actions run one after another and a widget must not wait for another.
import { goalsOverview } from "@ziffr/core/goals-overview";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { canvasRead } from "@/lib/canvas-read";

/** The Goals overview of the Ratings named in `ids`, or of every Rating the person sees with `all=1`. */
export const GET = (req: Request) =>
  canvasRead(req, MANY_RATINGS_MAX, `ids must be up to ${MANY_RATINGS_MAX} whole numbers.`, (actor, ids, params) =>
    goalsOverview(actor, { metricIds: ids, ratingSource: params.get("all") === "1" ? "all" : null }));
