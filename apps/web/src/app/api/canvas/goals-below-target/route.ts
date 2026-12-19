// GET /api/canvas/goals-below-target?ids=1,2,3 or ?all=1 (GLOSSARY: Below target, Rating; spec 0124): the Goals below their Target that a Below target widget draws, read
// for the signed-in person only. The core starts from the Ratings this person sees, so a hidden Rating is in no row or count. A GET for the same reason as the overview.
import { goalsBelowTarget } from "@ziffr/core/goals-below-target";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { canvasRead } from "@/lib/canvas-read";

/** The Goals below target of the Ratings named in `ids`, or of every Rating the person sees with `all=1`. */
export const GET = (req: Request) =>
  canvasRead(req, MANY_RATINGS_MAX, `ids must be up to ${MANY_RATINGS_MAX} whole numbers.`, (actor, ids, params) =>
    goalsBelowTarget(actor, { metricIds: ids, ratingSource: params.get("all") === "1" ? "all" : null }));
